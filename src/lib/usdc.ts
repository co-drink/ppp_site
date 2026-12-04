// Base 上 USDC 转账回执的**纯函数**解析（不碰网络、不碰数据库、不碰私钥），
// 因此可以被 scripts/stars-selftest.mjs 直接 import 做单测。
//
// ERC-20 Transfer(address indexed from, address indexed to, uint256 value)
//   topics[0] = Transfer 事件签名
//   topics[1] = from（左补零到 32 字节）
//   topics[2] = to
//   data      = 32 字节金额（6 位小数）

export type UsdcTransferReason = "NOT_USDC" | "NOT_TREASURY" | "WRONG_SENDER";

export type UsdcLogLike = {
  address: string;
  topics: readonly string[];
  data?: string;
  logIndex?: number | bigint | null;
};

export type ReceiptLike = {
  logs: readonly UsdcLogLike[];
};

export type ParseUsdcTransferOk = { amount: bigint; logIndex: number };
export type ParseUsdcTransferErr = { reason: UsdcTransferReason };
export type ParseUsdcTransferResult = ParseUsdcTransferOk | ParseUsdcTransferErr;

/** keccak256("Transfer(address,address,uint256)") */
export const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

function normAddr(v: string | undefined | null): string | null {
  if (typeof v !== "string") return null;
  let t = v.trim().toLowerCase();
  if (!t.startsWith("0x")) t = `0x${t}`;
  // topics 里是 32 字节左补零：取**末 40 位**（绝不能剥前导零——
  // 收款地址 0x0318... 首位就是 0，剥掉会剩 39 位而全判 NOT_TREASURY）
  const body = t.slice(2).slice(-40);
  if (!/^[0-9a-f]{40}$/.test(body)) return null;
  return `0x${body}`;
}

function isTransferTopic(topic: string | undefined): boolean {
  return typeof topic === "string" && topic.toLowerCase() === ERC20_TRANSFER_TOPIC;
}

function toLogIndex(v: number | bigint | null | undefined): number {
  if (typeof v === "number") return v;
  if (typeof v === "bigint") return Number(v);
  return 0;
}

/**
 * 从交易回执里找「from = 指定地址 → 收款地址」的那一笔 USDC Transfer。
 *
 * 判定顺序（决定失败 reason）：
 *   1. 回执里根本没有 USDC 的 Transfer 日志        → NOT_USDC
 *   2. 有 USDC Transfer，但没有任何一笔打给收款地址 → NOT_TREASURY
 *   3. 有 USDC 打给收款地址，但发起人不是当前用户   → WRONG_SENDER（绝不入账）
 *
 * 命中返回 `{ amount, logIndex }`；amount 为链上原始整数（6 位小数，1 USDC = 10n**6n）。
 */
export function parseUsdcTransfer(
  receipt: ReceiptLike,
  opts: { treasury: string; usdc: string; from: string }
): ParseUsdcTransferResult {
  const logs = Array.isArray(receipt?.logs) ? receipt.logs : [];
  const usdc = opts.usdc.trim().toLowerCase();
  const treasury = normAddr(opts.treasury) ?? ZERO_ADDR;
  const from = normAddr(opts.from) ?? ZERO_ADDR;

  let sawUsdcTransfer = false;
  let sawToTreasury = false;

  for (const log of logs) {
    if (typeof log?.address !== "string") continue;
    if (log.address.trim().toLowerCase() !== usdc) continue; // 不是 USDC 合约
    if (!isTransferTopic(log.topics?.[0])) continue; // 是 USDC 但不是 Transfer 事件
    sawUsdcTransfer = true;

    const to = normAddr(log.topics?.[2]);
    if (to !== treasury) continue; // 没打给收款地址
    sawToTreasury = true;

    const sender = normAddr(log.topics?.[1]);
    if (sender !== from) continue; // 打给了收款地址，但不是当前用户付的钱

    const data = typeof log.data === "string" ? log.data : "0x";
    const body = data.startsWith("0x") ? data.slice(2) : data;
    if (!/^[0-9a-fA-F]*$/.test(body)) return { reason: "NOT_USDC" };
    const amount = body.length ? BigInt(`0x${body}`) : BigInt(0);
    if (amount <= BigInt(0)) continue; // 0 金额不算充值

    return { amount, logIndex: toLogIndex(log.logIndex) };
  }

  if (!sawUsdcTransfer) return { reason: "NOT_USDC" };
  if (!sawToTreasury) return { reason: "NOT_TREASURY" };
  return { reason: "WRONG_SENDER" };
}
