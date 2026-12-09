// DELETE /api/sources/[id]/mirrors/[mirrorId] —— 移除一条备用域名（软删）。
//
// 权限（Kevin 2026-12-09）：**该源的发布者本人或管理员**；其他人 403。
// 退款：**不退** —— 加域时扣的 FUEL 一律不返还（计价规则的一部分，不写反向分录）。
// 效果：软删后该源的下一次渲染就不再带这条 `&m=`。
import { requireSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { removeSourceMirror } from "@/lib/source-mirrors";
import { StarsError } from "@/lib/stars";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; mirrorId: string }> };

export async function DELETE(_req: Request, { params }: Params) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonFail({ error: "UNAUTHENTICATED" }, 401)
  );
  if (session instanceof Response) return session;

  const { id, mirrorId } = await params;
  const sourceId = Number(id);
  const mid = Number(mirrorId);
  if (!Number.isInteger(sourceId) || sourceId <= 0) return jsonFail({ error: "INVALID_ID" }, 400);
  if (!Number.isInteger(mid) || mid <= 0) return jsonFail({ error: "INVALID_ID" }, 400);

  const rl = checkRateLimit(session.address);
  if (!rl.ok) {
    return jsonFail(
      { error: "RATE_LIMITED", message: `操作过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      429
    );
  }

  try {
    const r = await removeSourceMirror(session.address, {
      sourceId,
      mirrorId: mid,
      admin: isAdmin(session.address),
    });
    return jsonOk({ ok: true, removed: r, refunded: 0 });
  } catch (err) {
    if (err instanceof StarsError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
