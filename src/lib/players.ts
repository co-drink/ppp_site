// 播放器数据层（服务端）：players / player_votes。
//
// Kevin 裁定（2026-12-06）三条红线：
//   1. **播放器由社区提交**，提交信息必须含 GitHub 仓库地址；卡片的下载地址**派生**
//      = repoUrl + PLAYER_RELEASES_PATH（`/releases`），不落库、不存死链。
//   2. **热度是三态投票**（加热 +1 / 冷却 -1 / 未选择 = 无行），不涉 FUEL 账本：
//      不扣余额、不写 star_ledger、不碰 trust_weight。媒体源的 FUEL 质押链路与此无关。
//   3. 镜像入口只由环境变量 `PLAYER_MIRROR_PREFIX` 决定（空串 = 不给镜像入口），
//      **绝不把任何第三方加速域名硬编码进代码或文案**。
//
// 错误码风格与 `src/lib/stars.ts` 一致：自定义 Error 子类（code + HTTP status + extra）。
import { query, queryOne, withTransaction } from "./db";

/** 卡片下载地址的固定后缀：`repoUrl + PLAYER_RELEASES_PATH`。 */
export const PLAYER_RELEASES_PATH = "/releases";

/**
 * 镜像前缀（可选）：**空串 = 不给镜像入口**（默认）。
 * 只从环境变量读，代码/文案里不写死任何第三方加速域名。
 */
export const PLAYER_MIRROR_PREFIX = process.env.PLAYER_MIRROR_PREFIX ?? "";

/** 卡片下载地址 = 仓库地址 + `/releases`（派生，不存死链）。 */
export function playerDownloadUrl(repoUrl: string): string {
  return repoUrl + PLAYER_RELEASES_PATH;
}

/** 有镜像前缀 → `前缀 + 原地址`；无前缀 → `null`（调用方据此不渲染镜像入口）。 */
export function playerMirrorUrl(url: string): string | null {
  return PLAYER_MIRROR_PREFIX ? PLAYER_MIRROR_PREFIX + url : null;
}

// ── 业务错误（风格同 StarsError：code 给前端做机器判断，status 是 HTTP 状态码）。──
export class PlayersError extends Error {
  readonly code: string;
  readonly status: number;
  readonly extra: Record<string, unknown>;
  constructor(code: string, status: number, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.name = "PlayersError";
    this.code = code;
    this.status = status;
    this.extra = extra;
  }
}

// ── GitHub 仓库地址规范化 ──────────────────────────────────────────────

export type GithubRepo = { owner: string; repo: string; url: string };

/** `INVALID_REPO` 的统一中文提示（接口与校验共用一处文案）。 */
export const INVALID_REPO_MESSAGE =
  "仓库地址必须是 https://github.com/<owner>/<repo> 形式（只接受 https，可带尾斜杠或 .git 结尾，不能带账号/密码/端口）";

const OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}[A-Za-z0-9])?$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;

/**
 * 只接受 `https://github.com/<owner>/<repo>`（允许尾斜杠 / `.git` 结尾）；
 * 拒绝其它主机（gitlab/gitee/…）、拒绝 http / ssh / git:// 等非 https、
 * 拒绝带账号密码与端口（含显式 `:443`）、拒绝子路径 / 查询串 / 片段。
 * 返回规范化地址（去尾斜杠、去 `.git`、小写主机）；不合法返回 `null`。
 */
export function normalizeGithubRepo(input: unknown): GithubRepo | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw) return null;
  // 非 https（http、ssh、git://…）与任何显式端口（含 :443）先挡掉。
  if (!/^https:\/\/[^/?#]+/i.test(raw)) return null;
  if (/^https:\/\/[^/?#]*:\d+/i.test(raw)) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (u.username || u.password || u.port) return null;
  if (u.hostname.toLowerCase() !== "github.com") return null;
  if (u.search || u.hash) return null;
  const parts = u.pathname.split("/").filter((s) => s.length > 0);
  if (parts.length !== 2) return null;
  const owner = parts[0];
  let repo = parts[1];
  if (repo.endsWith(".git")) repo = repo.slice(0, -4);
  if (!OWNER_RE.test(owner) || !REPO_RE.test(repo)) return null;
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

// ── 列表 / 计数 ────────────────────────────────────────────────────────

/** 我的三态：`heat` / `cool` / `null`（未选择 = 无行）。 */
export type PlayerVoteState = "heat" | "cool" | null;
export type PlayerVoteChoice = "heat" | "cool" | "cancel";

export type PlayerCounts = { heat: number; cool: number; mine: PlayerVoteState };

export type PlayerListItem = PlayerCounts & {
  id: number;
  slug: string;
  name: string;
  platforms: string[];
  repoUrl: string;
  version: string | null;
  status: string;
  submittedByAddress: string | null;
  createdAt: Date;
  /** 派生下载地址 = `repoUrl + '/releases'`（不落库）。 */
  downloadUrl: string;
  /** 镜像地址：`PLAYER_MIRROR_PREFIX` 为空 = `null`（不给镜像入口）。 */
  mirrorUrl: string | null;
};

type PlayerRow = {
  id: number;
  slug: string;
  name: string;
  platforms: string[];
  repo_url: string;
  version: string | null;
  status: string;
  submitted_by_address: string | null;
  created_at: Date;
  heat: number;
  cool: number;
  mine_vote: number | null;
};

/** 一条 SQL 拿齐列表 + 聚合计数 + 我的票（left join lateral，无 N+1）。 */
const PLAYER_SELECT = `select p.id, p.slug, p.name, p.platforms, p.repo_url, p.version, p.status,
         p.submitted_by_address, p.created_at,
         v.heat, v.cool, m.vote as mine_vote
    from players p
    left join lateral (
      select count(*) filter (where vote = 1)::int as heat,
             count(*) filter (where vote = -1)::int as cool
        from player_votes where player_id = p.id
    ) v on true
    left join player_votes m on m.player_id = p.id and m.address = $1`;

function voteState(mineVote: number | null): PlayerVoteState {
  if (mineVote === 1) return "heat";
  if (mineVote === -1) return "cool";
  return null;
}

function toPlayerItem(r: PlayerRow): PlayerListItem {
  const downloadUrl = playerDownloadUrl(r.repo_url);
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    platforms: r.platforms ?? [],
    repoUrl: r.repo_url,
    version: r.version,
    status: r.status,
    submittedByAddress: r.submitted_by_address,
    createdAt: r.created_at,
    heat: Number(r.heat ?? 0),
    cool: Number(r.cool ?? 0),
    mine: voteState(r.mine_vote),
    downloadUrl,
    mirrorUrl: playerMirrorUrl(downloadUrl),
  };
}

/**
 * active 播放器 + 聚合计数 `{heat, cool}` +（传 address 时）`mine`。
 * 单条 SQL 完成（聚合用 lateral 子查询，按票差降序）；`address` 为空/未登录传 null。
 */
export async function listPlayers(address?: string | null): Promise<PlayerListItem[]> {
  const rows = await query<PlayerRow>(
    `${PLAYER_SELECT}
      where p.status = 'active'
      order by (v.heat - v.cool) desc, p.created_at desc, p.id asc`,
    [address ? address.trim().toLowerCase() : null]
  );
  return rows.map(toPlayerItem);
}

/** 单个播放器的最新计数（含 mine）；不存在抛 404 PLAYER_NOT_FOUND。 */
async function readCounts(
  tx: { query: typeof query },
  address: string,
  playerId: number
): Promise<PlayerCounts> {
  const rows = await tx.query<{ heat: number; cool: number; mine_vote: number | null }>(
    `select coalesce(v.heat, 0) as heat, coalesce(v.cool, 0) as cool, m.vote as mine_vote
       from players p
       left join lateral (
         select count(*) filter (where vote = 1)::int as heat,
                count(*) filter (where vote = -1)::int as cool
           from player_votes where player_id = p.id
       ) v on true
       left join player_votes m on m.player_id = p.id and m.address = $2
      where p.id = $1`,
    [playerId, address]
  );
  const row = rows[0];
  if (!row) throw new PlayersError("PLAYER_NOT_FOUND", 404, "播放器不存在");
  return {
    heat: Number(row.heat ?? 0),
    cool: Number(row.cool ?? 0),
    mine: voteState(row.mine_vote),
  };
}

// ── 三态投票 ───────────────────────────────────────────────────────────

/**
 * 投票（**只写 player_votes**，不扣余额、不写 star_ledger、不碰 trust_weight）：
 *   · 同一选项再点 → 删行（回「未选择」）；
 *   · 切另一选项 → update 同一行；
 *   · 无行 → insert。
 * 单条 CTE 语句（DELETE + INSERT … ON CONFLICT 在同一快照下执行）+ 同事务回读计数：
 * 主键 (address, player_id) 兜底，并发下不产生重复行。
 */
export async function setPlayerVote(
  address: string,
  playerId: number,
  vote: PlayerVoteChoice
): Promise<PlayerCounts> {
  if (!Number.isInteger(playerId) || playerId <= 0) {
    throw new PlayersError("INVALID_ID", 400, "播放器 id 必须是正整数");
  }
  let target: number | null;
  if (vote === "heat") target = 1;
  else if (vote === "cool") target = -1;
  else if (vote === "cancel") target = null;
  else throw new PlayersError("INVALID_VOTE", 400, "vote 必须是 heat / cool / cancel");

  const addr = address.trim().toLowerCase();
  try {
    return await withTransaction(async (tx) => {
      await tx.query(
        `with existing as (
            select vote from player_votes where address = $1 and player_id = $2
          ),
          removed as (
            delete from player_votes
             where address = $1 and player_id = $2
               and ($3::smallint is null
                    or exists (select 1 from existing where vote = $3::smallint))
            returning 1
          ),
          written as (
            insert into player_votes as pv (address, player_id, vote, updated_at)
            select $1, $2, $3::smallint, now()
             where $3::smallint is not null
               and not exists (select 1 from existing where vote = $3::smallint)
            on conflict (address, player_id)
               do update set vote = excluded.vote, updated_at = now()
            returning 1
          )
          select (select count(*) from removed) as removed,
                 (select count(*) from written) as written`,
        [addr, playerId, target]
      );
      return await readCounts(tx, addr, playerId);
    });
  } catch (err) {
    const code = (err as { code?: string } | null)?.code;
    if (code === "23503") throw new PlayersError("PLAYER_NOT_FOUND", 404, "播放器不存在");
    if (code === "23505" || code === "40P01" || code === "40001") {
      throw new PlayersError("VOTE_CONFLICT", 409, "并发冲突，请重试");
    }
    throw err;
  }
}

// ── 提交（社区提交播放器）───────────────────────────────────────────────

export type SubmitPlayerInput = {
  /** 提交者钱包地址（会话地址）。 */
  address: string;
  name: string;
  /** 原始仓库地址；内部用 `normalizeGithubRepo` 复验。 */
  repoUrl: string;
  platforms?: unknown;
  version?: unknown;
};

/** 按 `repo_url` 查重（大小写不敏感）；任何 status 都算重。 */
export async function findPlayerByRepo(
  repoUrl: string
): Promise<{ id: number; slug: string; name: string } | null> {
  return queryOne<{ id: number; slug: string; name: string }>(
    "select id, slug, name from players where lower(repo_url) = lower($1) limit 1",
    [repoUrl]
  );
}

/** slug：名称小写 → 非字母数字（含中文保留）折成 `-`；空则回退仓库名。 */
function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function normalizePlatforms(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new PlayersError("INVALID_PLATFORMS", 400, "platforms 必须是字符串数组");
  }
  const out: string[] = [];
  for (const item of raw) {
    const s = typeof item === "string" ? item.trim() : "";
    if (!s || s.length > 40) {
      throw new PlayersError("INVALID_PLATFORMS", 400, "platforms 每项不能为空且不超过 40 字");
    }
    if (!out.includes(s)) out.push(s);
  }
  if (out.length > 12) {
    throw new PlayersError("INVALID_PLATFORMS", 400, "platforms 最多 12 项");
  }
  return out;
}

function normalizeVersion(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string") {
    throw new PlayersError("INVALID_VERSION", 400, "version 必须是字符串");
  }
  const s = raw.trim();
  if (!s || s.length > 40) {
    throw new PlayersError("INVALID_VERSION", 400, "version 不超过 40 字");
  }
  return s;
}

/**
 * 插入新播放器（status='active'）。
 * 查重：`uq_players_repo`（lower(repo_url)）冲突 → 409 `DUPLICATE_PLAYER`；
 * slug 冲突同样按「已存在」返回。GitHub 公开性 / Release 校验在**调用方入库前**做
 * （见 `verifyGithubRepo` 与 `POST /api/players`）。
 */
export async function submitPlayer(input: SubmitPlayerInput): Promise<PlayerListItem> {
  const repo = normalizeGithubRepo(input.repoUrl);
  if (!repo) throw new PlayersError("INVALID_REPO", 400, INVALID_REPO_MESSAGE, { field: "repoUrl" });

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 80) {
    throw new PlayersError("INVALID_NAME", 400, "名称必填且不超过 80 字", { field: "name" });
  }
  const platforms = normalizePlatforms(input.platforms);
  const version = normalizeVersion(input.version);
  const slug = slugify(name) || slugify(repo.repo);
  if (!slug) throw new PlayersError("INVALID_NAME", 400, "名称无法生成 slug", { field: "name" });

  const dupRepo = await findPlayerByRepo(repo.url);
  if (dupRepo) {
    throw new PlayersError("DUPLICATE_PLAYER", 409, "该仓库的播放器已存在", {
      field: "repoUrl",
      existingId: dupRepo.id,
      existingName: dupRepo.name,
    });
  }
  const dupSlug = await queryOne<{ id: number }>("select id from players where slug = $1 limit 1", [
    slug,
  ]);
  if (dupSlug) {
    throw new PlayersError("DUPLICATE_PLAYER", 409, "同名播放器已存在", {
      field: "slug",
      existingId: dupSlug.id,
    });
  }

  try {
    const rows = await query<PlayerRow>(
      `insert into players (slug, name, platforms, repo_url, version, status, submitted_by_address)
       values ($1, $2, $3::text[], $4, $5, 'active', $6)
       returning id, slug, name, platforms, repo_url, version, status, submitted_by_address,
                 created_at, 0 as heat, 0 as cool, null::int as mine_vote`,
      [slug, name, platforms, repo.url, version, input.address.trim().toLowerCase()]
    );
    return toPlayerItem(rows[0]);
  } catch (err) {
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.code === "23505") {
      const isRepo = (e.constraint ?? "").includes("repo");
      throw new PlayersError("DUPLICATE_PLAYER", 409, isRepo ? "该仓库的播放器已存在" : "同名播放器已存在", {
        field: isRepo ? "repoUrl" : "slug",
      });
    }
    throw err;
  }
}

// ── GitHub 公开性校验（提交入库前，服务端发起）───────────────────────────

export type GithubCheckCode =
  | "REPO_NOT_FOUND"
  | "REPO_NOT_PUBLIC"
  | "NO_RELEASES"
  | "GITHUB_UNAVAILABLE";

export type GithubCheckResult = { ok: true } | { ok: false; code: GithubCheckCode; message: string };

const GITHUB_API = "https://api.github.com";
const GITHUB_TIMEOUT_MS = 5000;
const GITHUB_USER_AGENT = "ppp-site-player-submit/1.0";

/** 未授权请求 GitHub API；网络错 / 超时 / 非 2xx 一律返回 `ok:false`（**不抛 500 掩盖**）。 */
async function githubGet(
  path: string
): Promise<{ ok: true; status: number; body: unknown } | { ok: false }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), GITHUB_TIMEOUT_MS);
  try {
    const res = await fetch(`${GITHUB_API}${path}`, {
      method: "GET",
      headers: { "User-Agent": GITHUB_USER_AGENT, Accept: "application/vnd.github+json" },
      signal: ctrl.signal,
      cache: "no-store",
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) return { ok: true, status: res.status, body: null };
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { ok: true, status: res.status, body };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 提交入库前校验：
 *   1. `GET /repos/<owner>/<repo>`（未授权）：网络错 → `GITHUB_UNAVAILABLE`（503）；
 *      404 → `REPO_NOT_FOUND`；`private !== false` → `REPO_NOT_PUBLIC`；
 *   2. `GET /repos/<owner>/<repo>/releases` 至少一条 → 否则 `NO_RELEASES`。
 * 每次请求带 `User-Agent` 与 5s 超时。
 */
export async function verifyGithubRepo(owner: string, repo: string): Promise<GithubCheckResult> {
  const repoPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const info = await githubGet(repoPath);
  if (!info.ok) {
    return { ok: false, code: "GITHUB_UNAVAILABLE", message: "GitHub 暂时不可用，请稍后再试" };
  }
  if (info.status === 404) {
    return { ok: false, code: "REPO_NOT_FOUND", message: "GitHub 上查不到该仓库（不存在或未公开）" };
  }
  if (info.status !== 200) {
    return { ok: false, code: "GITHUB_UNAVAILABLE", message: "GitHub 暂时不可用，请稍后再试" };
  }
  const meta = info.body as { private?: unknown } | null;
  if (!meta || meta.private !== false) {
    return { ok: false, code: "REPO_NOT_PUBLIC", message: "仓库必须是公开仓库" };
  }

  const releases = await githubGet(`${repoPath}/releases?per_page=1`);
  if (!releases.ok || releases.status !== 200) {
    return { ok: false, code: "GITHUB_UNAVAILABLE", message: "GitHub 暂时不可用，请稍后再试" };
  }
  if (!Array.isArray(releases.body) || releases.body.length === 0) {
    return { ok: false, code: "NO_RELEASES", message: "仓库还没有任何 Release（至少需要一条）" };
  }
  return { ok: true };
}
