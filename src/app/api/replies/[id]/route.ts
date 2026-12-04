import { queryOne, query } from "@/lib/db";
import { requireSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * DELETE /api/replies/[id] — 软删（deleted_at）。
 * 管理员可删任意回复；作者（同地址）可删自己的回复。其余 403。
 */
export async function DELETE(_req: Request, { params }: Params) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonError("未登录", 401)
  );
  if (session instanceof Response) return session;
  const address = session.address;

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return jsonError("非法 id", 400);

  const reply = await queryOne<{ author_address: string | null; deleted_at: string | null }>(
    "select author_address, deleted_at from replies where id = $1",
    [n]
  );
  if (!reply || reply.deleted_at) return jsonError("回复不存在", 404);

  const admin = isAdmin(address);
  const owner = !!reply.author_address && reply.author_address.toLowerCase() === address;
  if (!admin && !owner) return jsonError("无权删除", 403);

  const rl = checkRateLimit(address);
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
