import { query, queryOne } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/auth";
import { checkRateLimit } from "@/lib/ratelimit";
import { validateReply, jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** POST /api/replies — 登录用户回复某帖（纯文本）。 */
export async function POST(req: Request) {
  const session = await getSession();
  const email = session?.user?.email;
  if (!email || !email.includes("@")) return jsonError("未登录", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }

  const v = validateReply(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  const post = await queryOne<{ id: number }>(
    "select id from posts where id = $1 and deleted_at is null",
    [v.postId]
  );
  if (!post) return jsonError("帖子不存在或已删除", 404);

  const rl = checkRateLimit(email);
  if (!rl.ok) {
    return jsonError(`写入过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  try {
    const rows = await query<{ id: number }>(
      "insert into replies (post_id, body, author_email, author_name) values ($1, $2, $3, $4) returning id",
      [v.postId, v.body, email, session?.user?.name ?? null]
    );
    return jsonOk({ ok: true, id: rows[0].id }, 201);
  } catch {
    return jsonError("写入失败", 500);
  }
}
