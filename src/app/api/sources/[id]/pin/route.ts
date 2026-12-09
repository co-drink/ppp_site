// POST   /api/sources/[id]/pin { rate } —— 设/改 PIN（发布者本人或管理员）
// DELETE /api/sources/[id]/pin          —— 取消 PIN（同上权限）
//
// PIN = 持续以 `rate` FUEL/天 消耗该源燃料账户；账户烧空后 PIN 自动失效（服务端惰性结算）。
import { requireSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { setPin, clearPin } from "@/lib/source-fuel";
import { StarsError } from "@/lib/stars";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function gate(idRaw: string) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonFail({ error: "UNAUTHENTICATED" }, 401)
  );
  if (session instanceof Response) return { error: session } as const;
  const sourceId = Number(idRaw);
  if (!Number.isInteger(sourceId) || sourceId <= 0) {
    return { error: jsonFail({ error: "INVALID_ID" }, 400) } as const;
  }
  const rl = checkRateLimit(session.address);
  if (!rl.ok) {
    return {
      error: jsonFail(
        { error: "RATE_LIMITED", message: `操作过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
        429
      ),
    } as const;
  }
  return { session, sourceId } as const;
}

export async function POST(req: Request, { params }: Params) {
  const g = await gate((await params).id);
  if ("error" in g) return g.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonFail({ error: "BAD_JSON" }, 400);
  }
  const rate = Number((body as { rate?: unknown } | null)?.rate);

  try {
    const state = await setPin(g.session.address, {
      sourceId: g.sourceId,
      rate,
      admin: isAdmin(g.session.address),
    });
    return jsonOk({ ok: true, sourceId: g.sourceId, ...state });
  } catch (err) {
    if (err instanceof StarsError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}

export async function DELETE(_req: Request, { params }: Params) {
  const g = await gate((await params).id);
  if ("error" in g) return g.error;
  try {
    const state = await clearPin(g.session.address, {
      sourceId: g.sourceId,
      admin: isAdmin(g.session.address),
    });
    return jsonOk({ ok: true, sourceId: g.sourceId, ...state });
  } catch (err) {
    if (err instanceof StarsError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
