// POST /api/auth/challenge —— 钱包签名登录第一步：签发一次性挑战。
// body: { address } → { challengeToken, message }（message 原文同步落库，verify 只认库里那份）。
import crypto from "node:crypto";
import { query } from "@/lib/db";
import { signJwt } from "@/lib/jwt";
import {
  buildWalletSignMessage,
  CHALLENGE_TOKEN_TTL_SECONDS,
  CHALLENGE_TTL_SECONDS,
  normalizeAddress,
} from "@/lib/wallet-auth";
import { jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const address = normalizeAddress((body as { address?: unknown } | null)?.address);
  if (!address) return jsonError("钱包地址格式不正确（需要 0x + 40 位十六进制）", 400);

  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = issuedAt + CHALLENGE_TTL_SECONDS;
  const nonce = crypto.randomBytes(16).toString("hex"); // 16B ⇒ 32 hex

  try {
    // 顺手清理过期挑战码（幂等，不影响在途挑战）
    await query("delete from wallet_auth_challenge where expires_at <= $1", [issuedAt]);

    const message = buildWalletSignMessage(address, nonce, issuedAt, expiresAt);
    await query(
      "insert into wallet_auth_challenge (nonce, address, message, issued_at, expires_at) " +
        "values ($1, $2, $3, $4, $5)",
      [nonce, address, message, issuedAt, expiresAt]
    );

    // challengeToken = JWT，payload 只含 nonce + address + exp（7 分钟）
    const challengeToken = signJwt({
      nonce,
      address,
      exp: issuedAt + CHALLENGE_TOKEN_TTL_SECONDS,
    });

    return jsonOk({ challengeToken, message });
  } catch {
    return jsonError("挑战码签发失败", 500);
  }
}
