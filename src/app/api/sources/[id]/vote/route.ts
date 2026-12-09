// POST /api/sources/[id]/vote { vote: 'up' | 'down' | 'cancel' }
// 媒体源三态投票（点赞 / 点踩 / 取消），与播放器一致：**不涉 FUEL 账本**。
import { requireSession } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { setSourceVote, type SourceVoteChoice } from "@/lib/source-votes";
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
  const vote = (body as { vote?: unknown } | null)?.vote;
  if (vote !== "up" && vote !== "down" && vote !== "cancel") {
    return jsonFail({ error: "INVALID_VOTE", message: "vote 必须是 up / down / cancel" }, 400);
  }

  const rl = checkRateLimit(session.address);
  if (!rl.ok) {
    return jsonFail(
      { error: "RATE_LIMITED", message: `操作过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      429
    );
  }

  try {
    const counts = await setSourceVote(session.address, sourceId, vote as SourceVoteChoice);
    return jsonOk({ ok: true, sourceId, ...counts });
  } catch (err) {
    if (err instanceof StarsError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
