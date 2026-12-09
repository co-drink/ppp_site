// 源燃料账户 / PIN / 点赞点踩（Kevin 2026-12-09）。
//
// 业务口径（逐条对应 Kevin 的八条）：
//   ① 加热改名「添加燃料」，图标用 FUEL（油桶）；
//   ② 每源一个燃料账户：用户添加燃料 = **从自己余额划转**到该源账户（不退）；
//   ③ 任何已登录用户都可以添加燃料；
//   ④ **发布者本人或管理员**可以为源 PIN；
//   ⑤ 列表排序：有 PIN 的在前，PIN 内按火力（FUEL/天）降序，其余按 trust_weight 降序；
//   ⑥ PIN 火力单位 FUEL/天，整数、最小 1；发布者/管理员可改；
//   ⑦ PIN 持续消耗源账户——**惰性结算**（读/写时按 accrued_at 补算），无 cron；
//      账户烧到 0 ⇒ **PIN 自动失效（删行）**，之后充值也不自动恢复；
//   ⑧ 卡片上「添加燃料」按钮的数值 = 该源**累计消耗**的燃料（consumed，只增不减）。
//
// 结算公式：`cost = rate × 经过天数`，`take = min(cost, balance)`；
// `balance -= take`、`consumed += take`、`accrued_at = now()`。
// 若这次因余额不足而没烧满（take < cost）⇒ 余额已归零 ⇒ 删 PIN（自动失效）。
import { query, queryOne, withTransaction } from "./db";
import { StarsError, type Tx } from "./stars";
import { chargeFee } from "./fuel-ledger";

/** 一天的秒数（结算按秒算比例，避免整数天取整造成的跳变）。 */
const DAY_MS = 24 * 60 * 60 * 1000;

export type FuelState = {
  /** 结余（还能烧的）。 */
  balance: number;
  /** 累计已消耗（= 卡片按钮上那个数）。 */
  consumed: number;
  /** PIN 火力（FUEL/天）；null = 未 PIN。 */
  pinRate: number | null;
};

const ZERO: FuelState = { balance: 0, consumed: 0, pinRate: null };

/** 结算某源：把 accrued_at 到现在这段时间的 PIN 消耗结掉。返回结算后的状态。 */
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
  const rate = pin[0] ? Number(pin[0].rate) : null;

  if (row.length === 0) {
    // 没有账户行（从没加过燃料）：有 PIN 也应当已被删；这里补一个空账户便于后续写入。
    if (rate !== null) await tx.query("delete from source_pins where source_id = $1", [sourceId]);
    await tx.query(
      "insert into source_fuel (source_id) values ($1) on conflict (source_id) do nothing",
      [sourceId]
    );
    return ZERO;
  }

  let balance = Number(row[0].balance);
  let consumed = Number(row[0].consumed);
  const accruedAt = new Date(row[0].accrued_at).getTime();

  if (rate !== null) {
    const elapsed = Math.max(0, now - accruedAt);
    const full = (rate * elapsed) / DAY_MS;
    const take = Math.min(full, balance);
    if (take > 0) {
      balance -= take;
      consumed += take;
    }
    const exhausted = take < full - 1e-9; // 余额烧穿（含余额本来就是 0）
    await tx.query(
      "update source_fuel set balance = $2::numeric, consumed = $3::numeric, accrued_at = $4, updated_at = now() where source_id = $1",
      [sourceId, balance, consumed, new Date(now).toISOString()]
    );
    if (exhausted) {
      // ⑦ 账户烧到 0 ⇒ PIN 自动失效（之后充值不自动恢复）
      await tx.query("delete from source_pins where source_id = $1", [sourceId]);
      return { balance, consumed, pinRate: null };
    }
    return { balance, consumed, pinRate: rate };
  }

  // 没有 PIN：只需推进 accrued_at（下次 PIN 不会把这段时间算进去）
  await tx.query(
    "update source_fuel set accrued_at = $2, updated_at = now() where source_id = $1",
    [sourceId, new Date(now).toISOString()]
  );
  return { balance, consumed, pinRate: null };
}

/**
 * 批量读（列表页）：**一次事务、3 条 SQL** 结算所有源。
 *
 * 逐源开事务在 Neon 上要 5×RTT（首页 TTFB 从 3.5s 涨到 5.3s），这里改成：
 * 1 次查账户（FOR UPDATE）+ 1 次查 PIN + 1 次批量 UPDATE + 1 次批量删 PIN。
 * 没有任何 PIN 且账户行都不存在时直接返回全 0，不写库。
 */
export async function settleMany(
  sourceIds: number[],
  now: number = Date.now()
): Promise<Map<number, FuelState>> {
  const out = new Map<number, FuelState>();
  if (sourceIds.length === 0) return out;

  return await withTransaction(async (tx) => {
    const fuels = await tx.query<{ source_id: number; balance: string; consumed: string; accrued_at: string }>(
      "select source_id, balance, consumed, accrued_at from source_fuel where source_id = any($1::int[]) for update",
      [sourceIds]
    );
    const pins = await tx.query<{ source_id: number; rate: string }>(
      "select source_id, rate from source_pins where source_id = any($1::int[])",
      [sourceIds]
    );
    const pinBy = new Map(pins.map((p) => [Number(p.source_id), Number(p.rate)]));
    const fuelBy = new Map(fuels.map((f) => [Number(f.source_id), f]));

    // 没有 PIN 也没有账户行 ⇒ 全 0，不产生任何写入（线上常态，零 RTT 开销）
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
        // 从没加过燃料：没有账户行就当作 0（有 PIN 说明数据不一致，顺手清掉）
        if (rate !== null) exhaust.push(id);
        out.set(id, ZERO);
        continue;
      }
      let balance = Number(f.balance);
      let consumed = Number(f.consumed);
      const accruedAt = new Date(f.accrued_at).getTime();

      if (rate !== null) {
        const elapsed = Math.max(0, now - accruedAt);
        const full = (rate * elapsed) / DAY_MS;
        const take = Math.min(full, balance);
        if (take > 0) {
          balance -= take;
          consumed += take;
        }
        updId.push(id);
        updBal.push(balance);
        updCon.push(consumed);
        updAt.push(new Date(now).toISOString());
        if (take < full - 1e-9) exhaust.push(id); // 余额烧穿 ⇒ PIN 自动失效
        out.set(id, { balance, consumed, pinRate: take < full - 1e-9 ? null : rate });
      } else {
        // 没有 PIN：只推进 accrued_at（下次 PIN 不会把这段时间算进去）
        updId.push(id);
        updBal.push(balance);
        updCon.push(consumed);
        updAt.push(new Date(now).toISOString());
        out.set(id, { balance, consumed, pinRate: null });
      }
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

    // 先结算一次，保证 accrued_at 是最新的（避免把"加燃料前"的时间算到新余额上）
    await settleInTx(tx, input.sourceId, now);

    const charged = await chargeFee(tx, address, {
      kind: "fuel_add",
      ref: `fuel:${input.sourceId}:${now}:${Math.random().toString(36).slice(2, 8)}`,
      amount,
      sourceId: input.sourceId,
    });

    await tx.query(
      `insert into source_fuel (source_id, balance, consumed, accrued_at)
       values ($1, $2::numeric, 0, now())
       on conflict (source_id) do update
         set balance = source_fuel.balance + EXCLUDED.balance, updated_at = now()`,
      [input.sourceId, amount]
    );

    const state = await settleInTx(tx, input.sourceId, now);
    return { state, paid: charged.charged, userBalance: charged.balance };
  });
}

/** 设/改 PIN（发布者本人或管理员）：`rate` = FUEL/天，整数 ≥1。 */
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

    const state = await settleInTx(tx, input.sourceId, now);
    if (state.balance <= 0) {
      throw new StarsError(
        "NO_FUEL",
        400,
        "该源账户还没有燃料：PIN 会持续消耗燃料，请先添加燃料再 PIN"
      );
    }

    await tx.query(
      `insert into source_pins (source_id, rate, set_by, created_at, updated_at)
       values ($1, $2::numeric, $3, now(), now())
       on conflict (source_id) do update set rate = EXCLUDED.rate, set_by = EXCLUDED.set_by, updated_at = now()`,
      [input.sourceId, input.rate, addr]
    );
    return { ...state, pinRate: input.rate };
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
    balance: row ? Number(row.balance) : 0,
    consumed: row ? Number(row.consumed) : 0,
    pinRate: pin ? Number(pin.rate) : null,
  };
}

/** 供列表排序用：一次取全部 PIN 的火力。 */
export async function listPinRates(): Promise<Map<number, number>> {
  const rows = await query<{ source_id: number; rate: string }>(
    "select source_id, rate from source_pins"
  );
  return new Map(rows.map((r) => [Number(r.source_id), Number(r.rate)]));
}
