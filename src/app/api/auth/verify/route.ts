// POST /api/auth/verify —— 钱包签名登录第二步：验签 + 消费挑战码 + 签发会话 cookie。
// body: { address, signature, challengeToken }
// 顺序是安全语义，不得调换：解 token → 读库 → 校验未过期/地址一致 → viem 验签 → 原子删行（单次使用）。
import { cookies } from "next/headers";
import { recoverMessageAddress } from "viem";
import { query, queryOne } from "@/lib/db";
import { signJwt, verifyJwt } from "@/lib/jwt";
import { SESSION_MAX_AGE_SECONDS, buildSessionCookie } from "@/lib/session";
import { bindReferral } from "@/lib/referral";
import { normalizeAddress } from "@/lib/wallet-auth";
import { jsonError } from "@/lib/validate";

export const dynamic = "force-dynamic";

const SIGNATURE_RE = /^0x[0-9a-fA-F]{130}$/; // 65B secp256k1 签名

type ChallengeRow = {
  nonce: string;
  address: string;
  message: string;
  issued_at: number | string;
  expires_at: number | string;
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const input = (body ?? {}) as { address?: unknown; signature?: unknown; challengeToken?: unknown };

  const address = normalizeAddress(input.address);
  const signature = typeof input.signature === "string" ? input.signature.trim() : "";
  const challengeToken = typeof input.challengeToken === "string" ? input.challengeToken.trim() : "";

  if (!address || !signature || !challengeToken) {
    return jsonError("address、signature、challengeToken 缺一不可", 400);
  }

  // ① 解 challengeToken（签名 + exp）
  let payload: { nonce?: unknown; address?: unknown };
  try {
    payload = verifyJwt(challengeToken) as { nonce?: unknown; address?: unknown };
  } catch {
    return jsonError("挑战码无效或已过期", 401);
  }
  const nonce = String(payload.nonce ?? "");
  const tokenAddress = String(payload.address ?? "").trim().toLowerCase();
  if (!nonce || tokenAddress !== address) return jsonError("挑战码与地址不匹配", 401);

  // ② 读库里该 nonce 的挑战记录
  const row = await queryOne<ChallengeRow>(
    "select nonce, address, message, issued_at, expires_at from wallet_auth_challenge where nonce = $1",
    [nonce]
  ).catch(() => null);
  const now = Math.floor(Date.now() / 1000);
  if (
    !row ||
    String(row.address).trim().toLowerCase() !== address ||
    Number(row.expires_at) <= now
  ) {
    // 查无 / 地址不符 / 已过期 ⇒ 已被消费或已失效（重放同一 challenge 走到这里）
    return jsonError("挑战码已被使用或已过期", 401);
  }

  // ③ 签名格式（改一个字符仍会落到这里或下一步 ⇒ 401，绝不 500）
  if (!SIGNATURE_RE.test(signature)) return jsonError("签名无效", 401);

  // ④ viem 验签：对**落库的原文消息**恢复地址，再大小写不敏感比对
  let recovered: string;
  try {
    recovered = await recoverMessageAddress({
      message: row.message,
      signature: signature as `0x${string}`,
    });
  } catch {
    return jsonError("签名无效", 401); // 验签失败不删行：坏签名不打掉用户自己的挑战
  }
  if (recovered.toLowerCase() !== address) {
    return jsonError("签名与钱包地址不匹配", 401);
  }

  // ⑤ 单次使用：验签通过才原子消费（DELETE … RETURNING；并发双击只有一方拿到行）
  const consumed = await query<{ nonce: string }>(
    "delete from wallet_auth_challenge where nonce = $1 returning nonce",
    [nonce]
  ).catch(() => [] as { nonce: string }[]);
  if (!consumed.length) return jsonError("挑战码已被使用", 409);

  // ⑥ upsert 用户（首登建行，之后只刷 last_seen_at）
  try {
    await query(
      "insert into users (address, last_seen_at) values ($1, now()) " +
        "on conflict (address) do update set last_seen_at = now()",
      [address]
    );
  } catch {
    return jsonError("会话写入失败", 500);
  }

  // ⑥.5 邀请绑定：访问过 `/<sourceId>/<邀请码>` 的浏览器带着 `ppp_ref` cookie，
  //      首次登录时把 referred_by 绑到邀请人（先来后到，已有邀请人不覆盖；失败不影响登录）。
  try {
    const ref = (await cookies()).get("ppp_ref")?.value ?? null;
    if (ref) await bindReferral(address, ref);
  } catch {
    /* cookie 读不到 / 绑定失败都不该挡住登录 */
  }

  // ⑦ 签发会话 JWT → httpOnly + Secure + SameSite=Lax cookie（7 天）
  const sessionToken = signJwt({
    address,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  });

  return new Response(JSON.stringify({ address }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "set-cookie": buildSessionCookie(sessionToken),
    },
  });
}
