// EVM 钱包签名登录的挑战消息（与 seafood `buildWalletSignMessage` 同构的中文模板）。
// 消息原文由服务端落库（wallet_auth_challenge.message），verify 侧只对落库原文做验签，
// 绝不重算 —— 模板漂移不会让旧挑战的签名验不过。
import { isAddress } from "viem";

/** 挑战码 TTL：5 分钟。 */
export const CHALLENGE_TTL_SECONDS = 300;
/** challengeToken（JWT）TTL：7 分钟（比挑战码长 2 分钟，保证 verify 时 token 仍有效）。 */
export const CHALLENGE_TOKEN_TTL_SECONDS = 420;
/** 站点域名（消息首段）。 */
export const SITE_DOMAIN = process.env.SITE_DOMAIN || "love3p.com";

/** 校验并归一化：0x + 40 hex（viem isAddress），返回小写地址；非法返回 null。 */
export function normalizeAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const address = raw.trim();
  if (!isAddress(address)) return null;
  return address.toLowerCase();
}

function isoUtc(epochSeconds: number): string {
  return new Date(epochSeconds * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");
}

export function buildWalletSignMessage(
  address: string,
  nonce: string,
  issuedAt: number,
  expiresAt: number
): string {
  return [
    "PPP Wallet Sign-In",
    `域名: ${SITE_DOMAIN}`,
    "",
    "请签名确认你持有该钱包地址，用于登录 PPP。",
    "本次签名不会发起链上交易，也不会消耗 gas。",
    "",
    `钱包地址: ${address}`,
    `Nonce: ${nonce}`,
    `Issued At: ${isoUtc(issuedAt)}`,
    `Expires At: ${isoUtc(expiresAt)}`,
  ].join("\n");
}
