import { query, queryOne } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { asString, jsonError, jsonOk } from "@/lib/validate";
import { AdminSourceError, updateAdminSource } from "@/lib/admin-source";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/sources/[id]
 *   { action: "approve" | "reject" } —— 审核 pending 源（原有行为，一字不动）；
 *   { action: "update", name?, url?, description?, riskLevel?, republish? } —— 编辑并重新发布。
 *
 * `update` 的复活链（`republish: true` 或 URL 变化触发）在 `@/lib/admin-source`：
 * 抓正文算 sha256 → 识别 protocol / content_type → autoRate 重算 rate →
 * 单条 UPDATE（全部字段 + status='active' + approved_at=now()），返回新 `importUri`。
 */
export async function PATCH(req: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return jsonError("未登录", 401);
  if (!isAdmin(session.address)) return jsonError("无权访问", 403);
  const address = session.address;

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return jsonError("非法 id", 400);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }
  const payload = (body ?? {}) as Record<string, unknown>;
  const action = asString(payload.action);

  // ── 编辑 + 重新发布（不需要 pending 状态：admin 可对任意行重新发布）──
  if (action === "update") {
    const rl = checkRateLimit(address);
    if (!rl.ok) {
      return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
        "Retry-After": String(rl.retryAfterSec),
      });
    }
    try {
      const r = await updateAdminSource(n, payload);
      return jsonOk({
        ok: true,
        id: r.id,
        importUri: r.importUri,
        sha256: r.sha256,
        rate: r.rate,
        protocol: r.protocol,
        contentType: r.contentType,
        hashReason: r.hashReason,
        status: r.status,
        republished: r.republished,
        name: r.name,
        url: r.url,
        description: r.description,
        riskLevel: r.riskLevel,
      });
    } catch (err) {
      if (err instanceof AdminSourceError) return jsonError(err.message, err.status);
      return jsonError("更新失败", 500);
    }
  }

  if (action !== "approve" && action !== "reject") {
    return jsonError("action 必须是 approve / reject / update", 400);
  }

  const existing = await queryOne<{ status: string }>("select status from sources where id = $1", [n]);
  if (!existing) return jsonError("源不存在", 404);
  if (existing.status !== "pending") return jsonError(`该源已是 ${existing.status} 状态`, 409);

  const rl = checkRateLimit(address);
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
