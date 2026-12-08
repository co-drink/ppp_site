import { query } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { asString, validateSource, jsonError, jsonOk } from "@/lib/validate";
import { autoRate } from "@/lib/auto-rate";
import { duplicateSourceResponse, matureFromRate, rateLabel } from "@/lib/ppp-uri";
import { normalizeSourceUrl } from "@/lib/url-norm";

export const dynamic = "force-dynamic";

/** ADMIN_ADDRESSES 为空 ⇒ isAdmin 恒 false ⇒ 所有 admin 接口一律 403（页面 /admin 则 404）。 */
async function requireAdmin(): Promise<{ address: string } | { error: Response }> {
  const session = await getSession();
  if (!session) return { error: jsonError("未登录", 401) };
  if (!isAdmin(session.address)) return { error: jsonError("无权访问", 403) };
  return { address: session.address };
}

/** GET /api/admin/sources?status=pending — 待审核源列表。 */
export async function GET(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  const status = new URL(req.url).searchParams.get("status") ?? "pending";
  const allowed = ["pending", "active", "rejected"];
  if (!allowed.includes(status)) return jsonError("status 必须是 pending/active/rejected", 400);

  try {
    const rows = await query(
      "select id, name, protocol, url, content_type, description, risk_level, status, submitted_by_address, created_at, approved_at, rate " +
        "from sources where status = $1 order by created_at asc",
      [status]
    );
    return jsonOk({ sources: rows });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/** POST /api/admin/sources — 管理员直录一个 active 源（跳过审核）。 */
export async function POST(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }

  const v = validateSource(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  // 管理员直录仍由人工给名称 / 协议 / 内容类型 / 描述 —— 自动识别只作用于用户提交
  // （POST /api/sources），这里沿用人工口径，缺失一律 400（与旧校验同强度）。
  const input = (body ?? {}) as Record<string, unknown>;
  if (!v.value.name) return jsonError("名称必填且不超过 80 字", 400);
  if (!v.value.protocol || !v.value.content_type) {
    return jsonError("协议必须是 l0 或 hpp；内容类型必须是 live / vod / mixed", 400);
  }
  const description = asString(input.description).trim().slice(0, 5000);

  const rl = checkRateLimit(guard.address);
  if (!rl.ok) {
    return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  const urlNorm = normalizeSourceUrl(v.value.url);
  // 评级（v1.0.5）：**客户端传的 rate 一律忽略**，按同一规则判定。管理员直录不抓文档，
  // 故只能按人工声明的 protocol 判（hpp / null → NC-17，l0 无 mature 声明 → 未分级）。
  const verdict = autoRate(v.value.url, v.value.protocol, null);
  try {
    // source_id（v1.1）：不传 → DB 默认值在 INSERT 时生成一次（与 URL / 哈希无关）。
    const rows = await query<{ id: number; source_id: string }>(
      `insert into sources (name, protocol, url, url_norm, content_type, description, risk_level, status, submitted_by_address, approved_at, rate)
       values ($1, $2, $3, $4, $5, $6, $7, 'active', $8, now(), $9) returning id, source_id`,
      [
        v.value.name,
        v.value.protocol,
        v.value.url,
        urlNorm,
        v.value.content_type,
        description,
        v.value.risk_level,
        guard.address,
        verdict.rate,
      ]
    );
    return jsonOk(
      {
        ok: true,
        id: rows[0].id,
        sourceId: rows[0].source_id,
        status: "active",
        rate: verdict.rate,
        ratingLabel: rateLabel(verdict.rate),
        mature: matureFromRate(verdict.rate),
        ratingSource: verdict.reason,
        ratingSummary: verdict.summary,
      },
      201
    );
  } catch (err) {
    // 与 POST /api/sources 同口径：同 URL（规范化后）一律 409，文案带出库内既有分级。
    if ((err as { code?: string } | null)?.code === "23505") {
      const existing = await query<{ id: number; name: string; rate: string | null }>(
        "select id, name, rate from sources where url_norm = $1 limit 1",
        [urlNorm]
      ).catch(() => []);
      const e = existing[0];
      return e
        ? duplicateSourceResponse(e)
        : duplicateSourceResponse({ id: 0, name: "", rate: null });
    }
    return jsonError("写入失败", 500);
  }
}
