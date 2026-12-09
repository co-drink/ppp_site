// 源燃料账户 / PIN / 点赞点踩（Kevin 2026-12-09）。
//
// 业务口径（逐条对应 Kevin 的八条）：
//   ① 加热改名「添加燃料」，图标用 FUEL（油桶）；
//   ② 每源一个燃料账户：用户添加燃料 = **从自己余额划转**到该源账户（不退）；
//   ③ 任何已登录用户都可以添加燃料；
//   ④ **发布者本人或管理员**可以为源 PIN；
//   ⑤ 列表排序：有 PIN 的在前，PIN 内按火力（FUEL/天）降序，其余按 trust_weight 降序；
//   ⑥ PIN 火力单位 FUEL/天，整数、最小 1；发布者/管理员可改；
//   ⑦ PIN 持续消耗源账户；账户烧空 ⇒ **PIN 自动失效（删行）**，之后充值也不自动恢复；
//   ⑧ 卡片上「添加燃料」按钮的数值 = 该源**累计消耗**（consumed，只增不减）。
//
// **数值与时间都是整数颗粒度（Kevin 2026-12-09 追加）**：
//   - FUEL 最小单位是 1，不存在 0.5 / 0.01；`balance` / `consumed` 全程整数；
//   - 时间颗粒度是**整天**，没有半天：**预扣**制 —— PIN 生效时先扣当天那一天的 `rate`，
//     之后每跨过一个整日边界扣一次 `rate × 跨过的天数`；
//   - 余额不够扣当下这一天 ⇒ 把余额烧到 0 并**立即失效 PIN**（不再是「按秒烧」）。
//
// 结算用「天数差」而不是「按毫秒折算」：`days = floor((now - accrued_at) / 1 天)`，
// `accrued_at += days × 1 天`（保持原始相位，不会因为多次读页面而漂移）。
import { query, queryOne, withTransaction } from "./db";
import { StarsError, type Tx } from "./stars";
import { chargeFee } from "./fuel-ledger";

const DAY_MS = 24 * 60 * 60 * 1000;

export type FuelState = {
  /** 结余（还能烧的，整数）。 */
  balance: number;
  /** 累计已消耗（= 卡片按钮上那个数，整数）。 */
  consumed: number;
  /** PIN 火力（FUEL/天）；null = 未 PIN。 */
  pinRate: number | null;
};

const ZERO: FuelState = { balance: 0, consumed: 0, pinRate: null };

type SettleResult = {
  balance: number;
  consumed: number;
  accruedAt: number;
  rate: number | null;
  /** 需要写库（余额/消耗/时间有变化，或 PIN 失效）。 */
  changed: boolean;
  /** PIN 因余额耗尽而失效。 */
  expired: boolean;
};

/**
 * 纯结算函数：整天预扣。
 *
 * - 无 PIN：**什么都不动**（`accrued_at` 保持原值；下次设 PIN 时会重置为当时，不会补扣）。
 * - 有 PIN 且不足 1 天：不动。
 * - 有 PIN 且跨过 N≥1 天：扣 `rate × N`；余额不够 ⇒ 烧完（`consumed += balance`）并失效 PIN。
 */
function settleMath(
  balance: number,
  consumed: number,
  accruedAt: number,
  rate: number | null,
  now: number
): SettleResult {
  if (rate === null) {
    return { balance, consumed, accruedAt, rate: null, changed: false, expired: false };
  }
  const days = Math.floor((now - accruedAt) / DAY_MS);
  if (days < 1) {
    return { balance, consumed, accruedAt, rate, changed: false, expired: false };
  }
  const need = rate * days;
  if (balance >= need) {
    return {
      balance: balance - need,
      consumed: consumed + need,
      accruedAt: accruedAt + days * DAY_MS,
      rate,
      changed: true,
      expired: false,
    };
  }
  // 不够扣：把剩余余额烧完，PIN 立即失效（不欠账）
  return {
    balance: 0,
    consumed: consumed + balance,
    accruedAt: now,
    rate: null,
    changed: true,
    expired: true,
  };
}

/** 结算某源（单源；写操作用）。 */
export async function settleSourceFuel(sourceId: number, now: number = Date.now()): Promise<FuelState> {
  return await withTransaction(async (tx) => settleInTx(tx, sourceId, now));
}

/** 事务内版本（写操作复用，避免嵌套事务）。 */
async function settleInTx(tx: Tx, sourceId: number, now: number): Promise<FuelState> {
  const row = await tx.query<{ balance: string; consumed: string; accrued_at: string }>(
    "select balance, consumed, accrued_at from source_fuel where source_id = $1 for update",
    [sourceId]
  );
  const pin = await tx.query<{ rate: string }>(
    "select rate from source_pins where source_id = $1",
    [sourceId]
  );
  const rate = pin[0] ? Math.round(Number(pin[0].rate)) : null;

  if (row.length === 0) {
    // 没有账户行（从没加过燃料）：有 PIN 属数据不一致，顺手清掉
    if (rate !== null) await tx.query("delete from source_pins where source_id = $1", [sourceId]);
    await tx.query(
      "insert into source_fuel (source_id) values ($1) on conflict (source_id) do nothing",
      [sourceId]
    );
    return ZERO;
  }

  const r = settleMath(
    Math.round(Number(row[0].balance)),
    Math.round(Number(row[0].consumed)),
    new Date(row[0].accrued_at).getTime(),
    rate,
    now
  );

  if (r.changed) {
    await tx.query(
      "update source_fuel set balance = $2, consumed = $3, accrued_at = $4, updated_at = now() where source_id = $1",
      [sourceId, r.balance, r.consumed, new Date(r.accruedAt).toISOString()]
    );
  }
  if (r.expired) {
    await tx.query("delete from source_pins where source_id = $1", [sourceId]);
  }
  return { balance: r.balance, consumed: r.consumed, pinRate: r.rate };
}

/**
 * 批量读（列表页）：**一次事务、3 条 SQL** 结算所有源。
 *
 * 逐源开事务在 Neon 上要 5×RTT（首页 TTFB 从 3.5s 涨到 5.3s），这里改成：
 * 1 次查账户（FOR UPDATE）+ 1 次查 PIN + 1 次批量 UPDATE + 1 次批量删 PIN。
 * 没有任何 PIN（或都没跨过整日边界）时不产生任何写库。
 */
export async function settleMany(
  sourceIds: number[],
  now: number = Date.now()
): Promise<Map<number, FuelState>> {
  const out = new Map<number, FuelState>();
  if (sourceIds.length === 0) return out;

  return await withTransaction(async (tx) => {
    const fuels = await tx.query<{
      source_id: number;
      balance: string;
      consumed: string;
      accrued_at: string;
    }>(
      "select source_id, balance, consumed, accrued_at from source_fuel where source_id = any($1::int[]) for update",
      [sourceIds]
    );
    const pins = await tx.query<{ source_id: number; rate: string }>(
      "select source_id, rate from source_pins where source_id = any($1::int[])",
      [sourceIds]
    );
    const pinBy = new Map(pins.map((p) => [Number(p.source_id), Math.round(Number(p.rate))]));
    const fuelBy = new Map(fuels.map((f) => [Number(f.source_id), f]));

    // 没有 PIN 也没有账户行 ⇒ 全 0，不写库（线上常态）
    if (pins.length === 0 && fuels.length === 0) {
      for (const id of sourceIds) out.set(id, ZERO);
      return out;
    }

    const updId: number[] = [];
    const updBal: number[] = [];
    const updCon: number[] = [];
    const updAt: string[] = [];
    const exhaust: number[] = [];

    for (const id of sourceIds) {
      const f = fuelBy.get(id);
      const rate = pinBy.get(id) ?? null;
      if (!f) {
        if (rate !== null) exhaust.push(id); // 有 PIN 无账户：清掉
        out.set(id, ZERO);
        continue;
      }
      const r = settleMath(
        Math.round(Number(f.balance)),
        Math.round(Number(f.consumed)),
        new Date(f.accrued_at).getTime(),
        rate,
        now
      );
      if (r.changed) {
        updId.push(id);
        updBal.push(r.balance);
        updCon.push(r.consumed);
        updAt.push(new Date(r.accruedAt).toISOString());
      }
      if (r.expired) exhaust.push(id);
      out.set(id, { balance: r.balance, consumed: r.consumed, pinRate: r.rate });
    }

    if (updId.length > 0) {
      await tx.query(
        `update source_fuel f
            set balance = v.bal, consumed = v.con, accrued_at = v.at, updated_at = now()
           from (select unnest($1::int[]) as sid,
                        unnest($2::numeric[]) as bal,
                        unnest($3::numeric[]) as con,
                        unnest($4::timestamptz[]) as at) v
          where f.source_id = v.sid`,
        [updId, updBal, updCon, updAt]
      );
    }
    if (exhaust.length > 0) {
      await tx.query("delete from source_pins where source_id = any($1::int[])", [exhaust]);
    }
    return out;
  });
}

/** 添加燃料：把 `amount` FUEL 从 `address` 划转到该源账户（**不退**）。 */
export async function addFuel(
  address: string,
  input: { sourceId: number; amount: number }
): Promise<{ state: FuelState; paid: number; userBalance: number }> {
  if (!Number.isInteger(input.amount) || input.amount < 1) {
    throw new StarsError("INVALID_AMOUNT", 400, "燃料数量必须是 ≥1 的整数");
  }
  const amount = input.amount;
  const now = Date.now();
  return await withTransaction(async (tx) => {
    const src = await tx.query<{ id: number }>("select id from sources where id = $1", [input.sourceId]);
    if (src.length === 0) throw new StarsError("SOURCE_NOT_FOUND", 404, "源不存在");

    // 先结算（跨过的整日先扣掉），再入账；不重置 accrued_at，避免白送一天
    await settleInTx(tx, input.sourceId, now);

    const charged = await chargeFee(tx, address, {
      kind: "fuel_add",
      ref: `fuel:${input.sourceId}:${now}:${Math.random().toString(36).slice(2, 8)}`,
      amount,
      sourceId: input.sourceId,
    });

    await tx.query(
      `insert into source_fuel (source_id, balance, consumed, accrued_at)
       values ($1, $2, 0, now())
       on conflict (source_id) do update
         set balance = source_fuel.balance + EXCLUDED.balance, updated_at = now()`,
      [input.sourceId, amount]
    );

    const state = await settleInTx(tx, input.sourceId, now);
    return { state, paid: charged.charged, userBalance: charged.balance };
  });
}

/**
 * 设/改 PIN（发布者本人或管理员）：`rate` = FUEL/天，整数 ≥1。
 *
 * 预扣口径：**首次** PIN 立即扣当天一整天（`balance -= rate`、`consumed += rate`），
 * 并把 `accrued_at` 置为此刻；改火力**不重复扣当天**（当天已付，新火力从下一个整日边界开始）。
 */
export async function setPin(
  address: string,
  input: { sourceId: number; rate: number; admin: boolean }
): Promise<FuelState> {
  if (!Number.isInteger(input.rate) || input.rate < 1) {
    throw new StarsError("INVALID_RATE", 400, "PIN 火力必须是 ≥1 的整数（FUEL/天）");
  }
  const addr = address.toLowerCase();
  const now = Date.now();
  return await withTransaction(async (tx) => {
    const src = await tx.query<{ id: number; submitted_by_address: string | null }>(
      "select id, submitted_by_address from sources where id = $1",
      [input.sourceId]
    );
    if (src.length === 0) throw new StarsError("SOURCE_NOT_FOUND", 404, "源不存在");
    const author = (src[0].submitted_by_address ?? "").trim().toLowerCase();
    if (!input.admin && author !== addr) {
      throw new StarsError("FORBIDDEN", 403, "只有该源的发布者本人或管理员可以 PIN");
    }

    const before = await settleInTx(tx, input.sourceId, now);
    const alreadyPinned = before.pinRate !== null;

    if (before.balance < input.rate) {
      throw new StarsError(
        "NO_FUEL",
        400,
        alreadyPinned
          ? `余额不够下一个整日：当前 ${before.balance} FUEL，${input.rate} FUEL/天`
          : `余额不足 1 天火力：当前 ${before.balance} FUEL，需要 ${input.rate} FUEL/天。请先添加燃料`,
        { available: before.balance, required: input.rate }
      );
    }

    await tx.query(
      `insert into source_pins (source_id, rate, set_by, created_at, updated_at)
       values ($1, $2::numeric, $3, now(), now())
       on conflict (source_id) do update set rate = EXCLUDED.rate, set_by = EXCLUDED.set_by, updated_at = now()`,
      [input.sourceId, input.rate, addr]
    );

    if (!alreadyPinned) {
      // 预扣当天：先付一天，再开始计时
      await tx.query(
        `update source_fuel
            set balance = balance - $2, consumed = consumed + $2, accrued_at = now(), updated_at = now()
          where source_id = $1`,
        [input.sourceId, input.rate]
      );
      return {
        balance: before.balance - input.rate,
        consumed: before.consumed + input.rate,
        pinRate: input.rate,
      };
    }
    return { balance: before.balance, consumed: before.consumed, pinRate: input.rate };
  });
}

/** 取消 PIN（发布者本人或管理员）。 */
export async function clearPin(
  address: string,
  input: { sourceId: number; admin: boolean }
): Promise<FuelState> {
  const addr = address.toLowerCase();
  const now = Date.now();
  return await withTransaction(async (tx) => {
    const src = await tx.query<{ id: number; submitted_by_address: string | null }>(
      "select id, submitted_by_address from sources where id = $1",
      [input.sourceId]
    );
    if (src.length === 0) throw new StarsError("SOURCE_NOT_FOUND", 404, "源不存在");
    const author = (src[0].submitted_by_address ?? "").trim().toLowerCase();
    if (!input.admin && author !== addr) {
      throw new StarsError("FORBIDDEN", 403, "只有该源的发布者本人或管理员可以取消 PIN");
    }
    const state = await settleInTx(tx, input.sourceId, now);
    await tx.query("delete from source_pins where source_id = $1", [input.sourceId]);
    return { ...state, pinRate: null };
  });
}

/** 只读：某源当前状态（不结算，用于后台/诊断）。 */
export async function readFuelState(sourceId: number): Promise<FuelState> {
  const row = await queryOne<{ balance: string; consumed: string }>(
    "select balance, consumed from source_fuel where source_id = $1",
    [sourceId]
  );
  const pin = await queryOne<{ rate: string }>(
    "select rate from source_pins where source_id = $1",
    [sourceId]
  );
  return {
    balance: row ? Math.round(Number(row.balance)) : 0,
    consumed: row ? Math.round(Number(row.consumed)) : 0,
    pinRate: pin ? Math.round(Number(pin.rate)) : null,
  };
}

/** 供列表排序用：一次取全部 PIN 的火力。 */
export async function listPinRates(): Promise<Map<number, number>> {
  const rows = await query<{ source_id: number; rate: string }>(
    "select source_id, rate from source_pins"
  );
  return new Map(rows.map((r) => [Number(r.source_id), Math.round(Number(r.rate))]));
}
