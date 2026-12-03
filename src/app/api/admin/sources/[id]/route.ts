import { query, queryOne } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/auth";
import { checkRateLimit } from "@/lib/ratelimit";
import { asString, jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** PATCH /api/admin/sources/[id] — { action: "approve" | "reject" } */
export async function PATCH(req: Request, { params }: Params) {
  const session = await getSession();
  const email = session?.user?.email;
  if (!email || !email.includes("@")) return jsonError("未登录", 401);
  if (!isAdmin(email)) return jsonError("无权访问", 403);

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return jsonError("非法 id", 400);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }
  const action = asString((body as Record<string, unknown>)?.action);
  if (action !== "approve" && action !== "reject") {
    return jsonError("action 必须是 approve 或 reject", 400);
  }

  const existing = await queryOne<{ status: string }>("select status from sources where id = $1", [n]);
  if (!existing) return jsonError("源不存在", 404);
  if (existing.status !== "pending") return jsonError(`该源已是 ${existing.status} 状态`, 409);

  const rl = checkRateLimit(email);
  if (!rl.ok) {
    return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  try {
    if (action === "approve") {
      await query("update sources set status = 'active', approved_at = now() where id = $1", [n]);
    } else {
      await query("update sources set status = 'rejected' where id = $1", [n]);
    }
    return jsonOk({ ok: true, id: n, status: action === "approve" ? "active" : "rejected" });
  } catch {
    return jsonError("更新失败", 500);
  }
}
