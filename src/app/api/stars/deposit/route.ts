// POST /api/stars/deposit {txHash} —— 验证一笔 Base 上的 USDC 充值并入账。
//
// 安全红线：
//   · 需登录；`from` 必须等于当前会话地址 —— 绝不能贴别人的交易入账；
//   · 只读链（getTransactionReceipt / getBlockNumber），不碰私钥、不代签、不缓存；
//   · 余额只写进账本（star_deposits + star_ledger），链上数据不作为余额依据。
import {
  createPublicClient,
  formatUnits,
  http,
  TransactionReceiptNotFoundError,
} from "viem";
import { base } from "viem/chains";
import { requireSession } from "@/lib/session";
import { parseUsdcTransfer } from "@/lib/usdc";
import { creditDeposit, StarsError, USDC_DECIMALS } from "@/lib/stars";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** Base 主网原生 USDC（6 位小数）。 */
const USDC_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const CHAIN_ID = 8453;
const MIN_CONFIRMATIONS = 3;
const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export async function POST(req: Request) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonFail({ error: "UNAUTHENTICATED" }, 401)
  );
  if (session instanceof Response) return session;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonFail({ error: "BAD_JSON" }, 400);
  }
  const txHash = String((body as { txHash?: unknown })?.txHash ?? "").trim();
  if (!TX_HASH_RE.test(txHash)) return jsonFail({ error: "INVALID_TX_HASH" }, 400);

  const treasury = (process.env.TREASURY_ADDRESS ?? "").trim();
  if (!ADDRESS_RE.test(treasury)) return jsonFail({ error: "TREASURY_NOT_CONFIGURED" }, 503);

  const client = createPublicClient({
    chain: base,
    transport: http(process.env.BASE_RPC_URL || "https://mainnet.base.org"),
  });

  let receipt: Awaited<ReturnType<typeof client.getTransactionReceipt>>;
  try {
    receipt = await client.getTransactionReceipt({ hash: txHash as `0x${string}` });
  } catch (err) {
    if (err instanceof TransactionReceiptNotFoundError) return jsonFail({ error: "TX_NOT_FOUND" }, 404);
    return jsonFail({ error: "RPC_UNAVAILABLE" }, 502);
  }

  if (receipt.status !== "success") return jsonFail({ error: "TX_REVERTED" }, 400);

  let head: bigint;
  try {
    head = await client.getBlockNumber();
  } catch {
    return jsonFail({ error: "RPC_UNAVAILABLE" }, 502);
  }
  const confirmations = Number(head - receipt.blockNumber);
  if (confirmations < MIN_CONFIRMATIONS) {
    return jsonFail({ error: "TOO_FEW_CONFIRMATIONS", confirmations, required: MIN_CONFIRMATIONS }, 425);
  }

  const parsed = parseUsdcTransfer(receipt, {
    treasury,
    usdc: USDC_ADDRESS,
    from: session.address,
  });
  if ("reason" in parsed) return jsonFail({ error: parsed.reason }, 400);

  const usdcAmount = formatUnits(parsed.amount, USDC_DECIMALS);
  try {
    const result = await creditDeposit({
      address: session.address,
      txHash,
      usdcAmount,
      chainId: CHAIN_ID,
      blockNumber: Number(receipt.blockNumber),
      logIndex: parsed.logIndex,
    });
    return jsonOk({
      credited: result.credited,
      balance: result.balance,
      rate: result.rate, // 入账当时的兑换率（1 USDC = rate FUEL）
      txHash,
      confirmations,
    });
  } catch (err) {
    if (err instanceof StarsError) {
      return jsonFail({ error: err.code, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
