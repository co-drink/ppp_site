// POST /api/sources/[id]/unstake {amount} —— 撤回该源上的质押（回到可用余额，Star 不消耗）。
import { requireSession } from "@/lib/session";
import { parseAmount, unstakeStars, StarsError } from "@/lib/stars";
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
  const amount = parseAmount((body as { amount?: unknown })?.amount);
  if (!amount.ok) return jsonFail({ error: "INVALID_AMOUNT", message: amount.error }, 400);

  try {
    const r = await unstakeStars(session.address, sourceId, amount.value);
    return jsonOk({
      ok: true,
      sourceId,
      amount: Number(amount.value),
      available: r.available,
      staked: r.staked,
      trustWeight: r.trustWeight,
    });
  } catch (err) {
    if (err instanceof StarsError) return jsonFail({ error: err.code, ...err.extra }, err.status);
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
