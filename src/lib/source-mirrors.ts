// 源的备用地址（source_mirrors）—— 加域入口与并发/计费口径。
//
// 权限（Kevin 2026-12-09 裁定，取代早先「仅提交者本人或管理员」）：**任何已登录用户都可以加**。
//       理由：站内多数源本来就是匿名提交（`submitted_by_address` 为 NULL 或零地址），
//       按提交者判定会让这个功能对所有人都不存在。放开后靠两条守住安全：
//       ① 加域**实拉比对** `sources.sha256`，内容不一致直接拒（换不了内容、劫持不了源）；
//       ② 按斐波那契扣 FUEL，且**扣了不退** —— 刷域有成本。
// 计费：第 n 条（n = 现有条数 + 1）= `mirrorFee(n)` FUEL，见 `@/lib/fuel`；
//       扣费与插行在**同一事务**：余额/唯一键任一失败 → 整体 ROLLBACK。
// 幂等：`star_ledger.ref = 'mirror:<sourceId>:<position>'`（unique(kind, ref)）
//       + `unique(source_id, position)`，并发/重试都不可能重复扣。
// **扣了就扣**：删除备域不退费（本模块不提供删除，`deleted_at` 留给后一阶段软删）。
import { query, withTransaction } from "./db";
import { StarsError, type Tx } from "./stars";
import { chargeFee } from "./fuel-ledger";
import { mirrorFee } from "./fuel";
import { computeSourceSha256, buildSourceImportUriSafe, MAX_MIRRORS } from "./source-hash";

export type AddMirrorInput = {
  /** 站内源 id（`sources.id`，不是 `source_id` 稳定标识）。 */
  sourceId: number;
  url: string;
  /** 是否管理员（路由层用 isAdmin 判好传进来）。 */
  admin: boolean;
};

export type AddMirrorResult = {
  id: number;
  sourceId: number;
  url: string;
  position: number;
  feePaid: number;
  balance: number;
};

const URL_MAX = 500;

/** 备用地址格式：https:// 开头、≤500 字（与源原始地址同一硬线）。 */
export function validateMirrorUrl(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const url = typeof raw === "string" ? raw.trim() : "";
  if (!url) return { ok: false, error: "备用地址必填" };
  if (url.length > URL_MAX) return { ok: false, error: `备用地址不超过 ${URL_MAX} 字` };
  if (!/^https:\/\//.test(url)) return { ok: false, error: "备用地址必须以 https:// 开头" };
  return { ok: true, value: url };
}

async function requireSourceForMirror(tx: Tx, sourceId: number) {
  const rows = await tx.query<{
    id: number;
    url: string;
    sha256: string | null;
    rate: string | null;
    source_id: string;
    submitted_by_address: string | null;
  }>(
    "select id, url, sha256, rate, source_id, submitted_by_address from sources where id = $1",
    [sourceId]
  );
  if (rows.length === 0) throw new StarsError("SOURCE_NOT_FOUND", 404, "源不存在");
  return rows[0];
}

async function countMirrors(tx: Tx, sourceId: number): Promise<number> {
  const rows = await tx.query<{ n: number }>(
    "select count(*)::int as n from source_mirrors where source_id = $1 and deleted_at is null",
    [sourceId]
  );
  return Number(rows[0]?.n ?? 0);
}

/**
 * 给某个源加一条备用地址（单事务）：
 *   权限（提交者本人 / 管理员）→ 现有条数 → 价格 = mirrorFee(n+1) → 扣费 → 插入备域行。
 * 返回新行 id / position / 实付 / 扣后余额；余额不足抛 400、无权限 403、源不存在 404。
 */
export async function addSourceMirror(
  address: string,
  input: AddMirrorInput
): Promise<AddMirrorResult> {
  const addr = address.toLowerCase();
  const urlCheck = validateMirrorUrl(input.url);
  if (!urlCheck.ok) throw new StarsError("INVALID_MIRROR_URL", 400, urlCheck.error);
  const url = urlCheck.value;

  // 实拉校验（CR 硬要求：加域必须证明「同一份内容」）：**在事务外**做，别拿网络 IO 占着
  // DB 连接和行锁。computeSourceSha256 自带 SSRF 防护（https-only / IP 与内网段拒绝 /
  // DNS 全解析校验 / 8s 超时 / 体积上限），失败返回 null + reason，不抛。
  const probe = await computeSourceSha256(url, { maxBytes: 2 * 1024 * 1024 });

  try {
    return await withTransaction(async (tx) => {
      const source = await requireSourceForMirror(tx, input.sourceId);

      // 权限：任何已登录用户都可以加（Kevin 2026-12-09 裁定）。安全性由下面两道守：
      // 实拉哈希比对（换不了内容）+ 付费（刷域有成本）。

      // 无登记哈希 ⇒ 无法证明备用地址是同一份内容；且规范要求 `m` 必须与 `sha256` 同现，
      // 这种源也生成不出带 `m` 的地址。直接拒，不落库、不扣费。
      const registered = typeof source.sha256 === "string" ? source.sha256.trim().toLowerCase() : "";
      if (!/^[0-9a-f]{64}$/.test(registered)) {
        throw new StarsError(
          "MIRROR_UNVERIFIABLE",
          400,
          "该源没有登记内容哈希（sha256），无法校验备用地址，暂不支持添加"
        );
      }
      if (!probe.sha256) {
        throw new StarsError(
          "MIRROR_UNREACHABLE",
          400,
          `备用地址抓取失败：${probe.reason ?? "未知原因"}`
        );
      }
      if (probe.sha256.toLowerCase() !== registered) {
        throw new StarsError(
          "MIRROR_HASH_MISMATCH",
          400,
          `备用地址内容与主地址不一致（哈希不符）：主 ${registered.slice(0, 12)}… vs 备 ${probe.sha256.slice(0, 12)}…`
        );
      }

      const existing = await countMirrors(tx, input.sourceId);

      // 同一条备用地址不重复计费、不重复插入
      const dup = await tx.query<{ id: number }>(
        "select id from source_mirrors where source_id = $1 and url = $2 and deleted_at is null",
        [input.sourceId, url]
      );
      if (dup.length > 0) throw new StarsError("MIRROR_EXISTS", 409, "该备用地址已存在");

      const position = existing + 1;
      // 站点侧上限（协议层不设）：Kevin 定斐波那契 ≤20 条
      if (position > MAX_MIRRORS) {
        throw new StarsError(
          "MIRROR_LIMIT",
          400,
          `每个源最多 ${MAX_MIRRORS} 个备用域名`
        );
      }
      // 长度自检：先拿这条去拼一次地址，超过 2048 就不让付钱（付了却拼不出地址最坑）
      const prev = await tx.query<{ url: string }>(
        "select url from source_mirrors where source_id = $1 and deleted_at is null order by position asc",
        [input.sourceId]
      );
      if (
        buildSourceImportUriSafe(
          source.url,
          registered,
          source.rate,
          source.source_id,
          [...prev.map((r) => r.url), url]
        )?.mirrors.length !== prev.length + 1
      ) {
        throw new StarsError(
          "MIRROR_TOO_LONG",
          400,
          "加入这条后导入地址会超过 2048 字符（二维码上限），请减少备用域名"
        );
      }
      const fee = mirrorFee(position);

      const charged = await chargeFee(tx, addr, {
        kind: "mirror_fee",
        ref: `mirror:${input.sourceId}:${position}`,
        amount: fee,
        sourceId: input.sourceId,
      });

      const rows = await tx.query<{ id: number }>(
        "insert into source_mirrors (source_id, url, position, fee_paid) " +
          "values ($1, $2, $3, $4::numeric) returning id",
        [input.sourceId, url, position, fee]
      );

      return {
        id: Number(rows[0].id),
        sourceId: input.sourceId,
        url,
        position,
        feePaid: fee,
        balance: charged.balance,
      };
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") {
      throw new StarsError("CONFLICT", 409, "并发冲突，请重试");
    }
    throw err;
  }
}

/** 读某源的全部有效备用地址（按 position 升序）。UI 后一阶段用，这里先给数据层。 */
export async function listSourceMirrors(sourceId: number): Promise<
  Array<{ id: number; url: string; position: number; feePaid: number; createdAt: string }>
> {
  const rows = await query<{
    id: number;
    url: string;
    position: number;
    fee_paid: string;
    created_at: string | Date;
  }>(
    "select id, url, position, fee_paid, created_at from source_mirrors " +
      "where source_id = $1 and deleted_at is null order by position asc",
    [sourceId]
  );
  return rows.map((r) => ({
    id: Number(r.id),
    url: r.url,
    position: Number(r.position),
    feePaid: Number(r.fee_paid),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
}

/**
 * 批量取「源 → 有效备用地址列表」（按 position 升序）。
 *
 * 首页卡片、短链落地页、`/api/sources`、`/api/sources.json` 都要把 `&m=` 拼进 `importUri`，
 * 否则「卡片上的地址」和「接口给的地址」不一致。一次查全表再分组，避免 N+1。
 */
export async function mirrorsBySourceIds(ids: number[]): Promise<Map<number, string[]>> {
  const map = new Map<number, string[]>();
  if (ids.length === 0) return map;
  const rows = await query<{ source_id: number; url: string }>(
    "select source_id, url from source_mirrors where deleted_at is null and source_id = any($1::int[]) order by source_id, position asc",
    [ids]
  );
  for (const r of rows) {
    const list = map.get(r.source_id) ?? [];
    list.push(r.url);
    map.set(r.source_id, list);
  }
  return map;
}
