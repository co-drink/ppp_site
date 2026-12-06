/**
 * 源文档 → `{ protocol, content_type, description, name, mature }` **服务端自动识别**。
 *
 * 硬口径：
 *  - 输入 = `computeSourceSha256()` **同一次抓取**拿到的响应体（`body`）。
 *    本文件**零网络请求**、绝不二次抓取；
 *  - body 为空 / 不是合法 JSON / 不是对象 → 各项全 `null`（**不阻塞提交**，
 *    页面显示「自动识别失败」）；
 *  - `description` 取不到就 `null`，**绝不写「暂无描述 / 无」这类占位串**。
 *
 * 字段路径（Kevin 2026-12-06 按三份现网真实文档核实后写死，勿再猜）：
 *  - `protocol`：`plugins[]`（元素含 `url` / `protocol`）→ 读 `plugins[0].protocol`：
 *    `"ppp"` → `ppp`（PPP 原生插件）；`"hpp"` / **缺失**（规范缺省 hpp）→ `hpp`；
 *    否则 `items[]` / `channels[]` / `lives[]` / `peer` → `l0`；都不满足 → `null`。
 *  - `content_type`：`plugins[0].contentType` → `peer.contentType` → 按 `items[].type`
 *    推断（live-ish → live，含 `episodes` / `playlists` 点播形 → vod）→ 结构兜底
 *    （`urls` / `streams` / `epg` 直播型 → live，`episodes` / `playlists` → vod）→
 *    `hpp` 兜底 `mixed`、`l0` 兜底 `null`。
 *  - `mature`（评级判定依据，见 `auto-rate.ts`）：`ppp` 读 `meta.mature`，`l0` 读
 *    `peer.mature`，`hpp` 不看（恒 NC-17）→ 非布尔 / 缺失记 `null`（= 未声明）。
 *  - `description`：`peer.description` → 顶层 `description` → `desc` → `summary`
 *    （顶层与 `meta.*` 下都找）→ `plugins[0].description` → `null`。
 *  - `name`：只在用户没填名称时兜底：`peer.name` → 顶层 `name` → `plugins[0].name`。
 *
 * 三份实测文档（2026-12-06，jsDelivr 现网）：fanmingming `dist/tv.json`（`peer.contentType=live`、
 * `peer.description`、**无 `peer.mature`**）、bilibili `manifest.json`（顶层 `description`、
 * `plugins[0].contentType=vod`）、hghub `manifest.json`（顶层 `description`、`plugins[0]`
 * 无 `contentType` → `mixed`、**无 `protocol` 字段 → 缺省 hpp**）。
 */

export type SourceProtocol = "l0" | "ppp" | "hpp";

export type DetectedSource = {
  protocol: SourceProtocol | null;
  content_type: "live" | "vod" | "mixed" | null;
  description: string | null;
  name: string | null;
  /** 文档自述的成人标记：`ppp` 取 `meta.mature`、`l0` 取 `peer.mature`；未声明 / 不适用 → null。 */
  mature: boolean | null;
};

export const EMPTY_DETECTION: DetectedSource = {
  protocol: null,
  content_type: null,
  description: null,
  name: null,
  mature: null,
};

/** `description` 的长度上限（沿用旧表单的 5000 字上限）。 */
const MAX_DESCRIPTION = 5000;
/** 名称上限（与校验口径一致）。 */
const MAX_NAME = 80;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** 非空字符串 → trim 后的值；否则 null（空串 / 非字符串一律当「没有」）。 */
function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length ? t : null;
}

/* ─────────────────────────── protocol ─────────────────────────── */

function detectProtocol(doc: Record<string, unknown>): SourceProtocol | null {
  const plugins = doc.plugins;
  if (Array.isArray(plugins)) {
    const first = plugins.find((p) => isObj(p) && ("url" in p || "protocol" in p));
    if (isObj(first)) {
      // `plugins[0].protocol === "ppp"` → PPP 原生插件；`hpp` / 缺失（规范缺省 hpp）/ 其它 → hpp。
      return str(first.protocol)?.toLowerCase() === "ppp" ? "ppp" : "hpp";
    }
  }
  if (
    Array.isArray(doc.items) ||
    Array.isArray(doc.channels) ||
    Array.isArray(doc.lives) ||
    isObj(doc.peer)
  ) {
    return "l0";
  }
  return null;
}

/**
 * 文档自述的成人标记（评级判定用）：
 *  - `ppp`（PPP 原生插件）→ `meta.mature`；
 *  - `l0`（静态 JSON）→ `peer.mature`；
 *  - `hpp` 不看（HPP 恒 NC-17，即使 `meta.mature === false` 也不放宽）。
 * 非布尔 / 缺失 → `null`（= 未声明）。
 */
function detectMature(doc: Record<string, unknown>, protocol: SourceProtocol | null): boolean | null {
  const holder =
    protocol === "ppp"
      ? (isObj(doc.meta) ? doc.meta : null)
      : protocol === "l0"
        ? (isObj(doc.peer) ? doc.peer : null)
        : null;
  if (!holder) return null;
  return typeof holder.mature === "boolean" ? holder.mature : null;
}

/* ─────────────────────────── content_type ─────────────────────────── */

/** `items[].type` 直播型取值（live-ish）。 */
const LIVE_TYPE_RE = /^(live|lives|channel|channels|tv|iptv|radio|stream|streams)$/i;
/** `items[].type` 点播型取值（vod-ish）。 */
const VOD_TYPE_RE = /^(vod|video|videos|film|movies?|series|episodes?|shorts?|album|variety|anime|comic)$/i;
/** 直播型结构字段（`urls` / 直播型字段 → live）。 */
const LIVE_STRUCT_KEYS = ["urls", "streams", "epg", "lives"];
/** 点播型结构字段（分集 / 播放列表 → vod）。 */
const VOD_STRUCT_KEYS = ["episodes", "playlists", "seasons", "parts"];

/** 容器数组里的条目（items / channels / lives）。 */
function entriesOf(doc: Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const key of ["items", "channels", "lives"]) {
    const arr = doc[key];
    if (Array.isArray(arr)) {
      for (const it of arr) if (isObj(it)) out.push(it);
    }
  }
  return out;
}

/** ① `items[].type` 推断；② 结构字段兜底；都判不出 → null。 */
function inferContentType(doc: Record<string, unknown>): "live" | "vod" | "mixed" | null {
  const entries = entriesOf(doc);

  // ① 显式 type（Kevin 口径：live-ish → live，含分集/播放列表的点播形 → vod）
  let live = false;
  let vod = false;
  for (const it of entries) {
    const t = str(it.type);
    if (t) {
      if (LIVE_TYPE_RE.test(t)) live = true;
      else if (VOD_TYPE_RE.test(t)) vod = true;
    }
    if (VOD_STRUCT_KEYS.some((k) => Array.isArray(it[k]))) vod = true;
  }
  if (live || vod) return live && vod ? "mixed" : live ? "live" : "vod";

  // ② 结构字段：直播型字段（urls/streams/epg/lives）vs 分集/点播形
  const hasLiveKey = LIVE_STRUCT_KEYS.some((k) => k in doc);
  const hasVodKey = VOD_STRUCT_KEYS.some((k) => k in doc);
  if (hasLiveKey || hasVodKey) {
    return hasLiveKey && hasVodKey ? "mixed" : hasLiveKey ? "live" : "vod";
  }
  return null;
}

function detectContentType(
  doc: Record<string, unknown>,
  plugins: unknown[],
  protocol: SourceProtocol | null
): "live" | "vod" | "mixed" | null {
  const first = isObj(plugins[0]) ? plugins[0] : null;
  const fromPlugin = first ? str(first.contentType)?.toLowerCase() : null;
  if (fromPlugin === "live" || fromPlugin === "vod") return fromPlugin;

  const peer = isObj(doc.peer) ? doc.peer : null;
  const fromPeer = peer ? str(peer.contentType)?.toLowerCase() : null;
  if (fromPeer === "live" || fromPeer === "vod") return fromPeer;

  const inferred = inferContentType(doc);
  if (inferred) return inferred;

  // 兜底：HPP 形态但文档没声明类型 → mixed（判定不了内容类型，但协议已确定）；
  // L0 形态且判不出 → null（两列里只有 content_type 拿不准）。
  return protocol === "hpp" ? "mixed" : null;
}

/* ─────────────────────────── description / name ─────────────────────────── */

function pickString(candidates: unknown[], limit: number): string | null {
  for (const c of candidates) {
    const s = str(c);
    if (s) return s.slice(0, limit);
  }
  return null;
}

/** `peer.description` → 顶层 `description` → `desc` → `summary`（顶层 + `meta.*`）→ `plugins[0].description`。 */
function detectDescription(doc: Record<string, unknown>, plugins: unknown[]): string | null {
  const meta = isObj(doc.meta) ? doc.meta : null;
  const first = isObj(plugins[0]) ? plugins[0] : null;
  return pickString(
    [
      isObj(doc.peer) ? doc.peer.description : null,
      doc.description,
      meta?.description ?? null,
      doc.desc,
      meta?.desc ?? null,
      doc.summary,
      meta?.summary ?? null,
      first?.description ?? null,
    ],
    MAX_DESCRIPTION
  );
}

/** `peer.name` → 顶层 `name` → `plugins[0].name`（只在用户没填名称时用）。 */
function detectName(doc: Record<string, unknown>, plugins: unknown[]): string | null {
  const first = isObj(plugins[0]) ? plugins[0] : null;
  return pickString(
    [isObj(doc.peer) ? doc.peer.name : null, doc.name, first?.name ?? null],
    MAX_NAME
  );
}

/* ─────────────────────────── 入口 ─────────────────────────── */

/**
 * 解析**已经抓到的**源文档正文 → 自动识别结果。
 * 任何解析失败都返回全 `null`（不抛错、不发请求）。
 */
export function detectSource(body: string | null | undefined): DetectedSource {
  if (typeof body !== "string" || !body.trim()) return { ...EMPTY_DETECTION };
  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch {
    return { ...EMPTY_DETECTION };
  }
  if (!isObj(doc)) return { ...EMPTY_DETECTION };

  const plugins = Array.isArray(doc.plugins) ? doc.plugins : [];
  const protocol = detectProtocol(doc);
  return {
    protocol,
    content_type: detectContentType(doc, plugins, protocol),
    description: detectDescription(doc, plugins),
    name: detectName(doc, plugins),
    mature: detectMature(doc, protocol),
  };
}
