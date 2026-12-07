/**
 * 管理面板「编辑 / 重新发布」区的共用请求与错误映射（**客户端纯函数**，不碰 `src/lib/**`）。
 *
 * - `apiJson()`：带 JSON 体的 fetch 封装，网络错误也返回结构化结果（不抛）。
 * - `sourceErrorMessage()` / `playerErrorMessage()`：把接口错误**全部映射成中文**，
 *   其中源 409 `DUPLICATE_URL` → 「该地址已存在（源 #id）」（id 由 `findDuplicateSourceId()` 反查），
 *   播放器 409 `DUPLICATE_PLAYER` → 「与已存在的播放器 #id（名字）重复」（`existingId` 来自响应体）。
 */

export type ApiJson = {
  /** HTTP 状态；0 = 网络错误（请求没发出去 / 响应不是 JSON）。 */
  status: number;
  ok: boolean;
  json: Record<string, unknown> | null;
};

/** 带 JSON 体的请求；任何失败都不抛，统一收敛成 `ApiJson`。 */
export async function apiJson(
  path: string,
  method: string,
  body?: unknown
): Promise<ApiJson> {
  try {
    const res = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, ok: res.ok, json };
  } catch {
    return { status: 0, ok: false, json: null };
  }
}

/** 响应里的机器可读 `error`（码或中文文案）。 */
function errCode(r: ApiJson): string {
  const v = r.json?.error;
  return typeof v === "string" ? v : "";
}

/** 响应里的 `message`（`jsonFail` 的中文文案）。 */
function errMessage(r: ApiJson): string {
  const v = r.json?.message;
  return typeof v === "string" ? v : "";
}

const COMMON_STATUS_TEXT: Record<number, string> = {
  0: "网络错误，请重试",
  400: "参数不合法",
  401: "未登录（请先用管理员钱包登录）",
  403: "无权访问（当前地址不是管理员）",
  404: "记录不存在",
  429: "操作过于频繁，请稍后再试",
  500: "服务器错误，请稍后再试",
};

/** 源 / 播放器接口都可能出现的码 → 兜底中文（有 message 时优先用 message）。 */
const CODE_TEXT: Record<string, string> = {
  SOURCE_NOT_FOUND: "源不存在",
  INVALID_NAME: "名称不合法（必填且不超过上限）",
  INVALID_URL: "媒体源原始地址不合法",
  INVALID_DESCRIPTION: "描述不合法",
  INVALID_RISK_LEVEL: "风险等级必须是 safe 或 gray",
  DUPLICATE_URL: "该媒体源原始地址已存在（同一地址只能登记一条源）",
  PLAYER_NOT_FOUND: "播放器不存在",
  DUPLICATE_PLAYER: "该仓库的播放器已存在",
  INVALID_REPO: "仓库地址必须是 https://github.com/<owner>/<repo> 形式",
  REPO_NOT_FOUND: "GitHub 上查不到该仓库（不存在或未公开）",
  REPO_NOT_PUBLIC: "仓库必须是公开仓库",
  NO_RELEASES: "仓库还没有任何 Release（至少需要一条）",
  GITHUB_UNAVAILABLE: "GitHub 暂时不可用，请稍后再试",
  INVALID_PLATFORMS: "平台取值无效",
  INVALID_STATUS: "状态只能是 active / hidden",
  INVALID_VERSION: "版本不合法（不超过 40 字）",
};

/** 形如 `DUPLICATE_URL` 的机器码（否则 `error` 字段本身就是中文文案）。 */
const CODE_RE = /^[A-Z][A-Z0-9_]*$/;

function baseMessage(r: ApiJson, fallback: string): string {
  if (r.status === 0) return COMMON_STATUS_TEXT[0];
  const message = errMessage(r);
  if (message) return message;
  const code = errCode(r);
  if (code) {
    // 中文文案直接用；机器码查表，查不到退回状态文案。
    if (!CODE_RE.test(code)) return code;
    if (CODE_TEXT[code]) return CODE_TEXT[code];
  }
  return COMMON_STATUS_TEXT[r.status] ?? `${fallback}（HTTP ${r.status}）`;
}

/** 源 409 重复地址（接口回的是中文 message，码不一定透出，两种都认）。 */
export function isDuplicateUrl(r: ApiJson): boolean {
  if (r.status !== 409) return false;
  const e = errCode(r);
  return e === "DUPLICATE_URL" || e.includes("已存在");
}

/** 源接口错误 → 中文（409 重复地址由调用方传 `duplicateId` 补上 #id）。 */
export function sourceErrorMessage(r: ApiJson, duplicateId?: number | null): string {
  if (isDuplicateUrl(r)) {
    return duplicateId
      ? `该地址已存在（源 #${duplicateId}）`
      : "该地址已存在（同一地址只能登记一条源）";
  }
  return baseMessage(r, "保存失败");
}

/** 播放器接口错误 → 中文（重复仓库带上已存在的 #id）。 */
export function playerErrorMessage(r: ApiJson): string {
  if (errCode(r) === "DUPLICATE_PLAYER") {
    const id = r.json?.existingId;
    const name = r.json?.existingName;
    if (typeof id === "number") {
      return `与已存在的播放器 #${id}${
        typeof name === "string" && name ? `（${name}）` : ""
      } 重复`;
    }
  }
  return baseMessage(r, "保存失败");
}

/** URL 归一化（仅用于「同一条地址」的粗匹配反查重复 id）。 */
function normUrl(u: string): string {
  return u.trim().toLowerCase().replace(/#.*$/, "").replace(/\/+$/, "");
}

/**
 * 源 409 `DUPLICATE_URL` 时反查既有行的 id（接口没回 `existingId`，只能查列表）。
 * 三个状态各查一次；找不到返回 null（调用方退化成不带 id 的文案）。
 */
export async function findDuplicateSourceId(url: string): Promise<number | null> {
  const target = normUrl(url);
  if (!target) return null;
  for (const status of ["active", "pending", "rejected"]) {
    const r = await apiJson(`/api/admin/sources?status=${status}`, "GET");
    const list = r.json?.sources;
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const row = raw as { id?: unknown; url?: unknown };
      if (
        typeof row.id === "number" &&
        typeof row.url === "string" &&
        row.url &&
        normUrl(row.url) === target
      ) {
        return row.id;
      }
    }
  }
  return null;
}

/** `created_at` → 本地可读时间（失败原样回显）。 */
export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

/** 导入链展示用截断（完整值放 `title` 与复制按钮里）。 */
export function truncate(text: string, max = 72): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
