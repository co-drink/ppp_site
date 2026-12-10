// 邀请注册 + 多级返点（Kevin 2026-12-09）。
//
// 口径：
//   · 邀请链接 = `https://love3p.com/<sourceId>/<编码后的用户 id>`；编码 = **base36**（小写，无前缀）。
//     访问该链接时由 `src/middleware.ts` 把 `ppp_ref` cookie 种下并 rewrite 回 `/<sourceId>`；
//     被邀请人**首次连接钱包**时（`/api/auth/verify`）把 `users.referred_by` 绑定到邀请人。
//   · 返点触发点：被邀请人**充值（USDC → FUEL）**入账时，沿 `referred_by` 向上最多 `levels` 级分润。
//   · 比例：第 1 级 = `l1_bp / 10000`，第 n 级 = 第 n-1 级 × `decay_bp / 10000`。
//     默认 5 级 / 1000bp(10%) / 3000bp(30%) ⇒ 10% · 3% · 0.9% · 0.27% · 0.081%。
//   · **FUEL 不足 1 按 1 算**（`Math.max(1, round(...))`），入账走 `star_ledger(kind='referral')`，
//     `ref = ref:<txHash>:L<n>` 命中 `uq_star_ledger_kind_ref` ⇒ 同一笔充值同一级只发一次。
//   · 返点只写账本（余额 = sum(delta)），不碰 `source_fuel`，也不产生新的充值记录。
import { query, queryOne } from "./db";
import { REFERRAL_COOKIE } from "./referral-cookie";
import type { Tx } from "./stars";

export const KEY_LEVELS = "referral_levels";
export const KEY_L1_BP = "referral_l1_bp";
export const KEY_DECAY_BP = "referral_decay_bp";

/** 兜底默认值（settings 行缺失时用）：5 级、首级 10%、每级递减到上一级的 30%。 */
export const DEFAULT_REFERRAL = { levels: 5, l1Bp: 1000, decayBp: 3000 } as const;

/** 输入护栏（不是业务策略，只挡手滑）：级数 1..10、比例 0..10000 基点。 */
export const MAX_LEVELS = 10;

export { REFERRAL_COOKIE };

export type ReferralConfig = { levels: number; l1Bp: number; decayBp: number };

type Cache = { cfg: ReferralConfig; at: number };
const CACHE_TTL_MS = 30_000;
let cache: Cache | null = null;

function toInt(raw: unknown, fallback: number, min: number, max: number): number {
  const s = String(raw ?? "").trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
}

/** 读返点配置（进程内 30s 缓存；读库失败回落缓存再回落默认值）。 */
export async function getReferralConfig(): Promise<ReferralConfig> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.cfg;
  try {
    const rows = await query<{ key: string; value: string }>(
      "select key, value from settings where key = any($1::text[])",
      [[KEY_LEVELS, KEY_L1_BP, KEY_DECAY_BP]]
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const cfg: ReferralConfig = {
      levels: toInt(map.get(KEY_LEVELS), DEFAULT_REFERRAL.levels, 1, MAX_LEVELS),
      l1Bp: toInt(map.get(KEY_L1_BP), DEFAULT_REFERRAL.l1Bp, 1, 10000),
      decayBp: toInt(map.get(KEY_DECAY_BP), DEFAULT_REFERRAL.decayBp, 0, 10000),
    };
    cache = { cfg, at: now };
    return cfg;
  } catch {
    return cache?.cfg ?? { ...DEFAULT_REFERRAL };
  }
}

/** 校验入参；不合法抛错（调用方转 400）。 */
export function validateReferralConfig(input: unknown): ReferralConfig {
  const b = (input ?? {}) as Record<string, unknown>;
  const levels = Number(b.levels);
  const l1Bp = Number(b.l1Bp);
  const decayBp = Number(b.decayBp);
  if (!Number.isInteger(levels) || levels < 1 || levels > MAX_LEVELS) {
    throw new RangeError(`级数必须是 1..${MAX_LEVELS} 的整数`);
  }
  if (!Number.isInteger(l1Bp) || l1Bp < 1 || l1Bp > 10000) {
    throw new RangeError("首级返点必须是 1..10000 基点（10000 = 100%）");
  }
  if (!Number.isInteger(decayBp) || decayBp < 0 || decayBp > 10000) {
    throw new RangeError("每级递减比率必须是 0..10000 基点（3000 = 上一级的 30%）");
  }
  return { levels, l1Bp, decayBp };
}

/** 写配置并**回读确认**（返回库里的值，不是入参）。 */
export async function setReferralConfig(cfg: ReferralConfig): Promise<ReferralConfig> {
  const pairs: Array<[string, string]> = [
    [KEY_LEVELS, String(cfg.levels)],
    [KEY_L1_BP, String(cfg.l1Bp)],
    [KEY_DECAY_BP, String(cfg.decayBp)],
  ];
  for (const [key, value] of pairs) {
    await query(
      "insert into settings (key, value) values ($1, $2) " +
        "on conflict (key) do update set value = excluded.value",
      [key, value]
    );
  }
  cache = null;
  return await getReferralConfig();
}

/** 用户 id → 邀请码（base36 小写）。 */
export function encodeUserId(id: number): string {
  return Math.trunc(id).toString(36);
}

/** 邀请码 → 用户 id；非法返回 null（只认 1..8 位 [0-9a-z]）。 */
export function decodeReferralCode(raw: string | null | undefined): number | null {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!/^[0-9a-z]{1,8}$/.test(s)) return null;
  const n = parseInt(s, 36);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * 绑定邀请人：只在 `referred_by` 为空时生效（**先来后到，不覆盖**），
 * 且禁止自己邀请自己。返回是否真的写入了。
 */
export async function bindReferral(address: string, code: string | null | undefined): Promise<boolean> {
  const referrerId = decodeReferralCode(code);
  if (!referrerId) return false;
  const addr = address.trim().toLowerCase();
  try {
    const rows = await query<{ id: number }>(
      // lower(address) 比对：登录侧已统一小写，这里再兜一层（历史行/手工行可能大小写混写）
      "update users set referred_by = $2, referred_at = now() " +
        "where lower(address) = $1 and referred_by is null and id <> $2 returning id",
      [addr, referrerId]
    );
    return rows.length > 0;
  } catch {
    return false; // 邀请人 id 不存在 / 库不可用：绑定失败不影响登录
  }
}

/** 邀请信息（钱包页展示用）：邀请码 + 一个在架源作为链接载体。 */
export async function getInviteInfo(address: string): Promise<{ code: string; sourceId: string } | null> {
  try {
    const row = await queryOne<{ id: number; source_id: string | null }>(
      "select u.id, (select s.source_id from sources s where s.status = 'active' " +
        "order by s.trust_weight desc, s.id asc limit 1) as source_id " +
        "from users u where u.address = $1",
      [address.trim().toLowerCase()]
    );
    if (!row?.source_id) return null;
    return { code: encodeUserId(row.id), sourceId: row.source_id };
  } catch {
    return null;
  }
}

/** 向上取 `levels` 级邀请人（第 1 项 = 直接邀请人）。 */
async function uplineChain(tx: Tx, buyerAddress: string, levels: number): Promise<string[]> {
  const rows = await tx.query<{ address: string }>(
    `with recursive chain as (
       select u.id, u.address, u.referred_by, 1 as depth
         from users u where u.address = $1
       union all
       select p.id, p.address, p.referred_by, c.depth + 1
         from users p join chain c on p.id = c.referred_by
        where c.depth <= $2
     )
     select address from chain where depth > 1 order by depth asc limit $2`,
    [buyerAddress, levels]
  );
  return rows.map((r) => r.address);
}

export type RebateRow = { level: number; address: string; fuel: number; rateBp: number };

/**
 * 充值入账后分润：沿邀请链向上最多 `levels` 级，每级入账 `max(1, round(baseFuel × 该级比例))`。
 *
 * 幂等：`ref = ref:<txHash>:L<n>` + `uq_star_ledger_kind_ref` ⇒ 同一笔充值同一级只发一次；
 * `referral_rebates` 再记一份明细（唯一键 `(deposit_tx, level)`）供后台对账。
 */
export async function payReferralRebates(
  tx: Tx,
  input: { txHash: string; buyerAddress: string; baseFuel: number }
): Promise<RebateRow[]> {
  const buyer = input.buyerAddress.trim().toLowerCase();
  const base = Math.max(0, Math.trunc(input.baseFuel));
  if (base <= 0) return [];

  const cfg = await getReferralConfig();
  const chain = await uplineChain(tx, buyer, cfg.levels);
  if (chain.length === 0) return [];

  const out: RebateRow[] = [];
  let rate = cfg.l1Bp / 10000;
  for (let i = 0; i < chain.length; i += 1) {
    const level = i + 1;
    const beneficiary = chain[i].trim().toLowerCase();
    const rateBp = Math.round(rate * 10000);
    // FUEL 不足 1 按 1 算（Kevin 口径）
    const fuel = Math.max(1, Math.round(base * rate));

    if (beneficiary !== buyer) {
      const inserted = await tx.query<{ id: string }>(
        "insert into star_ledger (address, delta, kind, ref) values ($1, $2::numeric, 'referral', $3) " +
          "on conflict (kind, ref) where ref is not null do nothing returning id",
        [beneficiary, fuel, `ref:${input.txHash.toLowerCase()}:L${level}`]
      );
      if (inserted.length > 0) {
        await tx.query(
          "insert into referral_rebates (deposit_tx, buyer_address, beneficiary_address, level, rate_bp, base_fuel, fuel) " +
            "values ($1, $2, $3, $4, $5, $6, $7) on conflict (deposit_tx, level) do nothing",
          [input.txHash.toLowerCase(), buyer, beneficiary, level, rateBp, base, fuel]
        );
        out.push({ level, address: beneficiary, fuel, rateBp });
      }
    }
    rate *= cfg.decayBp / 10000;
  }
  return out;
}
