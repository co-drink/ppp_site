// 极简 HS256 JWT（签发 / 校验），零第三方依赖（next-auth 已彻底移除）。
// 密钥只从 AUTH_SECRET 读；**惰性解析**——只有真正签/验时才要求存在，
// 这样 `next build` 收集页面数据时不会因缺 env 直接炸模块加载。
import crypto from "node:crypto";

export type JwtPayload = Record<string, unknown> & { exp?: number };

const PUBLIC_PLACEHOLDER = "your-secret-key-here";

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function getSecret(): string {
  const raw = (process.env.AUTH_SECRET ?? "").trim();
  if (!raw) {
    throw new Error(
      "AUTH_SECRET is not configured — refusing to sign or verify session tokens with an unknown key"
    );
  }
  if (raw === PUBLIC_PLACEHOLDER) {
    throw new Error("AUTH_SECRET is the public placeholder — refusing to use it");
  }
  return raw;
}

export function signJwt(payload: JwtPayload): string {
  const header = { alg: "HS256", typ: "JWT" };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;
  const signature = crypto.createHmac("sha256", getSecret()).update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}

/** 校验签名与 exp；任何不合法一律抛错（调用方按「未登录 / 挑战无效」处理）。 */
export function verifyJwt(token: string): JwtPayload {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid token format");

  const [encodedHeader, encodedPayload, signature] = parts;
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest("base64url");

  const actualBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expected);
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    throw new Error("Invalid token signature");
  }

  const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as JwtPayload;
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp === "number" && payload.exp <= now) throw new Error("Token expired");
  return payload;
}
