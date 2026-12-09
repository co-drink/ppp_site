// 运行时可配置项（`settings` 表）——阶段 A（2026-12-08）唯一项：FUEL ↔ USDC 兑换率。
//
// 红线：
//   · 兑换率**后台可改、绝不写死**在代码里（默认值只在 key 缺失 / 库不可用时兜底）；
//   · 写入必须是**正整数**（1 USDC = rate FUEL），由 `setFuelRate` 单点校验；
//   · 入账侧用 numeric 乘法（见 stars.ts#creditDeposit：micro × rate，整数 × 整数，无浮点）。
//
// 缓存策略：**进程内 30 秒 TTL**（本文件自管）。读多写少，rate 一天也改不了几次，
// 30s 的陈旧窗口对入账无害（一次充值用一个 rate，且 star_deposits 记下当时的 rate）；
// `setFuelRate` 成功后**立即失效缓存**，改率的那个人下一次读就是新值。
import { queryOne } from "./db";

export const FUEL_RATE_KEY = "fuel_usdc_rate";
/** 兜底默认值：1 USDC = 1000 FUEL（settings 行缺失时用）。 */
export const DEFAULT_FUEL_RATE = 1000;
/** 合理上限：防止手滑写入天文数字（不是定价策略，只是输入护栏）。 */
export const MAX_FUEL_RATE = 1_000_000_000;

const CACHE_TTL_MS = 30_000;

type Cache = { rate: number; at: number };
let cache: Cache | null = null;

/** 只认 `^[1-9]\d*$`（正整数，无小数、无符号、无空白）；不合法返回 null。 */
function parseRate(raw: unknown): number | null {
  const s = String(raw ?? "").trim();
  if (!/^[1-9]\d*$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n <= MAX_FUEL_RATE ? n : null;
}

/**
 * 读当前兑换率（1 USDC = getFuelRate() FUEL）。
 * 读库失败**不阻塞**调用链：回落到内存缓存值，再回落 `DEFAULT_FUEL_RATE`，
 * 且失败结果不写缓存（下次仍会重试读库）。
 */
export async function getFuelRate(): Promise<number> {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.rate;
  try {
    const row = await queryOne<{ value: string }>(
      "select value from settings where key = $1",
      [FUEL_RATE_KEY]
    );
    const rate = (row ? parseRate(row.value) : null) ?? DEFAULT_FUEL_RATE;
    cache = { rate, at: Date.now() };
    return rate;
  } catch {
    return cache?.rate ?? DEFAULT_FUEL_RATE;
  }
}

/** 主动失效缓存（setFuelRate 内部用；测试也可直接调）。 */
export function invalidateFuelRateCache(): void {
  cache = null;
}

/**
 * 改兑换率（仅管理员在路由层鉴权；本函数只管校验 + 写库 + 回读）。
 * upsert 用 `DO UPDATE`（key 已存在则改值），返回**从库里回读**的值 —— 调用方必须拿
 * 回读值确认落库，不信任入参。非法入参抛 `RangeError`（路由映射 400）。
 */
export async function setFuelRate(rate: number): Promise<number> {
  if (!Number.isInteger(rate) || rate < 1 || rate > MAX_FUEL_RATE) {
    throw new RangeError(`rate 必须是 1..${MAX_FUEL_RATE} 的正整数`);
  }
  await queryOne(
    `insert into settings (key, value, updated_at)
     values ($1, $2, now())
     on conflict (key)
     do update set value = excluded.value, updated_at = now()
     returning value`,
    [FUEL_RATE_KEY, String(rate)]
  );
  invalidateFuelRateCache();
  const readback = await getFuelRate();
  if (readback !== rate) {
    throw new Error(`fuel_usdc_rate 回读不一致：写入 ${rate}，读回 ${readback}`);
  }
  return readback;
}

// ── 源统计接口（`stats_endpoint`）──────────────────────────────────────────────
// 与兑换率同理：**后台可改**，不必改代码/重部署。读取顺序：
//   ① `settings.stats_endpoint`（运维直接写库即可，改完 30s 内生效）
//   ② 环境变量 `PPP_STATS_ENDPOINT`（构建期注入的兜底）
// 两者都空 ⇒ 站点不显示任何 L1 统计（现状），这是合法状态，不是故障。
export const STATS_ENDPOINT_KEY = "stats_endpoint";

type EndpointCache = { value: string | null; at: number };
let endpointCache: EndpointCache | null = null;

/** 只认绝对 https 地址；其它一律当"未配置"。 */
function parseEndpoint(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^https:\/\/[^\s]+$/i.test(s)) return null;
  return s;
}

export async function getStatsEndpoint(): Promise<string | null> {
  const now = Date.now();
  if (endpointCache && now - endpointCache.at < CACHE_TTL_MS) return endpointCache.value;
  let fromDb: string | null = null;
  try {
    const row = await queryOne<{ value: string }>(
      "select value from settings where key = $1",
      [STATS_ENDPOINT_KEY]
    );
    fromDb = parseEndpoint(row?.value);
  } catch {
    /* 读库失败：不写缓存，走 env 兜底 */
  }
  const value = fromDb ?? parseEndpoint(process.env.PPP_STATS_ENDPOINT);
  endpointCache = { value, at: now };
  return value;
}

/** 供后台/脚本用：写入并回读校验（与 setFuelRate 同口径）。 */
export async function setStatsEndpoint(url: string | null): Promise<string | null> {
  const value = parseEndpoint(url);
  await queryOne(
    "insert into settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, updated_at = now() returning key",
    [STATS_ENDPOINT_KEY, value ?? ""]
  );
  endpointCache = null;
  const check = await queryOne<{ value: string }>(
    "select value from settings where key = $1",
    [STATS_ENDPOINT_KEY]
  );
  if (parseEndpoint(check?.value) !== value) throw new Error("stats_endpoint 写入校验失败");
  return value;
}
