/**
 * 管理员播放器接口的数据层（**仅服务端 lib**）：
 *   · `listAllPlayers()`          —— `GET /api/admin/players`：全部 status（含 hidden），created_at desc；
 *   · `updatePlayerByAdmin()`     —— `PATCH /api/admin/players/[id]`：管理员编辑并重新发布。
 *
 * 红线（沿用 `@/lib/players` 的裁定）：
 *   1. 下载地址**派生** = `repoUrl + '/releases'`（`playerDownloadUrl`），**绝不落库**；
 *   2. 不碰 `player_votes` / FUEL 账本 / `trust_weight`；
 *   3. 仓库地址变化必须 `normalizeGithubRepo` + `verifyGithubRepo`（公开 + 至少一条 Release）
 *      通过后才落库，否则按具体错误码拒绝；
 *   4. slug 语义：仓库变化 ⇒ 按 `<owner>-<repo>`（小写、非字母数字折成 `-`）重算，
 *      与现有行冲突则依次尝试 `-2` … `-5`（最多 5 次）。
 *
 * 错误统一用 `PlayersError`（code + HTTP status + 中文 message），与社区提交路径同一套码。
 */
import { query, queryOne } from "./db";
import {
  INVALID_REPO_MESSAGE,
  normalizeGithubRepo,
  playerDownloadUrl,
  PlayersError,
  verifyGithubRepo,
} from "./players";

export type AdminPlayerRow = {
  id: number;
  slug: string;
  name: string;
  platforms: string[];
  repo_url: string;
  version: string | null;
  status: string;
  submitted_by_address: string | null;
  created_at: Date;
};

export type AdminPlayerItem = AdminPlayerRow & {
  /** 派生下载地址（不落库）。 */
  downloadUrl: string;
};

const ADMIN_PLAYER_COLUMNS = `id, slug, name, platforms, repo_url, version, status, submitted_by_address, created_at`;

/** 表里 `status` 无 CHECK 约束（见 db/schema.sql）；线上语义只有这两值。 */
export const PLAYER_STATUSES = ["active", "hidden"] as const;
/** 平台白名单（大小写敏感，与前端展示一致）。 */
export const PLAYER_PLATFORMS = ["macOS", "Windows", "Linux", "Android", "iOS"] as const;

const NAME_MAX = 80;
const VERSION_MAX = 40;
const SLUG_MAX = 60;
const SLUG_ATTEMPTS = 5; // base + `-2` … `-5`

function toItem(row: AdminPlayerRow): AdminPlayerItem {
  return { ...row, platforms: row.platforms ?? [], downloadUrl: playerDownloadUrl(row.repo_url) };
}

function asText(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** 管理员视角：全部播放器（含 hidden），`created_at desc`。 */
export async function listAllPlayers(): Promise<AdminPlayerItem[]> {
  const rows = await query<AdminPlayerRow>(
    `select ${ADMIN_PLAYER_COLUMNS} from players order by created_at desc, id desc`
  );
  return rows.map(toItem);
}

/** `<owner>-<repo>`：小写；非字母数字折成 `-`；去首尾 `-`；截 60 字。空 → 抛 400。 */
function slugFromRepo(owner: string, repo: string): string {
  const slug = `${owner}-${repo}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
  if (!slug) throw new PlayersError("INVALID_REPO", 400, "仓库地址无法生成 slug");
  return slug;
}

/** 在 `id <> excludeId` 的行里找一个未占用的 slug：base、`-2` … `-5`（最多 5 次）。 */
async function pickUniqueSlug(base: string, excludeId: number): Promise<string> {
  for (let i = 0; i < SLUG_ATTEMPTS; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const taken = await queryOne<{ id: number }>(
      "select id from players where slug = $1 and id <> $2 limit 1",
      [candidate, excludeId]
    );
    if (!taken) return candidate;
  }
  throw new PlayersError("DUPLICATE_PLAYER", 409, "同名 slug 冲突，无法生成唯一 slug（已尝试 5 次）", {
    field: "slug",
  });
}

/** `platforms`：必须是数组；每项 ∈ 白名单；去重、保持顺序。 */
function normalizePlatforms(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new PlayersError("INVALID_PLATFORMS", 400, "platforms 必须是字符串数组", { field: "platforms" });
  }
  const allowed = new Set<string>(PLAYER_PLATFORMS);
  const out: string[] = [];
  for (const item of raw) {
    const s = typeof item === "string" ? item.trim() : "";
    if (!s) {
      throw new PlayersError("INVALID_PLATFORMS", 400, "platforms 每项不能为空", { field: "platforms" });
    }
    if (!allowed.has(s)) {
      throw new PlayersError(
        "INVALID_PLATFORMS",
        400,
        `platforms 只允许 ${PLAYER_PLATFORMS.join(" / ")}`,
        { field: "platforms" }
      );
    }
    if (!out.includes(s)) out.push(s);
  }
  return out;
}

/** `version`：字符串（trim 后 ≤40）；空串 / null = 清空。 */
function normalizeVersion(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") {
    throw new PlayersError("INVALID_VERSION", 400, "version 必须是字符串", { field: "version" });
  }
  const s = raw.trim();
  if (!s) return null;
  if (s.length > VERSION_MAX) {
    throw new PlayersError("INVALID_VERSION", 400, `version 不超过 ${VERSION_MAX} 字`, { field: "version" });
  }
  return s;
}

function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

/**
 * 管理员编辑一个播放器。`repoUrl` 变化 ⇒ 复验仓库 + 重算 slug（插 `-2` … `-5`）；
 * 其它字段按显式给出才写。返回更新后的整行（含派生 `downloadUrl`）。
 */
export async function updatePlayerByAdmin(
  id: number,
  body: Record<string, unknown>
): Promise<AdminPlayerItem> {
  const existing = await queryOne<AdminPlayerRow>(
    `select ${ADMIN_PLAYER_COLUMNS} from players where id = $1`,
    [id]
  );
  if (!existing) throw new PlayersError("PLAYER_NOT_FOUND", 404, "播放器不存在");

  // ── 校验（只校验显式给出的字段）──
  let name: string | undefined;
  if (has(body, "name")) {
    name = asText(body.name).trim();
    if (!name || name.length > NAME_MAX) {
      throw new PlayersError("INVALID_NAME", 400, `名称必填且不超过 ${NAME_MAX} 字`, { field: "name" });
    }
  }

  let platforms: string[] | undefined;
  if (has(body, "platforms")) platforms = normalizePlatforms(body.platforms);

  let version: string | null | undefined;
  if (has(body, "version")) version = normalizeVersion(body.version);

  let status: string | undefined;
  if (has(body, "status")) {
    const raw = asText(body.status).trim();
    if (!(PLAYER_STATUSES as readonly string[]).includes(raw)) {
      throw new PlayersError("INVALID_STATUS", 400, `status 只能是 ${PLAYER_STATUSES.join(" / ")}`, {
        field: "status",
      });
    }
    status = raw;
  }

  // ── 仓库：规范化 + 变化时查重 / 复验 / 重算 slug ──
  let repoUrl: string | undefined;
  let slug: string | undefined;
  if (has(body, "repoUrl")) {
    const repo = normalizeGithubRepo(body.repoUrl);
    if (!repo) {
      throw new PlayersError("INVALID_REPO", 400, INVALID_REPO_MESSAGE, { field: "repoUrl" });
    }
    if (repo.url.toLowerCase() !== existing.repo_url.toLowerCase()) {
      // ① 同仓库只能有一条（不消耗外网请求）
      const dup = await queryOne<{ id: number; slug: string; name: string }>(
        "select id, slug, name from players where lower(repo_url) = lower($1) and id <> $2 limit 1",
        [repo.url, id]
      );
      if (dup) {
        throw new PlayersError("DUPLICATE_PLAYER", 409, "该仓库的播放器已存在", {
          field: "repoUrl",
          existingId: dup.id,
          existingName: dup.name,
        });
      }
      // ② 公开仓库 + 至少一条 Release（网络错/超时 = GITHUB_UNAVAILABLE，不掩盖成 500）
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
        throw new PlayersError(check.code, httpStatus, check.message, { field: "repoUrl" });
      }
      // ③ slug 按仓库重算，冲突加后缀
      repoUrl = repo.url;
      slug = await pickUniqueSlug(slugFromRepo(repo.owner, repo.repo), id);
    }
  }

  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (column: string, value: unknown) => {
    sets.push(`${column} = $${vals.length + 1}`);
    vals.push(value);
  };
  if (name !== undefined) set("name", name);
  if (platforms !== undefined) set("platforms", platforms);
  if (version !== undefined) set("version", version);
  if (status !== undefined) set("status", status);
  if (repoUrl !== undefined) {
    set("repo_url", repoUrl);
    set("slug", slug as string);
  }

  if (sets.length === 0) return toItem(existing);

  try {
    const rows = await query<AdminPlayerRow>(
      `update players set ${sets.join(", ")} where id = $${vals.length + 1}
       returning ${ADMIN_PLAYER_COLUMNS}`,
      [...vals, id]
    );
    const row = rows[0];
    if (!row) throw new PlayersError("PLAYER_NOT_FOUND", 404, "播放器不存在");
    return toItem(row);
  } catch (err) {
    if (err instanceof PlayersError) throw err;
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.code === "23505") {
      const isRepo = (e.constraint ?? "").includes("repo");
      throw new PlayersError("DUPLICATE_PLAYER", 409, isRepo ? "该仓库的播放器已存在" : "同名 slug 冲突，请重试", {
        field: isRepo ? "repoUrl" : "slug",
      });
    }
    throw err;
  }
}
