import { queryOne, query } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/auth";
import { checkRateLimit } from "@/lib/ratelimit";
import { jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * DELETE /api/replies/[id] — 软删（deleted_at）。
 * 管理员可删任意回复；作者可删自己的回复。其余 403。
 */
export async function DELETE(_req: Request, { params }: Params) {
  const session = await getSession();
  const email = session?.user?.email;
  if (!email || !email.includes("@")) return jsonError("未登录", 401);

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return jsonError("非法 id", 400);

  const reply = await queryOne<{ author_email: string | null; deleted_at: string | null }>(
    "select author_email, deleted_at from replies where id = $1",
    [n]
  );
  if (!reply || reply.deleted_at) return jsonError("回复不存在", 404);

  const admin = isAdmin(email);
  const owner = !!reply.author_email && reply.author_email.toLowerCase() === email.toLowerCase();
  if (!admin && !owner) return jsonError("无权删除", 403);

  const rl = checkRateLimit(email);
  if (!rl.ok) {
    return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  try {
    await query("update replies set deleted_at = now() where id = $1 and deleted_at is null", [n]);
    return jsonOk({ ok: true, id: n, deleted: true });
  } catch {
    return jsonError("删除失败", 500);
  }
}
