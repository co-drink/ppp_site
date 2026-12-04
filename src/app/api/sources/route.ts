import { query } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { checkRateLimit, checkSubmitLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** GET /api/sources — 公开：所有 active 源，按社区质押的 Star（trust_weight）降序。 */
export async function GET() {
  try {
    const rows = await query(
      "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, approved_at, trust_weight " +
        "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
    );
    return jsonOk({
      sources: rows.map((r) => {
        const { trust_weight, ...rest } = r as Record<string, unknown> & { trust_weight: string };
        return { ...rest, trustWeight: Number(trust_weight ?? 0) };
      }),
    });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/**
 * POST /api/sources — 钱包登录用户提交新源。
 * **新源直接上线**（status=active + approved_at=now()），不再进 pending 审核。
 * 限流按地址：24 小时最多 3 次提交，10 分钟最多 10 次写操作。
 */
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

  const v = validateSource(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  const submit = checkSubmitLimit(address);
  if (!submit.ok) {
    return jsonError(`24 小时内最多提交 3 个源，请 ${submit.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(submit.retryAfterSec),
    });
  }

  const rl = checkRateLimit(address);
  if (!rl.ok) {
    return jsonError(`写入过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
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
        address,
      ]
    );
    return jsonOk({ ok: true, id: rows[0].id, status: "active", message: "已提交并直接上线" }, 201);
  } catch {
    return jsonError("写入失败", 500);
  }
}
