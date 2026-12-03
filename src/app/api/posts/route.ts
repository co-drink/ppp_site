import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/ratelimit";
import { validatePost, jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** GET /api/posts — 公开：未删除的讨论帖（倒序）+ 回复数。 */
export async function GET() {
  try {
    const rows = await query(
      `select p.id, p.title, p.body, p.author_name, p.author_email, p.created_at,
              (select count(*) from replies r where r.post_id = p.id and r.deleted_at is null)::int as reply_count
       from posts p
       where p.deleted_at is null
       order by p.created_at desc
       limit 200`
    );
    return jsonOk({ posts: rows });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/** POST /api/posts — 登录用户发帖（纯文本，React 默认转义，无 HTML 渲染）。 */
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

  const v = validatePost(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  const rl = checkRateLimit(email);
  if (!rl.ok) {
    return jsonError(`写入过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  try {
    const rows = await query<{ id: number }>(
      "insert into posts (title, body, author_email, author_name) values ($1, $2, $3, $4) returning id",
      [v.title, v.body, email, session?.user?.name ?? null]
    );
    return jsonOk({ ok: true, id: rows[0].id }, 201);
  } catch {
    return jsonError("写入失败", 500);
  }
}
