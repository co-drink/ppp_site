import { query } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk, jsonFail } from "@/lib/validate";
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
      "select id, name, protocol, url, content_type, description, risk_level, status, submitted_by_address, created_at, approved_at " +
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

  const rl = checkRateLimit(guard.address);
  if (!rl.ok) {
    return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  const urlNorm = normalizeSourceUrl(v.value.url);
  try {
    const rows = await query<{ id: number }>(
      `insert into sources (name, protocol, url, url_norm, content_type, description, risk_level, status, submitted_by_address, approved_at, rating_class)
       values ($1, $2, $3, $4, $5, $6, $7, 'active', $8, now(), $9) returning id`,
      [
        v.value.name,
        v.value.protocol,
        v.value.url,
        urlNorm,
        v.value.content_type,
        v.value.description,
        v.value.risk_level,
        guard.address,
        v.value.rating_class,
      ]
    );
    return jsonOk({ ok: true, id: rows[0].id, status: "active", ratingClass: v.value.rating_class }, 201);
  } catch (err) {
    // 与 POST /api/sources 同口径：同 URL（规范化后）一律 409。
    if ((err as { code?: string } | null)?.code === "23505") {
      const existing = await query<{ id: number; name: string }>(
        "select id, name from sources where url_norm = $1 limit 1",
        [urlNorm]
      ).catch(() => []);
      const e = existing[0];
      return jsonFail(
        {
          error: e ? `该源已存在：${e.name}，请勿重复提交` : "该源已存在，请勿重复提交",
          code: "DUPLICATE_SOURCE",
          ...(e ? { existing: { id: e.id, name: e.name } } : {}),
        },
        409
      );
    }
    return jsonError("写入失败", 500);
  }
}
