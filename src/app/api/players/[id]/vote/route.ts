// POST /api/players/[id]/vote { vote: 'heat' | 'cool' | 'cancel' }
// 三态投票：加热 +1 / 冷却 -1 / 未选择（cancel = 删行）。**不涉 FUEL 账本**
// （不扣余额、不写 star_ledger、不碰 trust_weight）。
import { PlayersError, setPlayerVote } from "@/lib/players";
import { requireSession } from "@/lib/session";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonFail({ error: "UNAUTHENTICATED" }, 401)
  );
  if (session instanceof Response) return session;

  const { id } = await params;
  const playerId = Number(id);
  if (!Number.isInteger(playerId) || playerId <= 0) {
    return jsonFail({ error: "INVALID_ID", message: "播放器 id 必须是正整数" }, 400);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonFail({ error: "BAD_JSON" }, 400);
  }
  const vote = (body as { vote?: unknown } | null)?.vote;
  if (vote !== "heat" && vote !== "cool" && vote !== "cancel") {
    return jsonFail({ error: "INVALID_VOTE", message: "vote 必须是 heat / cool / cancel" }, 400);
  }

  try {
    const counts = await setPlayerVote(session.address, playerId, vote);
    return jsonOk({ ok: true, playerId, ...counts });
  } catch (err) {
    if (err instanceof PlayersError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
