import { query, queryOne } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { checkRateLimit, checkSubmitLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk, jsonFail } from "@/lib/validate";
import { buildSourceImportUri, computeSourceSha256 } from "@/lib/source-hash";
import { asRatingClass, importLetterFor, ratingLabelOf } from "@/lib/ppp-uri";
import { normalizeSourceUrl } from "@/lib/url-norm";

export const dynamic = "force-dynamic";

type SourceRow = {
  id: number;
  name: string;
  protocol: string;
  url: string;
  content_type: string;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: Date;
  approved_at: Date | null;
  trust_weight: string;
  sha256: string | null;
  /** @deprecated v1.0 起保留但不再写入；对外 `mature` 由 `rating_class === 'nc17'` 派生。 */
  mature: boolean;
  rating_class: string | null;
};

type ExistingSource = { id: number; name: string };

const HEX64_RE = /^[0-9a-f]{64}$/;

/** 同 URL 重复提交的统一 409 响应（含 `code` 与已有条目摘要）。 */
function duplicateSource(existing: ExistingSource): Response {
  return jsonFail(
    {
      error: `该源已存在：${existing.name}，请勿重复提交`,
      code: "DUPLICATE_SOURCE",
      existing: { id: existing.id, name: existing.name },
    },
    409
  );
}

/** 唯一索引冲突（并发提交同一 URL）→ 重新查已有条目，仍按 409 映射。 */
async function duplicateFromDb(urlNorm: string): Promise<Response> {
  const existing = await queryOne<ExistingSource>(
    "select id, name from sources where url_norm = $1 limit 1",
    [urlNorm]
  ).catch(() => null);
  if (existing) return duplicateSource(existing);
  return jsonFail(
    { error: "该源已存在，请勿重复提交", code: "DUPLICATE_SOURCE" },
    409
  );
}

/**
 * 行 → 对外条目：老字段一个不少，v1.0 新增 `ratingClass` / `ratingLetter` / `ratingLabel`；
 * `mature` 改为派生（`rating_class === 'nc17'`），`importUri` 用评级导入字母。
 */
function toSourceEntry(r: SourceRow): Record<string, unknown> {
  const { trust_weight, sha256, mature: _legacyMature, rating_class, ...rest } = r;
  const hash = typeof sha256 === "string" && HEX64_RE.test(sha256) ? sha256 : null;
  const ratingClass = asRatingClass(rating_class);
  const ratingLetter = importLetterFor(r.url, ratingClass);
  return {
    ...rest,
    trustWeight: Number(trust_weight ?? 0),
    // mature 列 deprecated（保留但不写）：对外布尔一律由评级派生。
    mature: ratingClass === "nc17",
    ratingClass,
    ratingLetter,
    ratingLabel: ratingLabelOf(ratingClass),
    sha256: hash,
    importUri: buildSourceImportUri(r.url, hash, ratingClass),
    hashComputed: hash !== null,
  };
}

/** GET /api/sources — 公开：所有 active 源，按社区质押的 Star（trust_weight）降序。 */
export async function GET() {
  try {
    const rows = await query<SourceRow>(
      "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, approved_at, trust_weight, sha256, mature, rating_class " +
        "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
    );
    return jsonOk({ sources: rows.map(toSourceEntry) });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/**
 * POST /api/sources — 钱包登录用户提交新源。
 * **新源直接上线**（status=active + approved_at=now()），不再进 pending 审核。
 * 限流按地址：24 小时最多 3 次提交，10 分钟最多 10 次写操作。
 *
 * 入库前新增一步 `computeSourceSha256(url)`：https-only + SSRF 防护 + 手动重定向
 * （最多 2 跳、每跳重校验）+ 1 MiB 流式上限 + 8s 超时。
 * **失败不阻塞提交**：抓取失败 / 超限 / 被拒 → 源照常创建，`sha256 = null`，
 * 响应附 `hashComputed: false` 与 `hashReason: '<短原因>'`；成功则 `hashComputed: true`。
 */
export async function POST(req: Request) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonError("未登录", 401)
  );
  if (session instanceof Response) return session;
  const address = session.address;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }

  const v = validateSource(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  // 同 URL 去重（v0.8.1）：规范化后查 `url_norm`，**任何 status 都算重**（含 pending / rejected），
  // 命中直接 409 —— 放在限流与哈希抓取之前，重复提交不消耗配额、也不发外网请求。
  const urlNorm = normalizeSourceUrl(v.value.url);
  try {
    const existing = await queryOne<ExistingSource>(
      "select id, name from sources where url_norm = $1 limit 1",
      [urlNorm]
    );
    if (existing) return duplicateSource(existing);
  } catch {
    return jsonError("数据库不可用", 500);
  }

  const submit = checkSubmitLimit(address);
  if (!submit.ok) {
    return jsonError(`24 小时内最多提交 3 个源，请 ${submit.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(submit.retryAfterSec),
    });
  }

  const rl = checkRateLimit(address);
  if (!rl.ok) {
    return jsonError(`写入过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  // 服务端算哈希（内部 8s 硬超时，整条提交链路远低于 ~10s）；失败不阻塞
  const hash = await computeSourceSha256(v.value.url);

  try {
    const rows = await query<{ id: number }>(
      `insert into sources (name, protocol, url, url_norm, content_type, description, risk_level, status, submitted_by_address, approved_at, sha256, rating_class)
       values ($1, $2, $3, $4, $5, $6, $7, 'active', $8, now(), $9, $10) returning id`,
      [
        v.value.name,
        v.value.protocol,
        v.value.url,
        urlNorm,
        v.value.content_type,
        v.value.description,
        v.value.risk_level,
        address,
        hash.sha256,
        v.value.rating_class,
      ]
    );
    const ratingLetter = importLetterFor(v.value.url, v.value.rating_class);
    return jsonOk(
      {
        ok: true,
        id: rows[0].id,
        status: "active",
        // mature 列 deprecated（保留但不写）：输出按评级派生。
        mature: v.value.rating_class === "nc17",
        ratingClass: v.value.rating_class,
        ratingLetter,
        ratingLabel: ratingLabelOf(v.value.rating_class),
        importUri: buildSourceImportUri(v.value.url, hash.sha256, v.value.rating_class),
        message: "已提交并直接上线",
        hashComputed: hash.sha256 !== null,
        hashReason: hash.reason,
      },
      201
    );
  } catch (err) {
    // 并发同 URL：唯一索引 uq_sources_url_norm 冲突 → 同样映射为 409（不做 500）。
    if ((err as { code?: string } | null)?.code === "23505") {
      return duplicateFromDb(urlNorm);
    }
    return jsonError("写入失败", 500);
  }
}
