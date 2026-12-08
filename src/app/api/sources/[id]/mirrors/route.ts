// POST /api/sources/[id]/mirrors {url} —— 给某个源加一条备用地址（阶段 A：只有数据层 + 扣费）。
//
// 权限：提交者本人（`sources.submitted_by_address`）或管理员，否则 403。
// 计费：第 n 条 = fib(n+1) FUEL（1,2,3,5,8,13…），余额不足 400 且**不落任何行**。
// 幂等：`star_ledger.ref = mirror:<sourceId>:<position>`；重复扣费由唯一索引拦下。
import { requireSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { addSourceMirror, listSourceMirrors } from "@/lib/source-mirrors";
import { mirrorFee } from "@/lib/fuel";
import { StarsError } from "@/lib/stars";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/** GET /api/sources/[id]/mirrors —— 公开读：该源的有效备用地址（按 position 升序）。 */
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const sourceId = Number(id);
  if (!Number.isInteger(sourceId) || sourceId <= 0) return jsonFail({ error: "INVALID_ID" }, 400);
  try {
    return jsonOk({ sourceId, mirrors: await listSourceMirrors(sourceId) });
  } catch {
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}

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
  const url = (body as { url?: unknown })?.url;

  const rl = checkRateLimit(session.address);
  if (!rl.ok) {
    return jsonFail(
      { error: "RATE_LIMITED", message: `写入过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      429
    );
  }

  try {
    const r = await addSourceMirror(session.address, {
      sourceId,
      url: typeof url === "string" ? url : "",
      admin: isAdmin(session.address),
    });
    return jsonOk({ ok: true, nextFee: mirrorFee(r.position + 1), ...r }, 201);
  } catch (err) {
    if (err instanceof StarsError) {
      // message 必须回给前端：模态框要把「哈希不符 / 抓取失败 / 余额不足」这类原因显示在原位，
      // 只回错误码会让用户看到一句无信息的「添加失败」。
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
