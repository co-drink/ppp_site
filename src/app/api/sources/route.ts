import { query } from "@/lib/db";
import { getSessionEmail } from "@/lib/auth";
import { checkRateLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** GET /api/sources — 公开：所有 active 源。 */
export async function GET() {
  try {
    const rows = await query(
      "select id, name, protocol, url, content_type, description, risk_level, submitted_by, created_at, approved_at " +
        "from sources where status = 'active' order by created_at desc"
    );
    return jsonOk({ sources: rows });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/** POST /api/sources — 登录用户提交新源（status=pending，不公开）。 */
export async function POST(req: Request) {
  const email = await getSessionEmail();
  if (!email) return jsonError("未登录", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }

  const v = validateSource(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  // 限流：同邮箱 10 分钟 5 次（内存计数，单实例有效）
  const rl = checkRateLimit(email);
  if (!rl.ok) {
    return jsonError(`写入过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  try {
    const rows = await query<{ id: number }>(
      `insert into sources (name, protocol, url, content_type, description, risk_level, status, submitted_by)
       values ($1, $2, $3, $4, $5, $6, 'pending', $7) returning id`,
      [
        v.value.name,
        v.value.protocol,
        v.value.url,
        v.value.content_type,
        v.value.description,
        v.value.risk_level,
        email,
      ]
    );
    return jsonOk({ ok: true, id: rows[0].id, status: "pending", message: "已提交，等待审核" }, 201);
  } catch {
    return jsonError("写入失败", 500);
  }
}
