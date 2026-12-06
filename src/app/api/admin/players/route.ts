import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { jsonError, jsonFail, jsonOk } from "@/lib/validate";
import {
  findPlayerByRepo,
  INVALID_REPO_MESSAGE,
  normalizeGithubRepo,
  PlayersError,
  submitPlayer,
  verifyGithubRepo,
} from "@/lib/players";
import { listAllPlayers } from "@/lib/admin-player";

export const dynamic = "force-dynamic";

/** ADMIN_ADDRESSES 为空 ⇒ isAdmin 恒 false ⇒ 所有 admin 接口一律 403（页面 /admin 则 404）。 */
async function requireAdmin(): Promise<{ address: string } | { error: Response }> {
  const session = await getSession();
  if (!session) return { error: jsonError("未登录", 401) };
  if (!isAdmin(session.address)) return { error: jsonError("无权访问", 403) };
  return { address: session.address };
}

/** 播放器业务错误 → `{ error: <code>, message: <中文> }`（码沿用 players.ts，与社区提交同口径）。 */
function playersErrorResponse(err: unknown): Response {
  if (err instanceof PlayersError) {
    return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
  }
  return jsonError("数据库不可用", 500);
}

/** GET /api/admin/players — 管理员视角：全部播放器（含 hidden），created_at desc。 */
export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  try {
    const players = await listAllPlayers();
    return jsonOk({ ok: true, players });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/**
 * POST /api/admin/players { name, repoUrl, platforms?, version? }
 * 管理员直录一个 **active** 播放器（跳过社区 24h 提交配额）。
 * 复用 `players.ts`：规范化仓库 → 查重 → GitHub 公开性 + Release 校验 → 建档。
 * 下载地址不落库（`repoUrl + '/releases'` 派生）。
 */
export async function POST(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }
  const input = (body ?? {}) as Record<string, unknown>;

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) return jsonError("名称必填且不超过 80 字", 400);

  const repo = normalizeGithubRepo(input.repoUrl);
  if (!repo) return jsonError(INVALID_REPO_MESSAGE, 400);

  const rl = checkRateLimit(guard.address);
  if (!rl.ok) {
    return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  // 查重最前：重复不消耗配额、也不发 GitHub 请求。
  try {
    const dup = await findPlayerByRepo(repo.url);
    if (dup) {
      return jsonFail(
        {
          error: "DUPLICATE_PLAYER",
          message: "该仓库的播放器已存在",
          existingId: dup.id,
          existingName: dup.name,
        },
        409
      );
    }
  } catch {
    return jsonError("数据库不可用", 500);
  }

  // 公开仓库 + 至少一条 Release（网络错/超时 = GITHUB_UNAVAILABLE，不掩盖成 500）。
  const check = await verifyGithubRepo(repo.owner, repo.repo);
  if (!check.ok) {
    const httpStatus =
      check.code === "REPO_NOT_FOUND"
        ? 404
        : check.code === "REPO_NOT_PUBLIC"
          ? 403
          : check.code === "NO_RELEASES"
            ? 422
            : 503;
    return jsonFail({ error: check.code, message: check.message }, httpStatus);
  }

  try {
    const player = await submitPlayer({
      address: guard.address,
      name,
      repoUrl: repo.url,
      platforms: input.platforms,
      version: input.version,
    });
    return jsonOk({ ok: true, player }, 201);
  } catch (err) {
    return playersErrorResponse(err);
  }
}
