import { query, queryOne } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { checkRateLimit, checkSubmitLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk } from "@/lib/validate";
import { buildSourceImportUri, computeSourceSha256 } from "@/lib/source-hash";
import { duplicateSourceResponse, matureFromRate, rateLabel } from "@/lib/ppp-uri";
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
  /** 评级唯一字段（v1.0.4）：字母 a–x；类名 / mature 都由它推导。 */
  rate: string | null;
};

type ExistingSource = { id: number; name: string; rate: string | null };

const HEX64_RE = /^[0-9a-f]{64}$/;

/** 唯一索引冲突（并发提交同一 URL）→ 重新查已有条目，仍按 409 映射。 */
async function duplicateFromDb(urlNorm: string): Promise<Response> {
  const existing = await queryOne<ExistingSource>(
    "select id, name, rate from sources where url_norm = $1 limit 1",
    [urlNorm]
  ).catch(() => null);
  if (existing) return duplicateSourceResponse(existing);
  return duplicateSourceResponse({ id: 0, name: "", rate: null });
}

/**
 * 行 → 对外条目：评级只有一个字段 `rate`（字母 a–x）；
 * `ratingLabel` / `mature` 都是 `rate` 的派生视图，`importUri` 的字母 = `rate`。
 */
function toSourceEntry(r: SourceRow): Record<string, unknown> {
  const { trust_weight, sha256, rate: rawRate, ...rest } = r;
  const hash = typeof sha256 === "string" && HEX64_RE.test(sha256) ? sha256 : null;
  const rate = typeof rawRate === "string" && rawRate ? rawRate : null;
  return {
    ...rest,
    trustWeight: Number(trust_weight ?? 0),
    mature: matureFromRate(rate), // 派生：唯一真相源是 rate
    rate,
    ratingLabel: rateLabel(rate),
    sha256: hash,
    importUri: buildSourceImportUri(r.url, hash, rate),
    hashComputed: hash !== null,
  };
}

/** GET /api/sources — 公开：所有 active 源，按社区质押的 Star（trust_weight）降序。 */
export async function GET() {
  try {
    const rows = await query<SourceRow>(
      "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, approved_at, trust_weight, sha256, rate " +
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
 * 评级：请求体 `rate` 接受评级字母（a–x）或五选一类（`rating_class` 仅作旧客户端别名）；
 * 入库只写 `sources.rate`（字母由「类 + 源 URL」确定性推出），`rating_class` 不再写入。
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

  // 同 URL 去重（v1.0.4 §3.3 步骤 5 第 2 条）：按 `url_norm`（addressIdentity 口径）查重，
  // **任何 status 都算重**；已存在即 409，文案带出库内既有分级（不因分级不同而新增第二条）。
  // 放在限流与哈希抓取之前：重复提交不消耗配额、也不发外网请求。
  const urlNorm = normalizeSourceUrl(v.value.url);
  try {
    const existing = await queryOne<ExistingSource>(
      "select id, name, rate from sources where url_norm = $1 limit 1",
      [urlNorm]
    );
    if (existing) return duplicateSourceResponse(existing);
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
      `insert into sources (name, protocol, url, url_norm, content_type, description, risk_level, status, submitted_by_address, approved_at, sha256, rate)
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
        v.value.rate,
      ]
    );
    return jsonOk(
      {
        ok: true,
        id: rows[0].id,
        status: "active",
        // 评级只有一个字段：rate（字母）。ratingLabel / mature 都是它的派生视图。
        rate: v.value.rate,
        ratingLabel: rateLabel(v.value.rate),
        mature: matureFromRate(v.value.rate),
        importUri: buildSourceImportUri(v.value.url, hash.sha256, v.value.rate),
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
