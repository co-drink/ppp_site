// GET  /api/players        —— 公开：active 播放器 + 计数 +（登录时）我的三态投票。
// POST /api/players        —— 钱包登录用户社区提交播放器（必须带 GitHub 仓库地址）。
import {
  findPlayerByRepo,
  INVALID_REPO_MESSAGE,
  listPlayers,
  normalizeGithubRepo,
  PlayersError,
  submitPlayer,
  verifyGithubRepo,
} from "@/lib/players";
import { checkSubmitLimit } from "@/lib/ratelimit";
import { getSessionAddress, requireSession } from "@/lib/session";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** GET /api/players — 公开读；登录地址只用来算 `mine`（未登录 mine 恒为 null）。 */
export async function GET() {
  try {
    const address = await getSessionAddress();
    const players = await listPlayers(address);
    return jsonOk({ players });
  } catch (err) {
    if (err instanceof PlayersError) return jsonFail({ error: err.code, message: err.message }, err.status);
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}

/**
 * POST /api/players { name, repoUrl, platforms?, version? } — 社区提交播放器。
 * 顺序与 `/api/sources` 一致：校验 → 查重（重复不消耗配额、不发外网请求）→ 24h 限流
 * （同地址 24 小时最多 3 次）→ GitHub 仓库公开性 + Release 校验 → 入库（status=active）。
 * 下载地址**不入库**：卡片用 `repoUrl + '/releases'` 派生。
 */
export async function POST(req: Request) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonFail({ error: "UNAUTHENTICATED" }, 401)
  );
  if (session instanceof Response) return session;
  const address = session.address;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonFail({ error: "BAD_JSON" }, 400);
  }
  const input = (body ?? {}) as Record<string, unknown>;

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) {
    return jsonFail({ error: "INVALID_NAME", message: "名称必填且不超过 80 字" }, 400);
  }
  const repo = normalizeGithubRepo(input.repoUrl);
  if (!repo) {
    return jsonFail({ error: "INVALID_REPO", message: INVALID_REPO_MESSAGE }, 400);
  }

  // 查重放最前：重复提交不消耗配额、也不发 GitHub 请求。
  try {
    const dup = await findPlayerByRepo(repo.url);
    if (dup) {
      return jsonFail(
        { error: "DUPLICATE_PLAYER", message: "该仓库的播放器已存在", existingId: dup.id, existingName: dup.name },
        409
      );
    }
  } catch {
    return jsonFail({ error: "DB_ERROR" }, 500);
  }

  // 24h 限流：同地址 24 小时最多 3 次提交（复用 sources 的 checkSubmitLimit）。
  const submit = checkSubmitLimit(address);
  if (!submit.ok) {
    return jsonFail(
      {
        error: "RATE_LIMITED",
        message: `24 小时内最多提交 3 个播放器，请 ${submit.retryAfterSec} 秒后再试`,
        retryAfterSec: submit.retryAfterSec,
      },
      429
    );
  }

  // 入库前校验仓库真实存在且公开 + 至少一条 Release（网络错/超时 = GITHUB_UNAVAILABLE，不掩盖成 500）。
  const check = await verifyGithubRepo(repo.owner, repo.repo);
  if (!check.ok) {
    const status =
      check.code === "REPO_NOT_FOUND" ? 404 : check.code === "REPO_NOT_PUBLIC" ? 403 : check.code === "NO_RELEASES" ? 422 : 503;
    return jsonFail({ error: check.code, message: check.message }, status);
  }

  try {
    const player = await submitPlayer({
      address,
      name,
      repoUrl: repo.url,
      platforms: input.platforms,
      version: input.version,
    });
    return jsonOk({ ok: true, player, message: "已提交并直接上线" }, 201);
  } catch (err) {
    if (err instanceof PlayersError) {
      return jsonFail({ error: err.code, message: err.message, ...err.extra }, err.status);
    }
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
