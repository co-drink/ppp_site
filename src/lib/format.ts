export function fmtTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** 地址短展示：`0x1234…abcd`；空值返回 null。 */
export function shortAddress(address: string | null | undefined): string | null {
  if (!address) return null;
  const a = address.trim();
  if (!a) return null;
  if (a.length <= 12) return a;
  return `${a.slice(0, 6)}…${a.slice(-4)}`;
}

/**
 * 是否为「全零地址」（`0x` + 40 个 0，大小写不敏感，长度必须正好 42）。
 * 生产 seed 行的 `submitted_by_address` 是真值 `0x000…000`（非 NULL），
 * 视觉上像乱码/bug，调用方应把它当「未提供发布者」走 fallback 分支。
 * 空值（null / undefined / ""）**不**在此处理 —— 仍走调用方原有 null 分支，故返回 false。
 */
export function isZeroAddress(addr: string | null | undefined): boolean {
  if (typeof addr !== "string") return false;
  return /^0x0{40}$/i.test(addr.trim());
}

// ── 相对时间（纯函数：只读入参 + now，不读时钟以外的状态，无副作用）──────

const MS_MIN = 60_000;
const MS_HOUR = 60 * MS_MIN;
const MS_DAY = 24 * MS_HOUR;
/** 「年」按 365 天折算（够卡片展示用，不引入闰年表）。 */
const MS_YEAR = 365 * MS_DAY;

/** 可接受的时间入参：DB 的 `created_at` 可能是 string / Date。 */
export type TimeInput = string | number | Date | null | undefined;

function toTime(v: TimeInput): number | null {
  if (v === null || v === undefined) return null;
  const t = (v instanceof Date ? v : new Date(v)).getTime();
  return Number.isFinite(t) ? t : null;
}

export type AgoParts =
  | { unit: "just_now" }
  | { unit: "min"; n: number }
  | { unit: "hour"; n: number; m: number }
  | { unit: "day"; n: number; m: number }
  | { unit: "year"; n: number; m: number };

/**
 * 拆出相对时间的「档位 + 数字」，便于单测与复用：
 *   未来 / 解析失败 / <1 分 → `just_now`
 *   <1 时 → `min`（n = 分钟数）
 *   <1 天 → `hour`（n = 小时，m = 剩余分钟）
 *   <1 年 → `day`（n = 天，m = 剩余小时；1 年 = 365 天）
 *   ≥1 年 → `year`（n = 年，m = 剩余天）
 */
export function fmtAgoParts(iso: TimeInput, now: number = Date.now()): AgoParts {
  const t = toTime(iso);
  if (t === null) return { unit: "just_now" };
  const diff = now - t;
  // 未来（diff < 0）与 <1 分钟同档：一律「刚刚」
  if (!Number.isFinite(diff) || diff < MS_MIN) return { unit: "just_now" };
  if (diff < MS_HOUR) return { unit: "min", n: Math.floor(diff / MS_MIN) };
  if (diff < MS_DAY) {
    const totalMin = Math.floor(diff / MS_MIN);
    return { unit: "hour", n: Math.floor(totalMin / 60), m: totalMin % 60 };
  }
  if (diff < MS_YEAR) {
    const totalHours = Math.floor(diff / MS_HOUR);
    return { unit: "day", n: Math.floor(totalHours / 24), m: totalHours % 24 };
  }
  const totalDays = Math.floor(diff / MS_DAY);
  return { unit: "year", n: Math.floor(totalDays / 365), m: totalDays % 365 };
}

/**
 * 中文相对时间（卡片元信息行用）：
 * `刚刚` / `N 分之前` / `N 时 M 分之前`（M=0 → `N 时之前`）/
 * `N 天 M 时之前`（M=0 → `N 天之前`）/ `N 年 M 天之前`（M=0 → `N 年之前`）。
 * 未来或解析失败 → `刚刚`。数字保持阿拉伯数字（例：`3 天 4 时之前`）。
 */
export function fmtAgo(iso: TimeInput, now: number = Date.now()): string {
  const p = fmtAgoParts(iso, now);
  switch (p.unit) {
    case "just_now":
      return "刚刚";
    case "min":
      return `${p.n} 分之前`;
    case "hour":
      return p.m === 0 ? `${p.n} 时之前` : `${p.n} 时 ${p.m} 分之前`;
    case "day":
      return p.m === 0 ? `${p.n} 天之前` : `${p.n} 天 ${p.m} 时之前`;
    case "year":
      return p.m === 0 ? `${p.n} 年之前` : `${p.n} 年 ${p.m} 天之前`;
  }
}
