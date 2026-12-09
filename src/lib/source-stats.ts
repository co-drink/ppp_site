/**
 * 源统计（CR-源统计stats能力与日更口径 §3）：**惰性计算 + 每源 24h 限流 + 失败保留旧值**。
 *
 * 硬口径（逐条对应 CR §3.1 / §3.3 / §3.4）：
 *  - **不做 cron**：页面渲染时按需读 `source_stats`；`captured_at` 在 24h 内直接返回，绝不再打上游。
 *  - **每源 24h 最多算一次**：抢锁 = `update ... where last_attempt_at is null or last_attempt_at <
 *    now() - interval '1 hour'`（抢不到说明另一个请求正在算 / 刚算过 → 返回旧值，不排队）。
 *    连续 2 次失败且 24h 内 → 当天不再打上游（CR §3.1「不得当天重试超过 2 次」）。
 *  - **L0（静态 JSON 清单）**：服务端抓源文档（https-only / 8s 超时 / ≤2MB），
 *    `items = doc.items.length`、`episodes` 按每条 `episodes` / `episodeCount` 累加（缺则 1）、
 *    `asOf` = `doc.generatedAt` → `doc.updatedAt` → **都没有就不统计**（禁止填当前时间）。
 *  - **L1（pornhub / bilibili / 91porna 等插件源）**：数字**不由本站取**，只 POST 给
 *    `PPP_STATS_ENDPOINT`（ppp 侧服务）拿 `PppStats`；**未配置 → 返回 null（该源不显示统计行）**。
 *    缺 `asOf` / 缺 `confidence` / 类型不对 → 一律当失败，**不得编数字**。
 *  - 失败：已有旧行 → 只置 `failed = true`（保留旧值，展示端标「本次为旧数据」）；
 *    **从无成功值 → 不写行**（页面就不显示统计行）。
 *  - `null` 与 `0` 严格区分：null = 拿不到，0 = 确实没有。
 *
 * server-only：依赖 `pg` 与 `node:https`（经 source-hash），**只能**被服务端组件 / 路由引用。
 */
import { query, queryOne } from "@/lib/db";
import { computeSourceSha256 } from "@/lib/source-hash";
import { getStatsEndpoint } from "@/lib/settings";

export type Confidence = "exact" | "estimate";

/** 展示层拿到的统计（纯数据，可直接从 RSC 传给 client 组件）。 */
export type SourceStats = {
  sourceId: number;
  /** 上游数据观测时刻（ISO8601，带时区）。 */
  asOf: string;
  items: number | null;
  episodes: number | null;
  dailyNew: number | null;
  dailyNewEpisodes: number | null;
  confidenceItems: Confidence;
  confidenceDaily: Confidence;
  /** 算法一句话（弹层「统计口径」处展示）。 */
  algoNote: string;
  /** 上次**成功**抓取时刻（ISO8601）。 */
  capturedAt: string;
  /** 上次重算失败（展示端加「本次为旧数据」）。 */
  failed: boolean;
  /** failed 或数据超过 24h 未刷新。 */
  stale: boolean;
};

/** 24h：`captured_at` 在此窗口内直接返回。 */
const DAY_MS = 24 * 60 * 60 * 1000;
/** 抢锁窗口：1h 内同一源只允许一次上游尝试。 */
const LOCK_SQL_INTERVAL = "1 hour";
/** L1 接入点（HTTP 兜底，可选）：配了就用 POST；没配就走侧车文件。 */
const ENDPOINT_ENV = "PPP_STATS_ENDPOINT";
/**
 * L1 侧车：`ppp_src` 每天由 GitHub Action 生成并提交的静态统计文件。
 *
 * 为什么是文件而不是服务：stats 若写进被 `sha256` 覆盖的清单，每天一变就让所有导入地址失效
 * （播放器报 `SHA256_MISMATCH` 且不回退），所以必须旁路；日更频次用定时任务即可，
 * 不需要常驻服务、鉴权与限流。见 `ppp_src/docs/CR-stats-侧车交付.md`。
 */
const SIDECAR_ENV = "PPP_STATS_SIDECAR";
const SIDECAR_DEFAULT =
  "https://raw.githubusercontent.com/co-drink/ppp_src/main/stats/index.json";
/** 侧车进程内缓存：10 分钟内不重复取同一个文件（上游本身是日更）。 */
const SIDECAR_TTL_MS = 10 * 60 * 1000;
/** L0 源文档响应体上限（CR §3.1：≤2MB；抓取器本身 https-only + 8s 超时）。 */
const MAX_DOC_BYTES = 2 * 1024 * 1024;
/** L1 接口响应体上限（防御上游返回超大 JSON 撑爆内存）。 */
const MAX_STATS_BYTES = 64 * 1024;
/** 侧车整体上限（几十个源也就几十 KB）。 */
const MAX_SIDECAR_BYTES = 1024 * 1024;
/** L1 接口超时（与源文档抓取同档）。 */
const STATS_TIMEOUT_MS = 8000;

/** 库里的一行（pg 已把 timestamptz 解成 Date、int4 解成 number）。 */
type StatsRow = {
  source_id: number;
  as_of: Date;
  items: number | null;
  episodes: number | null;
  daily_new: number | null;
  daily_new_episodes: number | null;
  confidence_items: Confidence;
  confidence_daily: Confidence;
  algo_note: string | null;
  captured_at: Date;
  attempts: number;
  last_attempt_at: Date | null;
  failed: boolean;
};

type SourceRow = { id: number; url: string; protocol: string | null; sha256: string | null };

/** 一次成功观测（未落库）。 */
type Observation = {
  asOf: string;
  items: number | null;
  episodes: number | null;
  dailyNew: number | null;
  dailyNewEpisodes: number | null;
  confidenceItems: Confidence;
  confidenceDaily: Confidence;
  algoNote: string;
};

type ObservationResult = { ok: true; value: Observation } | { ok: false; reason: string };

/* ─────────────────────────── 小工具 ─────────────────────────── */

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function nonEmptyString(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length ? t : null;
}

/** 合法 ISO 时间串 → 原值；否则 null（不猜、不补当前时间）。 */
function isoTime(v: unknown): string | null {
  const s = nonEmptyString(v);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? s : null;
}

/** 计数：null / undefined → null；有限非负数 → 取整；其它（字符串 / NaN / 负数）→ undefined（= 类型不对）。 */
function countOrNull(v: unknown): number | null | undefined {
  if (v === null || v === undefined) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return undefined;
  return Math.round(v);
}

function confidenceOf(v: unknown): Confidence | null {
  return v === "exact" || v === "estimate" ? v : null;
}

/**
 * 进程内同源并发去重：同一时刻多个渲染请求只打一次上游。
 * （只做去重，不做限流 —— 限流以库里的 `captured_at` / `last_attempt_at` 为准。）
 */
const inflight = new Map<number, Promise<SourceStats | null>>();

/**
 * 进程内兜底限流：**仅在库里还没有成功行时**生效（此时没有 `attempts` 可记，
 * 否则每次渲染都会重打上游）。一旦某次成功、写进了行，就以库里的 24h 口径为准。
 */
const localAttemptAt = new Map<number, number>();
const LOCAL_RETRY_MS = 60 * 60 * 1000;

/* ─────────────────────────── 读 / 写库 ─────────────────────────── */

const STATS_COLUMNS =
  "source_id, as_of, items, episodes, daily_new, daily_new_episodes, confidence_items, " +
  "confidence_daily, algo_note, captured_at, attempts, last_attempt_at, failed";

async function readRow(sourceId: number): Promise<StatsRow | null> {
  return queryOne<StatsRow>(
    `select ${STATS_COLUMNS} from source_stats where source_id = $1`,
    [sourceId]
  );
}

function toStats(row: StatsRow, now: number): SourceStats {
  const capturedMs = row.captured_at.getTime();
  return {
    sourceId: row.source_id,
    asOf: row.as_of.toISOString(),
    items: row.items,
    episodes: row.episodes,
    dailyNew: row.daily_new,
    dailyNewEpisodes: row.daily_new_episodes,
    confidenceItems: row.confidence_items,
    confidenceDaily: row.confidence_daily,
    algoNote: row.algo_note ?? "",
    capturedAt: row.captured_at.toISOString(),
    failed: row.failed,
    stale: row.failed || !(Number.isFinite(capturedMs) && now - capturedMs <= DAY_MS),
  };
}

/**
 * 抢锁（CR / 任务指定 SQL，原样保留）：`last_attempt_at` 1h 内的源拿不到锁。
 * 返回 true = 本次由我算；false = 别人刚算过 / 正在算 → 调用方返回旧值。
 */
async function claimAttempt(sourceId: number): Promise<boolean> {
  const rows = await query<{ attempts: number }>(
    "update source_stats set last_attempt_at = now(), attempts = attempts + 1 " +
      `where source_id = $1 and (last_attempt_at is null or last_attempt_at < now() - interval '${LOCK_SQL_INTERVAL}') ` +
      "returning attempts",
    [sourceId]
  );
  return rows.length > 0;
}

/** 成功：整行 upsert（attempts 归零 = 重新开始数失败次数；last_attempt_at 保留抢锁时写的值）。 */
async function writeSuccess(sourceId: number, obs: Observation): Promise<StatsRow> {
  const rows = await query<StatsRow>(
    "insert into source_stats (source_id, as_of, items, episodes, daily_new, daily_new_episodes, " +
      "confidence_items, confidence_daily, algo_note, captured_at, attempts, failed) " +
      "values ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), 0, false) " +
      "on conflict (source_id) do update set " +
      "as_of = excluded.as_of, items = excluded.items, episodes = excluded.episodes, " +
      "daily_new = excluded.daily_new, daily_new_episodes = excluded.daily_new_episodes, " +
      "confidence_items = excluded.confidence_items, confidence_daily = excluded.confidence_daily, " +
      "algo_note = excluded.algo_note, captured_at = now(), attempts = 0, failed = false " +
      `returning ${STATS_COLUMNS}`,
    [
      sourceId,
      obs.asOf,
      obs.items,
      obs.episodes,
      obs.dailyNew,
      obs.dailyNewEpisodes,
      obs.confidenceItems,
      obs.confidenceDaily,
      obs.algoNote,
    ]
  );
  return rows[0];
}

/* ─────────────────────────── L0：直接数静态清单 ─────────────────────────── */

/** 单条条目的集数：`episodes`（数组取长度 / 数字取原值）→ `episodeCount` → 缺省 1。 */
function episodesOf(item: unknown): number {
  if (!isObj(item)) return 1;
  const eps = item.episodes;
  if (Array.isArray(eps)) return eps.length;
  if (typeof eps === "number" && Number.isFinite(eps) && eps >= 0) return Math.round(eps);
  const n = item.episodeCount;
  if (typeof n === "number" && Number.isFinite(n) && n >= 0) return Math.round(n);
  return 1;
}

/**
 * L0：抓源文档数条目。
 * 硬约束：`asOf` 只能来自文档（`generatedAt` → `updatedAt`），**两个都没有就不统计**；
 * `items` 不是数组同样不统计（数不出来，不编）。
 */
async function observeL0(url: string): Promise<ObservationResult> {
  const fetched = await computeSourceSha256(url, { maxBytes: MAX_DOC_BYTES });
  if (!fetched.body) {
    return { ok: false, reason: fetched.reason ?? "抓取源文档失败" };
  }

  let doc: unknown;
  try {
    doc = JSON.parse(fetched.body) as unknown;
  } catch {
    return { ok: false, reason: "源文档不是合法 JSON" };
  }
  if (!isObj(doc)) return { ok: false, reason: "源文档不是 JSON 对象" };

  const items = doc.items;
  if (!Array.isArray(items)) return { ok: false, reason: "源文档缺 items 数组" };

  const asOf = isoTime(doc.generatedAt) ?? isoTime(doc.updatedAt);
  if (!asOf) return { ok: false, reason: "源文档缺 generatedAt / updatedAt（不填当前时间）" };

  let episodes = 0;
  for (const item of items) episodes += episodesOf(item);

  return {
    ok: true,
    value: {
      asOf,
      items: items.length,
      episodes,
      // 静态线路表：条目就在文档里，今日不会新增（CR §1 实测口径）。
      dailyNew: 0,
      dailyNewEpisodes: 0,
      confidenceItems: "exact",
      confidenceDaily: "exact",
      algoNote: "源文档 items 清单逐条计数（集数按每条 episodes / episodeCount 累加，缺省记 1）",
    },
  };
}

/* ─────────────────────────── L1：只认 ppp 侧接入点 ─────────────────────────── */

/** 读 `PPP_STATS_ENDPOINT`（运行时读，不进构建期常量）；空值 = 未配置。 */
/** 端点来源：`settings.stats_endpoint`（可后台改）→ 环境变量兜底；都没有 = 未配置。 */
async function statsEndpoint(): Promise<string | null> {
  return await getStatsEndpoint();
}

/* ─────────────────── L1：ppp_src 每日侧车（默认路径） ─────────────────── */

type SidecarEntry = {
  url: string;
  asOf?: unknown;
  items?: unknown;
  episodes?: unknown;
  dailyNew?: unknown;
  dailyNewEpisodes?: unknown;
  confidence?: unknown;
  note?: unknown;
  stale?: unknown;
  key?: unknown;
};

let sidecarCache: { at: number; byUrl: Map<string, SidecarEntry> } | null = null;

/** 取（并缓存 10 分钟）侧车；任何异常 → 空表（= 所有源都当「不知道」）。 */
async function readSidecar(): Promise<Map<string, SidecarEntry>> {
  const now = Date.now();
  if (sidecarCache && now - sidecarCache.at < SIDECAR_TTL_MS) return sidecarCache.byUrl;

  const url = nonEmptyString(process.env[SIDECAR_ENV]) ?? SIDECAR_DEFAULT;
  try {
    const res = await fetch(url, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(STATS_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[source-stats] 侧车 HTTP ${res.status}（${url}）`);
      sidecarCache = { at: now, byUrl: new Map() };
      return sidecarCache.byUrl;
    }
    const text = await res.text();
    if (text.length > MAX_SIDECAR_BYTES) {
      console.warn("[source-stats] 侧车响应过大，忽略");
      sidecarCache = { at: now, byUrl: new Map() };
      return sidecarCache.byUrl;
    }
    const json = JSON.parse(text) as unknown;
    const list = isObj(json) && Array.isArray((json as { sources?: unknown }).sources)
      ? ((json as { sources: unknown[] }).sources as unknown[])
      : [];
    const byUrl = new Map<string, SidecarEntry>();
    for (const item of list) {
      if (!isObj(item)) continue;
      const entry = item as SidecarEntry;
      const key = nonEmptyString(entry.url);
      if (key) byUrl.set(key, entry);
    }
    sidecarCache = { at: now, byUrl };
    return byUrl;
  } catch (err) {
    console.warn(
      `[source-stats] 侧车不可达：${err instanceof Error ? err.message : String(err)}`
    );
    sidecarCache = { at: now, byUrl: new Map() };
    return sidecarCache.byUrl;
  }
}

/** L1：从侧车按**源地址逐字匹配**取一条，形状校验与 HTTP 路径完全一致。 */
async function observeSidecar(url: string): Promise<ObservationResult> {
  const byUrl = await readSidecar();
  const entry = byUrl.get(url);
  if (!entry) return { ok: false, reason: "侧车里没有这个源（或侧车不可达）" };

  const asOf = isoTime(entry.asOf);
  if (!asOf) return { ok: false, reason: "侧车条目缺 asOf（禁止用当前时间顶替）" };

  const confidence = entry.confidence;
  if (!isObj(confidence)) return { ok: false, reason: "侧车条目缺 confidence" };

  const items = countOrNull(entry.items);
  const episodes = countOrNull(entry.episodes);
  const dailyNew = countOrNull(entry.dailyNew);
  const dailyNewEpisodes = countOrNull(entry.dailyNewEpisodes);
  if (
    items === undefined ||
    episodes === undefined ||
    dailyNew === undefined ||
    dailyNewEpisodes === undefined
  ) {
    return { ok: false, reason: "侧车数值类型非法（只允许非负数或 null）" };
  }

  // 口径：confidence 只需覆盖**非 null** 的字段（CR §2.1），null 字段允许没有 key。
  const confidenceItems = items === null ? "exact" : confidenceOf(confidence.items);
  const confidenceDaily = dailyNew === null ? "exact" : confidenceOf(confidence.dailyNew);
  if (!confidenceItems || !confidenceDaily) {
    return { ok: false, reason: "侧车 confidence 取值非法（只允许 exact / estimate）" };
  }
  // items 与 dailyNew 全无 ⇒ 没什么可展示的
  if (items === null && dailyNew === null) {
    return { ok: false, reason: "侧车该源暂时没有可用数字" };
  }

  return {
    ok: true,
    value: {
      asOf,
      items,
      episodes,
      dailyNew,
      dailyNewEpisodes,
      confidenceItems,
      confidenceDaily,
      algoNote: nonEmptyString(entry.note) ?? "PPP 插件自报（ppp_src 每日侧车）",
    },
  };
}

/**
 * L1：POST `{ url, sha256 }` 给 ppp 侧服务，期望 CR §2.1 的 `PppStats`：
 * `{ asOf, items, episodes, dailyNew, dailyNewEpisodes?, confidence:{items,dailyNew}, scope?, note? }`。
 * **缺 asOf / 缺 confidence / 类型不对 → 当失败**（不得编数字）。
 */
async function observeL1(
  url: string,
  sha256: string | null,
  endpoint: string
): Promise<ObservationResult> {
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ url, sha256 }),
      cache: "no-store",
      signal: AbortSignal.timeout(STATS_TIMEOUT_MS),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    return {
      ok: false,
      reason: name === "TimeoutError" ? `统计接口超时(${STATS_TIMEOUT_MS / 1000}s)` : "统计接口不可达",
    };
  }
  if (!res.ok) return { ok: false, reason: `统计接口 HTTP ${res.status}` };

  let text: string;
  try {
    text = await res.text();
  } catch {
    return { ok: false, reason: "统计接口响应读取失败" };
  }
  if (text.length > MAX_STATS_BYTES) return { ok: false, reason: "统计接口响应过大" };

  let json: unknown;
  try {
    json = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, reason: "统计接口响应不是合法 JSON" };
  }
  if (!isObj(json)) return { ok: false, reason: "统计接口响应不是 JSON 对象" };

  const asOf = isoTime(json.asOf);
  if (!asOf) return { ok: false, reason: "统计接口缺 asOf（禁止用当前时间顶替）" };

  const confidence = json.confidence;
  if (!isObj(confidence)) return { ok: false, reason: "统计接口缺 confidence" };

  const items = countOrNull(json.items);
  const episodes = countOrNull(json.episodes);
  const dailyNew = countOrNull(json.dailyNew);
  const dailyNewEpisodes = countOrNull(json.dailyNewEpisodes);
  if (
    items === undefined ||
    episodes === undefined ||
    dailyNew === undefined ||
    dailyNewEpisodes === undefined
  ) {
    return { ok: false, reason: "统计接口数值类型非法（只允许非负数或 null）" };
  }

  // confidence 只需覆盖非 null 字段（null 字段允许没有 key）
  const confidenceItems = items === null ? "exact" : confidenceOf(confidence.items);
  const confidenceDaily = dailyNew === null ? "exact" : confidenceOf(confidence.dailyNew);
  if (!confidenceItems || !confidenceDaily) {
    return { ok: false, reason: "统计接口 confidence 取值非法（只允许 exact / estimate）" };
  }

  return {
    ok: true,
    value: {
      asOf,
      items,
      episodes,
      dailyNew,
      dailyNewEpisodes,
      confidenceItems,
      confidenceDaily,
      algoNote: nonEmptyString(json.note) ?? "PPP 插件自报（ppp 服务统计接口）",
    },
  };
}

/* ─────────────────────────── 入口 ─────────────────────────── */

async function compute(sourceId: number): Promise<SourceStats | null> {
  const src = await queryOne<SourceRow>(
    "select id, url, protocol, sha256 from sources where id = $1",
    [sourceId]
  );
  if (!src) return null;

  const isL0 = src.protocol === "l0";
  // 有 HTTP 接入点就优先用它；否则走 ppp_src 的每日侧车（默认路径，无需配置）。
  const endpoint = isL0 ? null : await statsEndpoint();

  const now = Date.now();
  const existing = await readRow(sourceId);

  // 24h 内算过了：直接返回（绝不因展示而重算）。
  if (existing && now - existing.captured_at.getTime() <= DAY_MS) {
    return toStats(existing, now);
  }

  // 当天连续 2 次失败且最近一次在 24h 内：不再打上游（CR §3.1 上限）。
  if (
    existing &&
    existing.attempts >= 2 &&
    existing.last_attempt_at &&
    now - existing.last_attempt_at.getTime() <= DAY_MS
  ) {
    return toStats(existing, now);
  }

  // 抢锁：库里已有行 → update 抢（1h 窗口）；从没有成功值 → 进程内兜底 1h。
  if (existing) {
    const claimed = await claimAttempt(sourceId);
    if (!claimed) return toStats(existing, now);
  } else {
    const last = localAttemptAt.get(sourceId);
    if (last !== undefined && now - last < LOCAL_RETRY_MS) return null;
    localAttemptAt.set(sourceId, now);
  }

  const observed = isL0
    ? await observeL0(src.url)
    : endpoint
      ? await observeL1(src.url, src.sha256, endpoint)
      : await observeSidecar(src.url);

  if (!observed.ok) {
    if (!existing) {
      // 从无成功值：**不写行**（展示端就不显示统计行），进程内 1h 兜底已生效。
      console.warn(`[source-stats] 源 ${sourceId} 首次统计失败：${observed.reason}`);
      return null;
    }
    const rows = await query<StatsRow>(
      `update source_stats set failed = true where source_id = $1 returning ${STATS_COLUMNS}`,
      [sourceId]
    );
    console.warn(`[source-stats] 源 ${sourceId} 重算失败（保留旧值）：${observed.reason}`);
    return rows[0] ? toStats(rows[0], now) : toStats({ ...existing, failed: true }, now);
  }

  const row = await writeSuccess(sourceId, observed.value);
  localAttemptAt.delete(sourceId);
  return toStats(row, now);
}

/**
 * 取某源的统计（**惰性**）：24h 内直接读库，否则重算一次；任何异常都不外抛
 * （统计失败绝不影响页面主链路，CR §4.4）。
 *
 * 返回 `null` = 该源**没有**可显示的统计（L1 未配置接入点 / 从未成功 / 源不存在）。
 */
export async function getSourceStats(sourceId: number): Promise<SourceStats | null> {
  if (!Number.isInteger(sourceId) || sourceId <= 0) return null;

  const running = inflight.get(sourceId);
  if (running) return running;

  const task = (async () => {
    try {
      return await compute(sourceId);
    } catch (err) {
      console.error(
        `[source-stats] 源 ${sourceId} 统计异常（忽略，页面照常渲染）：`,
        err instanceof Error ? err.message : err
      );
      return null;
    }
  })();

  inflight.set(sourceId, task);
  try {
    return await task;
  } finally {
    inflight.delete(sourceId);
  }
}
