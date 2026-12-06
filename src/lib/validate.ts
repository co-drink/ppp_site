// 输入校验与限流辅助。所有写入接口共用。
import { parseRatingInput, rateFor } from "@/lib/ppp-uri";

export type SourceInput = {
  /** 用户填的名称；可为空 —— 服务端会用源文档里的 `peer.name / name / plugins[0].name` 兜底。 */
  name: string;
  /**
   * 协议 / 内容类型 **不再由客户端决定**（服务端按源文档自动识别）。
   * 客户端传了也只当「没传」处理：本校验不采信、写接口一律用识别结果。
   */
  protocol: "l0" | "hpp" | null;
  url: string;
  content_type: "live" | "vod" | "mixed" | null;
  risk_level: "safe" | "gray";
  /**
   * 评级（v1.0.4：**唯一评级字段 `rate`**，值 = 字母 a–x）。
   * 提交侧仍是五选一（G / PG / PG-13 / R / NC-17），入库字母由「类 + 源 URL」按
   * `sha256(源 URL) % 2` 确定性推出（与 `/api/sources.json`、`importUri` 同口径）。
   * `sources.rating_class` / `sources.mature` 两列均已 deprecated（保留但不再写入）。
   *
   * **`description` 不在本结构里**：描述由服务端从源文档摘取（Kevin 2026-12-06），
   * 客户端传来的 description 一律忽略。
   */
  rate: string;
};


const PROTOCOLS = ["l0", "hpp"] as const;
const CONTENT_TYPES = ["live", "vod", "mixed"] as const;
const RISK_LEVELS = ["safe", "gray"] as const;

export function asString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/**
 * 客户端传来的 `protocol` / `content_type`：**只认合法值，且只作参考**。
 * 写接口（POST /api/sources）不读这两个字段，一律以服务端识别结果为准。
 */
function optionalEnum<T extends string>(raw: unknown, allowed: readonly T[]): T | null {
  const value = asString(raw).trim() as T;
  return (allowed as readonly string[]).includes(value) ? value : null;
}

export function validateSource(raw: unknown): { errors: string[]; value: SourceInput } {
  const input = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];

  const name = asString(input.name).trim();
  const protocol = optionalEnum(input.protocol, PROTOCOLS);
  const url = asString(input.url).trim();
  const content_type = optionalEnum(input.content_type, CONTENT_TYPES);
  const riskRaw = asString(input.risk_level).trim();
  const risk_level = (RISK_LEVELS as readonly string[]).includes(riskRaw)
    ? (riskRaw as SourceInput["risk_level"])
    : "safe";

  // 评级（v1.0.4）：必选五选一，`rate` 也接受字母；缺失 / 旧布尔 `mature` / 未知值一律 400。
  // `rating_class` 只作为旧客户端的输入别名（库内不再读写该列）。
  const rawRating = input.rate ?? input.rating_class;
  const tier = parseRatingInput(rawRating);
  if (tier === null) {
    errors.push("评级必选：rate 必须是评级字母 a–x，或五选一类 g / pg / pg13 / r / nc17");
  }
  const rate = tier === null ? "" : rateFor(url, tier);

  if (name.length > 80) errors.push("名称不超过 80 字");
  if (url.length > 500) errors.push("订阅地址不超过 500 字");
  else if (!/^https:\/\//.test(url)) errors.push("订阅地址必须以 https:// 开头");
  if (riskRaw && !(RISK_LEVELS as readonly string[]).includes(riskRaw)) {
    errors.push("风险等级必须是 safe 或 gray");
  }

  return { errors, value: { name, protocol, url, content_type, risk_level, rate } };
}

export function validatePost(raw: unknown): { errors: string[]; title: string; body: string } {
  const input = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const title = asString(input.title).trim();
  const body = asString(input.body);

  if (!title || title.length > 120) errors.push("标题必填且不超过 120 字");
  if (!body.trim() || body.length > 5000) errors.push("正文必填且不超过 5000 字");
  return { errors, title, body };
}

export function validateReply(raw: unknown): { errors: string[]; postId: number; body: string } {
  const input = (raw ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const postId = Number(input.post_id);
  const body = asString(input.body);

  if (!Number.isInteger(postId) || postId <= 0) errors.push("post_id 必须是正整数");
  if (!body.trim() || body.length > 5000) errors.push("回复正文必填且不超过 5000 字");
  return { errors, postId, body };
}

export function jsonError(error: string, status: number, extra?: HeadersInit): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { "content-type": "application/json", ...(extra ?? {}) },
  });
}

/** 带机器可读 `error` 码 + 任意附加字段的错误响应（Star 接口用：{error, ...extra}）。 */
export function jsonFail(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function jsonOk(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}
