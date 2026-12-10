// Star 积分账本（Base USDC 充值 → 账本 → 源质押 → trust_weight）。
//
// 红线：
//   · 余额**只来自账本**（star_ledger / source_stakes），绝不把链上查询结果当余额；
//   · 链上回执只用于「验证一笔充值」，且 from 必须等于当前会话地址；
//   · 本模块不碰私钥、不代签、不缓存任何链上数据。
import { randomUUID } from "node:crypto";
import { payReferralRebates } from "./referral";
import { query, queryOne, withTransaction } from "./db";
import { getFuelRate } from "./settings";

export const USDC_DECIMALS = 6;

/** 业务错误：code 给前端/接口做机器判断，status 是 HTTP 状态码。 */
export class StarsError extends Error {
  readonly code: string;
  readonly status: number;
  readonly extra: Record<string, unknown>;
  constructor(code: string, status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = "StarsError";
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

/** 1e6 的字符串小数 ↔ 微单位整数（精确，避免浮点比较）。 */
export function toMicro(value: string): bigint {
  const s = String(value).trim();
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return BigInt(-1);
  const intPart = m[1] || "0";
  const frac = (m[2] ?? "").padEnd(USDC_DECIMALS, "0").slice(0, USDC_DECIMALS);
  if ((m[2] ?? "").length > USDC_DECIMALS) return BigInt(-1);
  return BigInt(intPart) * BigInt(10 ** USDC_DECIMALS) + BigInt(frac || "0");
}

/** 微单位 → 固定 6 位小数字符串（落库用，保证 numeric(20,6) 精确）。 */
export function fromMicro(micro: bigint): string {
  const neg = micro < BigInt(0);
  const abs = neg ? -micro : micro;
  const base = BigInt(10 ** USDC_DECIMALS);
  const int = abs / base;
  const frac = (abs % base).toString().padStart(USDC_DECIMALS, "0");
  return `${neg ? "-" : ""}${int}.${frac}`;
}

/**
 * 校验金额：必须是正数、最多 6 位小数。
 * 返回规范化的 6 位小数字符串；不合法返回中文错误。
 */
export function parseAmount(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  let s: string;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return { ok: false, error: "金额必须是有限数字" };
    s = String(raw);
  } else if (typeof raw === "string") {
    s = raw.trim();
  } else {
    return { ok: false, error: "amount 必填（数字或数字字符串）" };
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, error: "金额必须是正数，最多 6 位小数" };
  if (s.includes(".")) {
    const frac = s.split(".")[1];
    if (frac.length > USDC_DECIMALS) return { ok: false, error: "金额最多 6 位小数" };
  }
  const micro = toMicro(s);
  if (micro <= BigInt(0)) return { ok: false, error: "金额必须大于 0" };
  return { ok: true, value: fromMicro(micro) };
}

export type Tx = { query: typeof query };

/** available = 账本 sum(delta)。**唯一**的余额来源。 */
export async function getBalance(address: string): Promise<number> {
  const row = await queryOne<{ v: string }>(
    "select coalesce(sum(delta), 0)::text as v from star_ledger where address = $1",
    [address.toLowerCase()]
  );
  return Number(row?.v ?? "0");
}

/** 该地址在所有源上的已质押总额。 */
export async function getStaked(address: string): Promise<number> {
  const row = await queryOne<{ v: string }>(
    "select coalesce(sum(amount), 0)::text as v from source_stakes where address = $1",
    [address.toLowerCase()]
  );
  return Number(row?.v ?? "0");
}

/** 单个源上某地址的已质押额。 */
export async function getStakedOnSource(sourceId: number, address: string): Promise<number> {
  const row = await queryOne<{ v: string }>(
    "select coalesce(amount, 0)::text as v from source_stakes where source_id = $1 and address = $2",
    [sourceId, address.toLowerCase()]
  );
  return Number(row?.v ?? "0");
}

async function recomputeWith(tx: Tx, sourceId: number): Promise<number> {
  const rows = await tx.query<{ trust_weight: string }>(
    `update sources
        set trust_weight = coalesce((select sum(amount) from source_stakes where source_id = $1), 0)
      where id = $1
      returning trust_weight`,
    [sourceId]
  );
  return Number(rows[0]?.trust_weight ?? "0");
}

/** 重算某源的 trust_weight = 该源被质押的 Star 总额；返回新值。 */
export async function recomputeTrustWeight(sourceId: number): Promise<number> {
  return recomputeWith({ query }, sourceId);
}

/** USDC（6 位小数）→ FUEL 数量字符串（= usdc × rate，整数微单位乘法，**不经过浮点**）。 */
export function usdcToFuel(usdcAmount: string, rate: number): string {
  const micro = toMicro(usdcAmount);
  if (micro <= BigInt(0)) return "0.000000";
  return fromMicro(micro * BigInt(rate));
}

export type CreditDepositInput = {
  address: string;
  txHash: string;
  usdcAmount: string; // 6 位小数字符串
  chainId: number;
  blockNumber: number;
  logIndex: number;
};

/**
 * 入账一笔已验证的充值（单事务）：
 *   star_deposits(tx_hash 主键，含入账当时的 rate) → star_ledger(unique(kind, ref)) → 余额。
 * FUEL 数 = usdcAmount × rate（rate 从 settings 读，后台可改），numeric 精确乘法：
 * 先把 USDC 的 6 位小数转成整数微单位（BigInt），乘以整数 rate，再格式化回 6 位小数。
 * 任一唯一键冲突即回滚并抛 409 TX_ALREADY_CLAIMED —— 防双花的关键。
 */
export async function creditDeposit(
  input: CreditDepositInput
): Promise<{ credited: number; balance: number; rate: number }> {
  const address = input.address.toLowerCase();
  const micro = toMicro(input.usdcAmount);
  if (micro <= BigInt(0)) {
    throw new StarsError("INVALID_AMOUNT", 400, "充值金额必须大于 0");
  }
  const rate = await getFuelRate();
  const stars = fromMicro(micro * BigInt(rate));
  try {
    const balance = await withTransaction(async (tx) => {
      await tx.query(
        "insert into star_deposits (tx_hash, address, usdc_amount, stars, chain_id, block_number, log_index, rate) " +
          "values ($1, $2, $3::numeric, $4::numeric, $5, $6, $7, $8::numeric)",
        [
          input.txHash.toLowerCase(),
          address,
          input.usdcAmount,
          stars,
          input.chainId,
          input.blockNumber,
          input.logIndex,
          rate,
        ]
      );
      await tx.query(
        "insert into star_ledger (address, delta, kind, ref) values ($1, $2::numeric, 'deposit', $3)",
        [address, stars, input.txHash.toLowerCase()]
      );
      // 邀请返点：沿 referred_by 向上最多 N 级分润（同一事务；幂等靠 star_ledger 的唯一 ref）。
      // 失败不能回滚充值本身 ⇒ 单独 try：返点发不出去时只记日志，充值照常入账。
      try {
        await payReferralRebates(tx, { txHash: input.txHash, buyerAddress: address, baseFuel: Number(stars) });
      } catch (err) {
        console.error("[referral] 返点发放失败:", err instanceof Error ? err.message : err);
      }

      const rows = await tx.query<{ v: string }>(
        "select coalesce(sum(delta), 0)::text as v from star_ledger where address = $1",
        [address]
      );
      return Number(rows[0]?.v ?? "0");
    });
    return { credited: Number(stars), balance, rate };
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new StarsError("TX_ALREADY_CLAIMED", 409, "该交易已入账", { txHash: input.txHash });
    }
    throw err;
  }
}

/** 把当前地址锁进同一事务（同地址的质押/撤回/扣费串行，防并发超支）。 */
export async function lockAddress(tx: Tx, address: string): Promise<void> {
  await tx.query("select pg_advisory_xact_lock(hashtext($1))", [`ppp:star:${address}`]);
}

async function requireSource(tx: Tx, sourceId: number): Promise<void> {
  const rows = await tx.query<{ id: number }>("select id from sources where id = $1", [sourceId]);
  if (rows.length === 0) throw new StarsError("SOURCE_NOT_FOUND", 404, "源不存在");
}

/**
 * 质押 Star 到某个源（单事务，随时可撤回，不消耗）：
 *   锁地址 → 校验余额 → upsert source_stakes → 写 ledger（delta<0）→ 重算 trust_weight。
 */
export async function stakeStars(
  address: string,
  sourceId: number,
  amount: string
): Promise<{ available: number; staked: number; trustWeight: number }> {
  const addr = address.toLowerCase();
  const micro = toMicro(amount);
  try {
    return await withTransaction(async (tx) => {
      await lockAddress(tx, addr);
      await requireSource(tx, sourceId);

      const bal = await tx.query<{ v: string }>(
        "select coalesce(sum(delta), 0)::text as v from star_ledger where address = $1",
        [addr]
      );
      const availableMicro = toMicro(bal[0]?.v ?? "0");
      if (availableMicro < micro) {
        throw new StarsError("INSUFFICIENT_BALANCE", 400, "可用 FUEL 不足", {
          available: Number(fromMicro(availableMicro)),
          requested: Number(amount),
        });
      }

      await tx.query(
        `insert into source_stakes (source_id, address, amount, updated_at)
         values ($1, $2, $3::numeric, now())
         on conflict (source_id, address)
         do update set amount = source_stakes.amount + $3::numeric, updated_at = now()`,
        [sourceId, addr, amount]
      );
      await tx.query(
        "insert into star_ledger (address, delta, kind, ref, source_id) values ($1, $2::numeric * -1, 'stake', $3, $4)",
        [addr, amount, `${sourceId}:${randomUUID()}`, sourceId]
      );

      const trustWeight = await recomputeWith(tx, sourceId);
      const stakedRows = await tx.query<{ v: string }>(
        "select coalesce(sum(amount), 0)::text as v from source_stakes where address = $1",
        [addr]
      );
      return {
        available: Number(fromMicro(availableMicro - micro)),
        staked: Number(stakedRows[0]?.v ?? "0"),
        trustWeight,
      };
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new StarsError("CONFLICT", 409, "并发冲突，请重试");
    }
    throw err;
  }
}

/** 撤回某个源上的质押（单事务）：校验该源已质押额 → 减少/删除 → 写 ledger（delta>0）→ 重算。 */
export async function unstakeStars(
  address: string,
  sourceId: number,
  amount: string
): Promise<{ available: number; staked: number; trustWeight: number }> {
  const addr = address.toLowerCase();
  const micro = toMicro(amount);
  try {
    return await withTransaction(async (tx) => {
      await lockAddress(tx, addr);
      await requireSource(tx, sourceId);

      const held = await tx.query<{ v: string }>(
        "select coalesce(amount, 0)::text as v from source_stakes where source_id = $1 and address = $2",
        [sourceId, addr]
      );
      const heldMicro = toMicro(held[0]?.v ?? "0");
      if (heldMicro < micro) {
        throw new StarsError("INSUFFICIENT_STAKE", 400, "该源上已加热的 FUEL 不足", {
          staked: Number(fromMicro(heldMicro)),
          requested: Number(amount),
        });
      }

      const nextMicro = heldMicro - micro;
      await tx.query(
        `insert into source_stakes (source_id, address, amount, updated_at)
         values ($1, $2, $3::numeric, now())
         on conflict (source_id, address)
         do update set amount = $3::numeric, updated_at = now()`,
        [sourceId, addr, fromMicro(nextMicro)]
      );
      await tx.query(
        "delete from source_stakes where source_id = $1 and address = $2 and amount = 0",
        [sourceId, addr]
      );
      await tx.query(
        "insert into star_ledger (address, delta, kind, ref, source_id) values ($1, $2::numeric, 'unstake', $3, $4)",
        [addr, amount, `${sourceId}:${randomUUID()}`, sourceId]
      );

      const trustWeight = await recomputeWith(tx, sourceId);
      const bal = await tx.query<{ v: string }>(
        "select coalesce(sum(delta), 0)::text as v from star_ledger where address = $1",
        [addr]
      );
      const stakedRows = await tx.query<{ v: string }>(
        "select coalesce(sum(amount), 0)::text as v from source_stakes where address = $1",
        [addr]
      );
      return {
        available: Number(bal[0]?.v ?? "0"),
        staked: Number(stakedRows[0]?.v ?? "0"),
        trustWeight,
      };
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new StarsError("CONFLICT", 409, "并发冲突，请重试");
    }
    throw err;
  }
}
