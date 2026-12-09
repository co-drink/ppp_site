import { query } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { validatePost, jsonError, jsonOk } from "@/lib/validate";
import { shortAddress } from "@/lib/format";

export const dynamic = "force-dynamic";

/** GET /api/posts — 公开：未删除的讨论帖（倒序）+ 回复数。 */
export async function GET() {
  try {
    const rows = await query(
      `select p.id, p.title, p.body, p.author_name, p.author_address, p.created_at,
              (select count(*) from replies r where r.post_id = p.id and r.deleted_at is null)::int as reply_count
       from posts p
       where p.deleted_at is null
       order by p.created_at desc
       limit 200`
    );
    // 公开接口**不返回完整钱包地址**（Kevin 2026-12-09）：统一掩码成 `0x59…b0`
    return jsonOk({
      posts: (rows as Array<Record<string, unknown> & { author_address?: string | null }>).map((r) => ({
        ...r,
        author_address: r.author_address ? shortAddress(r.author_address) : null,
      })),
    });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/** POST /api/posts — 钱包登录用户发帖（纯文本，React 默认转义，无 HTML 渲染）。 */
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

  const v = validatePost(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  const rl = checkRateLimit(address);
  if (!rl.ok) {
    return jsonError(`写入过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  try {
    const rows = await query<{ id: number }>(
      "insert into posts (title, body, author_address, author_name) values ($1, $2, $3, $4) returning id",
      [v.title, v.body, address, null]
    );
    return jsonOk({ ok: true, id: rows[0].id }, 201);
  } catch {
    return jsonError("写入失败", 500);
  }
}
