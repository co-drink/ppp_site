// FUEL 账本侧：余额断言 + 扣费（阶段 A，2026-12-08）。
//
// 账本口径与 stars.ts 完全一致：余额 = `sum(star_ledger.delta)`，扣费 = 写一行 delta < 0。
// 红线：**只接调用方已有的事务**（`tx`），自己绝不开事务 ——
// 「扣了钱但目标行没写进去」必须在物理上不可能（任何一步抛错 → 调用方整体 ROLLBACK）。
// 定价常量与纯函数在 `@/lib/fuel`（那份文件零 import，能被 node --test 直接 import）。
import { StarsError, fromMicro, lockAddress, toMicro, type Tx } from "./stars";

/** 扣费种类：`submit_fee`（提交源）| `mirror_fee`（备用地址）。 */
export type FeeKind = "submit_fee" | "mirror_fee" | "fuel_add";

/** numeric 文本（DB 的 `sum(delta)::text`）→ 6 位小数的整数微单位（保守解析）。
 *  解析不了按 0 处理：宁可判「余额不足」也绝不超支。 */
function toMicroLoose(raw: string): bigint {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(raw).trim());
  if (!m) return BigInt(0);
  const frac = (m[3] ?? "").slice(0, 6).padEnd(6, "0");
  const v = BigInt(m[2]) * BigInt(1_000_000) + BigInt(frac || "0");
  return m[1] === "-" ? -v : v;
}

/** 读账本余额（微单位）；调用方应已在同一事务里 `lockAddress`。 */
export async function ledgerMicro(tx: Tx, address: string): Promise<bigint> {
  const rows = await tx.query<{ v: string }>(
    "select coalesce(sum(delta), 0)::text as v from star_ledger where address = $1",
    [address.toLowerCase()]
  );
  return toMicroLoose(rows[0]?.v ?? "0");
}

/** 余额断言：不足抛 400 INSUFFICIENT_BALANCE（文案带当前余额与所需，机器字段也带）。 */
export async function assertBalance(tx: Tx, address: string, amount: number): Promise<void> {
  const available = await ledgerMicro(tx, address);
  const required = toMicro(String(amount));
  if (available < required) {
    throw new StarsError(
      "INSUFFICIENT_BALANCE",
      400,
      `FUEL 余额不足：当前 ${fromMicro(available)} FUEL，本次需要 ${amount} FUEL`,
      { available: Number(fromMicro(available)), required: amount }
    );
  }
}

export type ChargeInput = {
  /** `submit_fee`（提交源）| `mirror_fee`（备用地址）。 */
  kind: FeeKind;
  /** 幂等键：submit → `submit:<sourceId>`；mirror → `mirror:<sourceId>:<position>`。 */
  ref: string;
  /** 扣多少 FUEL（正整数）。 */
  amount: number;
  /** 关联的源（sources.id）。 */
  sourceId?: number;
};

/**
 * 在**调用方的事务里**扣一笔费：锁地址 → 校验余额 → 写 `star_ledger(delta = -amount)`。
 * 返回扣后余额。余额不足抛 400 INSUFFICIENT_BALANCE；ref 重复由 unique(kind, ref) 兜住（23505）。
 */
export async function chargeFee(
  tx: Tx,
  address: string,
  input: ChargeInput
): Promise<{ balance: number; charged: number }> {
  if (!Number.isInteger(input.amount) || input.amount < 1) {
    throw new RangeError("扣费金额必须是正整数");
  }
  const addr = address.toLowerCase();
  await lockAddress(tx, addr);
  const available = await ledgerMicro(tx, addr);
  const required = toMicro(String(input.amount));
  if (available < required) {
    throw new StarsError(
      "INSUFFICIENT_BALANCE",
      400,
      `FUEL 余额不足：当前 ${fromMicro(available)} FUEL，本次需要 ${input.amount} FUEL`,
      { available: Number(fromMicro(available)), required: input.amount }
    );
  }
  await tx.query(
    "insert into star_ledger (address, delta, kind, ref, source_id) values ($1, $2::numeric * -1, $3, $4, $5)",
    [addr, input.amount, input.kind, input.ref, input.sourceId ?? null]
  );
  return { balance: Number(fromMicro(available - required)), charged: input.amount };
}
