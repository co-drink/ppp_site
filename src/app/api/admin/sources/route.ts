import { query } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk } from "@/lib/validate";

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

  try {
    const rows = await query<{ id: number }>(
      `insert into sources (name, protocol, url, content_type, description, risk_level, status, submitted_by_address, approved_at)
       values ($1, $2, $3, $4, $5, $6, 'active', $7, now()) returning id`,
      [
        v.value.name,
        v.value.protocol,
        v.value.url,
        v.value.content_type,
        v.value.description,
        v.value.risk_level,
        guard.address,
      ]
    );
    return jsonOk({ ok: true, id: rows[0].id, status: "active" }, 201);
  } catch {
    return jsonError("写入失败", 500);
  }
}
