import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { jsonError, jsonFail, jsonOk } from "@/lib/validate";
import { PlayersError } from "@/lib/players";
import { updatePlayerByAdmin } from "@/lib/admin-player";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

/**
 * PATCH /api/admin/players/[id] — { name?, repoUrl?, platforms?, version?, status? }
 *
 * `repoUrl` 变化 ⇒ `normalizeGithubRepo` + `verifyGithubRepo`（不通过按具体码拒绝），
 * 并重算 slug（`<owner>-<repo>`，冲突依次加 `-2` … `-5`）；`status` 只收 `active | hidden`。
 * 下载地址仍由 `playerDownloadUrl()` 派生，不写库。
 */
export async function PATCH(req: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return jsonError("未登录", 401);
  if (!isAdmin(session.address)) return jsonError("无权访问", 403);

  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) return jsonError("非法 id", 400);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }

  const rl = checkRateLimit(session.address);
  if (!rl.ok) {
    return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  try {
    const player = await updatePlayerByAdmin(n, (body ?? {}) as Record<string, unknown>);
    return jsonOk({ ok: true, player });
  } catch (err) {
    if (err instanceof PlayersError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonError("更新失败", 500);
  }
}
