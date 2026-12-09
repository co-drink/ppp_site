// POST /api/sources/[id]/fuel { amount } —— 给媒体源添加燃料（从自己余额划转，不退）。
//
// 权限：任何已登录用户（Kevin 2026-12-09 ③）。
// 语义：用户余额 -amount，该源燃料账户 +amount；不退。
import { requireSession } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { addFuel } from "@/lib/source-fuel";
import { StarsError } from "@/lib/stars";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonFail({ error: "UNAUTHENTICATED" }, 401)
  );
  if (session instanceof Response) return session;

  const { id } = await params;
  const sourceId = Number(id);
  if (!Number.isInteger(sourceId) || sourceId <= 0) return jsonFail({ error: "INVALID_ID" }, 400);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonFail({ error: "BAD_JSON" }, 400);
  }
  const amount = Number((body as { amount?: unknown } | null)?.amount);

  const rl = checkRateLimit(session.address);
  if (!rl.ok) {
    return jsonFail(
      { error: "RATE_LIMITED", message: `操作过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      429
    );
  }

  try {
    const r = await addFuel(session.address, { sourceId, amount });
    return jsonOk({ ok: true, sourceId, paid: r.paid, userBalance: r.userBalance, ...r.state }, 201);
  } catch (err) {
    if (err instanceof StarsError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
