/**
 * 管理员「编辑 + 重新发布」媒体源（**仅服务端 lib**，`PATCH /api/admin/sources/[id]` 调用）。
 *
 * 口径与用户提交路径（`POST /api/sources`）**逐条一致**：
 *   1. URL 校验：`validateSource`（https + ≤500 字）+ `normalizeSourceUrl`（去重口径）；
 *   2. 重新发布（`republish: true` 或 URL 变化）= 重跑完整复活链：
 *      `computeSourceSha256`（https-only + SSRF 防护；**失败不中断**，`sha256 = null` 并把
 *      `reason` 回给管理员）→ `detectSource`（复用同一次抓取的正文，**不二次抓取**）→
 *      `autoRate` 重算 `rate`（ppp 看 `meta.mature`、hpp 恒 NC-17、l0 看 `peer.mature`、
 *      判不出协议按最严）→ **单条 UPDATE** 写入全部字段 + `status='active'` + `approved_at=now()`；
 *   3. 只改内容（无 republish、URL 未变）：只写管理员显式给出的字段，`status` / `rate` /
 *      `sha256` 一律不动（不触碰账本，不改 `trust_weight`）。
 *
 * 并发一致性：写完前只做一次读（取旧行做校验/比较），落库是**单条**
 * `update … where id = $n returning …`；返回 0 行 ⇒ 404（不做事务外的读-改-写）。
 */
import { query, queryOne } from "./db";
import { validateSource } from "./validate";
import { normalizeSourceUrl } from "./url-norm";
import { buildSourceImportUri, computeSourceSha256 } from "./source-hash";
import { detectSource } from "./source-detect";
import { autoRate } from "./auto-rate";

export class AdminSourceError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "AdminSourceError";
    this.code = code;
    this.status = status;
  }
}

/** 名称上限（管理员编辑口径；比用户提交的 80 宽，任务给定 120）。 */
const NAME_MAX = 120;
/** 描述上限（任务给定 2000）。 */
const DESCRIPTION_MAX = 2000;
/** 与 `validate.ts` 的 `RISK_LEVELS` 一致。 */
const RISK_LEVELS = ["safe", "gray"] as const;
const HEX64_RE = /^[0-9a-f]{64}$/;
const RATE_RE = /^[a-x]$/;

type ExistingSourceRow = {
  id: number;
  name: string;
  url: string;
  url_norm: string | null;
  description: string | null;
  risk_level: string;
  protocol: string | null;
  content_type: string | null;
  sha256: string | null;
  rate: string | null;
  status: string;
  approved_at: Date | null;
  /** 稳定源标识（v1.1）：发链 / 预览 / 重发都用它，**编辑与重发一律不改**。 */
  source_id: string;
};

export type SourceUpdateResult = {
  id: number;
  name: string;
  url: string;
  description: string | null;
  riskLevel: string;
  status: string;
  protocol: string | null;
  contentType: string | null;
  sha256: string | null;
  rate: string | null;
  importUri: string;
  /** 重新发布时若抓取失败：短原因（成功 / 未重新发布 = null）。 */
  hashReason: string | null;
  republished: boolean;
};

function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function asText(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/**
 * 导入深链：`rate` 非法（历史脏数据）时退化为「无评级」，绝不因构造失败把更新整个打回。
 * `source_id` 原样取自库（v1.1：改 URL / 改 sha256 / 重发都不改它）。
 */
function safeImportUri(
  url: string,
  sha256: string | null,
  rate: string | null,
  sourceId: string
): string {
  const hash = typeof sha256 === "string" && HEX64_RE.test(sha256) ? sha256 : null;
  const safeRate = typeof rate === "string" && RATE_RE.test(rate) ? rate : null;
  try {
    return buildSourceImportUri(url, hash, safeRate, sourceId);
  } catch {
    return "";
  }
}

/**
 * 编辑 / 重新发布一条源。抛 `AdminSourceError`（中文 message + HTTP status）。
 * `republish` 必须是严格的 `true` 才触发完整复活链；URL 变化同样触发。
 */
export async function updateAdminSource(
  id: number,
  body: Record<string, unknown>
): Promise<SourceUpdateResult> {
  const existing = await queryOne<ExistingSourceRow>(
    `select id, name, url, url_norm, description, risk_level, protocol, content_type, sha256, rate, status, approved_at, source_id
       from sources where id = $1`,
    [id]
  );
  if (!existing) throw new AdminSourceError("SOURCE_NOT_FOUND", 404, "源不存在");

  // ── 校验（只校验管理员显式给出的字段）──
  let name: string | undefined;
  if (has(body, "name")) {
    name = asText(body.name).trim();
    if (!name) throw new AdminSourceError("INVALID_NAME", 400, "名称必填");
    if (name.length > NAME_MAX) {
      throw new AdminSourceError("INVALID_NAME", 400, `名称不超过 ${NAME_MAX} 字`);
    }
  }

  let description: string | null | undefined;
  if (has(body, "description")) {
    const raw = body.description;
    if (raw !== null && typeof raw !== "string") {
      throw new AdminSourceError("INVALID_DESCRIPTION", 400, "描述必须是字符串");
    }
    const text = (raw ?? "").trim();
    if (text.length > DESCRIPTION_MAX) {
      throw new AdminSourceError("INVALID_DESCRIPTION", 400, `描述不超过 ${DESCRIPTION_MAX} 字`);
    }
    description = text.length ? text : null;
  }

  let riskLevel: string | undefined;
  if (has(body, "riskLevel")) {
    const raw = asText(body.riskLevel).trim();
    if (!(RISK_LEVELS as readonly string[]).includes(raw)) {
      throw new AdminSourceError("INVALID_RISK_LEVEL", 400, "风险等级必须是 safe 或 gray");
    }
    riskLevel = raw;
  }

  // ── URL：与提交路径同口径（validateSource 的 url 规则 + normalizeSourceUrl）──
  let url: string | undefined;
  let urlNorm: string | undefined;
  if (has(body, "url")) {
    const checked = validateSource({ url: body.url });
    if (checked.errors.length) throw new AdminSourceError("INVALID_URL", 400, checked.errors.join("；"));
    const next = checked.value.url;
    const nextNorm = normalizeSourceUrl(next);
    const currentNorm = existing.url_norm ?? normalizeSourceUrl(existing.url);
    if (nextNorm !== currentNorm) {
      url = next;
      urlNorm = nextNorm;
    }
  }

  const republish = body.republish === true;
  const runChain = republish || url !== undefined;

  // ── 复活链（抓正文 → 识别 → 评级）──
  let sha256: string | null | undefined;
  let rate: string | null | undefined;
  let protocol: string | null | undefined;
  let contentType: string | null | undefined;
  let hashReason: string | null = null;

  if (runChain) {
    const targetUrl = url ?? existing.url;
    const hash = await computeSourceSha256(targetUrl);
    const detected = detectSource(hash.body);
    const verdict = autoRate(targetUrl, detected.protocol, detected.mature);
    sha256 = hash.sha256;
    hashReason = hash.reason;
    protocol = detected.protocol;
    contentType = detected.content_type;
    rate = verdict.rate;
  }

  // ── 单条 UPDATE（只写本次要改的列；republish 一并复活）──
  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (column: string, value: unknown) => {
    sets.push(`${column} = $${vals.length + 1}`);
    vals.push(value);
  };

  if (name !== undefined) set("name", name);
  if (description !== undefined) set("description", description);
  if (riskLevel !== undefined) set("risk_level", riskLevel);
  if (url !== undefined) {
    set("url", url);
    set("url_norm", urlNorm as string);
  }
  if (runChain) {
    set("sha256", sha256 as string | null);
    set("rate", rate as string | null);
    set("protocol", protocol as string | null);
    set("content_type", contentType as string | null);
    sets.push("status = 'active'");
    sets.push("approved_at = now()");
  }

  // 没有任何可写字段（如 body 只有 republish:false）→ 不改库，直接回读当前行。
  if (sets.length === 0) {
    return {
      id: existing.id,
      name: existing.name,
      url: existing.url,
      description: existing.description,
      riskLevel: existing.risk_level,
      status: existing.status,
      protocol: existing.protocol,
      contentType: existing.content_type,
      sha256: existing.sha256,
      rate: existing.rate,
      importUri: safeImportUri(existing.url, existing.sha256, existing.rate, existing.source_id),
      hashReason: null,
      republished: false,
    };
  }

  try {
    const rows = await query<ExistingSourceRow>(
      `update sources set ${sets.join(", ")} where id = $${vals.length + 1}
       returning id, name, url, url_norm, description, risk_level, protocol, content_type, sha256, rate, status, approved_at, source_id`,
      [...vals, id]
    );
    const row = rows[0];
    if (!row) throw new AdminSourceError("SOURCE_NOT_FOUND", 404, "源不存在");
    return {
      id: row.id,
      name: row.name,
      url: row.url,
      description: row.description,
      riskLevel: row.risk_level,
      status: row.status,
      protocol: row.protocol,
      contentType: row.content_type,
      sha256: row.sha256,
      rate: row.rate,
      importUri: safeImportUri(row.url, row.sha256, row.rate, row.source_id),
      hashReason,
      republished: runChain,
    };
  } catch (err) {
    if (err instanceof AdminSourceError) throw err;
    // uq_sources_url_norm：改成另一条已存在的源地址 → 409（与提交路径同文案口径）。
    if ((err as { code?: string } | null)?.code === "23505") {
      throw new AdminSourceError(
        "DUPLICATE_URL",
        409,
        "该媒体源原始地址已存在（同一地址只能登记一条源）",
      );
    }
    throw err;
  }
}
