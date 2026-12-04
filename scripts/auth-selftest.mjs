// 钱包登录链路自检（无需真钱包 / 真浏览器）：
//   临时私钥（viem generatePrivateKey，**仅存内存，绝不写文件或日志**）
//   → POST /api/auth/challenge → 本地 account.signMessage → POST /api/auth/verify
//   → 用拿到的 cookie 打 GET /api/auth/me → 重放同一 challenge（必须 401/409）
//   → 改一个字符的签名（必须 401）
//
// 用法：先起服务（npm run build && npm start，或 npm run dev），再
//   node scripts/auth-selftest.mjs            # 默认 http://127.0.0.1:3100
//   AUTH_SELFTEST_URL=http://127.0.0.1:3100 node scripts/auth-selftest.mjs
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const BASE = (process.env.AUTH_SELFTEST_URL ?? "http://127.0.0.1:3100").replace(/\/+$/, "");

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures += 1;
};

const postJson = async (path, body, extraHeaders = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  const setCookie = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return { status: res.status, json, setCookie };
};

const jwtPayload = (token) =>
  JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString("utf8"));

/** 改一个字符（保持 0x + 130 hex 的合法外形，但值已不同）。 */
function tamperSignature(signature) {
  const idx = 40;
  const ch = signature[idx];
  const repl = ch === "1" ? "2" : "1";
  return signature.slice(0, idx) + repl + signature.slice(idx + 1);
}

async function main() {
  // ① 临时私钥只进内存；日志里只打印地址
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  const address = account.address.toLowerCase();
  console.log(`自检账户地址（私钥不落盘、不打印）: ${address}`);

  // ② challenge
  const c1 = await postJson("/api/auth/challenge", { address });
  check("challenge 返回 200", c1.status === 200, `status=${c1.status}`);
  check(
    "challenge 返回 message + challengeToken",
    typeof c1.json?.message === "string" && typeof c1.json?.challengeToken === "string"
  );
  const message = c1.json?.message ?? "";
  check(
    "message 含 域名 / 地址 / Nonce / 签发时间 / 过期时间",
    message.includes("域名:") &&
      message.includes(`钱包地址: ${address}`) &&
      message.includes("Nonce:") &&
      message.includes("Issued At:") &&
      message.includes("Expires At:")
  );
  const payload1 = jwtPayload(c1.json.challengeToken);
  const payloadKeys = Object.keys(payload1).sort().join(",");
  check(
    "challengeToken payload 只含 address/exp/nonce",
    payloadKeys === "address,exp,nonce",
    payloadKeys
  );
  check("challengeToken exp 约 7 分钟", payload1.exp - Math.floor(Date.now() / 1000) <= 420);

  // ③ 本地签名 → verify
  const signature1 = await account.signMessage({ message });
  const v1 = await postJson("/api/auth/verify", {
    address,
    signature: signature1,
    challengeToken: c1.json.challengeToken,
  });
  check("verify 返回 200", v1.status === 200, `status=${v1.status} body=${JSON.stringify(v1.json)}`);
  const cookieHeader = (v1.setCookie[0] ?? "").split(";")[0];
  check("verify 下发 ppp_session cookie", cookieHeader.startsWith("ppp_session="));
  check(
    "cookie 属性 HttpOnly + Secure + SameSite=Lax",
    /HttpOnly/i.test(v1.setCookie[0] ?? "") &&
      /Secure/i.test(v1.setCookie[0] ?? "") &&
      /SameSite=Lax/i.test(v1.setCookie[0] ?? ""),
    v1.setCookie[0] ?? ""
  );
  check("verify 返回 address", v1.json?.address === address, String(v1.json?.address));

  // ④ 拿 cookie 打 /api/auth/me
  const meRes = await fetch(`${BASE}/api/auth/me`, { headers: { cookie: cookieHeader } });
  const me = await meRes.json().catch(() => null);
  check(
    "带 cookie 的 /api/auth/me 返回同一地址",
    meRes.status === 200 && me?.address === address,
    JSON.stringify(me)
  );

  // ⑤ 重放同一 challenge（必须被拒，不能二次使用）
  const replay = await postJson("/api/auth/verify", {
    address,
    signature: signature1,
    challengeToken: c1.json.challengeToken,
  });
  check(
    "重放同一 challengeToken 被拒（401/409）",
    replay.status === 401 || replay.status === 409,
    `status=${replay.status} body=${JSON.stringify(replay.json)}`
  );

  // ⑥ 改一个字符的签名（用**新的** challenge，因为上一个已消费）
  const c2 = await postJson("/api/auth/challenge", { address });
  check("第二个 challenge 返回 200", c2.status === 200, `status=${c2.status}`);
  const signature2 = await account.signMessage({ message: c2.json.message });
  const badSignature = tamperSignature(signature2);
  const v2 = await postJson("/api/auth/verify", {
    address,
    signature: badSignature,
    challengeToken: c2.json.challengeToken,
  });
  check("改一个字符的签名被拒（401）", v2.status === 401, `status=${v2.status}`);

  // ⑦ 未登录读接口仍可用
  const anon = await fetch(`${BASE}/api/auth/me`);
  const anonJson = await anon.json().catch(() => null);
  check(
    "未登录 /api/auth/me 返回 {address:null}",
    anon.status === 200 && anonJson?.address === null,
    JSON.stringify(anonJson)
  );

  console.log(failures === 0 ? "\nauth-selftest: 全部通过" : `\nauth-selftest: ${failures} 项失败`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("auth-selftest 运行失败:", err?.message ?? err);
  process.exit(1);
});
