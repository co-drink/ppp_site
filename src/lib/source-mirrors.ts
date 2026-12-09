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
import { buildSourceImportUriSafe, MAX_MIRRORS } from "./source-hash";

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

/**
 * 备用域名格式化（Kevin 2026-12-09）：用户可能填 `hm75.iddprxiou.cc`，也可能粘贴
 * `https://hm75.iddprxiou.cc` —— **统一存成裸域名**（无协议、无尾斜杠、无路径）。
 *
 * - 接受：`host` / `https://host` / `https://host/`（大小写不敏感地剥协议）
 * - 拒绝：其它协议（`http://` 也不例外——我们只会生成 https 地址）、带路径 / 查询 /
 *   fragment / userinfo、单标签主机（`localhost` 一类）、IP 字面量、非法标签、
 *   「看起来像域名」但根本没点的串。
 * - **不校验内容可达性、不比对哈希**：按 Kevin 裁定，镜像能不能用由用户自行判断、风险自担。
 */
const HOST_MAX = 253;

export function normalizeMirrorHost(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  let s = typeof raw === "string" ? raw.trim() : "";
  if (!s) return { ok: false, error: "备用域名必填" };
  // 剥协议（只接受 https，http 直接判错，避免存下一个我们不会用的形态）
  const m = s.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (m) {
    if (m[1].toLowerCase() !== "https") {
      return { ok: false, error: "只支持 https 域名，请填 hm75.example.cc 这样的域名" };
    }
    s = s.slice(m[0].length);
  }
  s = s.replace(/\/+$/, ""); // 尾斜杠（含 `https://x/` 剥协议后的空 path）
  if (!s) return { ok: false, error: "备用域名必填" };
  if (s.length > HOST_MAX) return { ok: false, error: `域名不超过 ${HOST_MAX} 字符` };
  if (/[/?#@\s]/.test(s)) {
    return { ok: false, error: "只填域名本身，不要带路径、查询参数或 @ 用户信息" };
  }
  const host = s.toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return { ok: false, error: "请填域名，不要填 IP 地址" };
  if (!host.includes(".")) return { ok: false, error: "域名至少要有两段（如 example.cc）" };
  if (host.startsWith(".") || host.endsWith(".") || host.includes("..")) {
    return { ok: false, error: "域名格式不正确" };
  }
  for (const label of host.split(".")) {
    if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      return { ok: false, error: "域名格式不正确（含非法字符）" };
    }
  }
  // 顶层标签必须含字母（挡掉 `1.2` 这类数字串被当成域名）
  const tld = host.split(".").pop() ?? "";
  if (!/[a-z]/.test(tld)) return { ok: false, error: "域名格式不正确（顶级后缀非法）" };
  return { ok: true, value: host };
}

/** 裸域名 → 生成 `m=` 用的绝对地址（我们自己拼 https，用户不用填协议）。 */
export function mirrorHostToUrl(host: string): string {
  return /^https:\/\//i.test(host) ? host : `https://${host}`;
}

/** 兼容旧调用名：校验 + 归一（返回裸域名）。 */
export function validateMirrorUrl(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  return normalizeMirrorHost(raw);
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
  const check = normalizeMirrorHost(input.url);
  if (!check.ok) throw new StarsError("INVALID_MIRROR_URL", 400, check.error);
  const host = check.value; // 存的是**裸域名**（如 hm75.iddprxiou.cc）

  try {
    return await withTransaction(async (tx) => {
      const source = await requireSourceForMirror(tx, input.sourceId);

      // 权限：任何已登录用户都可以加（Kevin 2026-12-09 裁定）。
      // 校验口径（同日裁定）：**不实拉、不比对哈希** —— 镜像能不能用由用户自行判断、
      // 风险自担。我们只做域名格式归一 + 付费，不替用户担保内容。

      // 唯一的硬前提来自协议本身：`m` 必须与 `sha256` 同现，没登记哈希就拼不出带 `m` 的地址。
      const registered = typeof source.sha256 === "string" ? source.sha256.trim().toLowerCase() : "";
      if (!/^[0-9a-f]{64}$/.test(registered)) {
        throw new StarsError(
          "MIRROR_UNVERIFIABLE",
          400,
          "该源没有登记内容哈希（sha256），无法生成带备用域名的导入地址"
        );
      }

      const existing = await countMirrors(tx, input.sourceId);

      // 同一条备用域名不重复计费、不重复插入
      const dup = await tx.query<{ id: number }>(
        "select id from source_mirrors where source_id = $1 and url = $2 and deleted_at is null",
        [input.sourceId, host]
      );
      if (dup.length > 0) throw new StarsError("MIRROR_EXISTS", 409, "该备用域名已存在");

      // 站点侧上限（协议层不设）：Kevin 定斐波那契 ≤20 条，按**当前有效条数**算
      if (existing + 1 > MAX_MIRRORS) {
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
          [...prev.map((r) => r.url), host]
        )?.mirrors.length !== prev.length + 1
      ) {
        throw new StarsError(
          "MIRROR_TOO_LONG",
          400,
          "加入这条后导入地址会超过 2048 字符（二维码上限），请减少备用域名"
        );
      }
      // 价格按**当前有效条数 + 1** 算（删掉的不再占档位）；
      // 而 position 取 max+1（含软删行）——唯一索引是 (source_id, position)，
      // 复用旧 position 会与已扣费的 `mirror:<id>:<pos>` 台账键撞车。
      const maxRows = await tx.query<{ p: number }>(
        "select coalesce(max(position), 0)::int as p from source_mirrors where source_id = $1",
        [input.sourceId]
      );
      const position = Number(maxRows[0]?.p ?? 0) + 1;
      const fee = mirrorFee(existing + 1);

      const charged = await chargeFee(tx, addr, {
        kind: "mirror_fee",
        ref: `mirror:${input.sourceId}:${position}`,
        amount: fee,
        sourceId: input.sourceId,
      });

      const rows = await tx.query<{ id: number }>(
        "insert into source_mirrors (source_id, url, position, fee_paid) " +
          "values ($1, $2, $3, $4::numeric) returning id",
        [input.sourceId, host, position, fee]
      );

      return {
        id: Number(rows[0].id),
        sourceId: input.sourceId,
        url: host,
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

export type RemoveMirrorInput = {
  sourceId: number;
  /** `source_mirrors.id`。 */
  mirrorId: number;
  admin: boolean;
};

/**
 * 移除一条备用域名（软删，`deleted_at = now()`）。
 *
 * - **权限（Kevin 2026-12-09）**：只有该源的**发布者本人**（`sources.submitted_by_address`）
 *   或**管理员**可以移除；其他人一律 403。注意「谁都能加、但不是谁都能删」——
 *   加是花钱给自己看，删是改别人也能看到的源。
 * - **不退款**：已扣的 FUEL 一律不退（`star_ledger` 不写反向分录），这是计价规则的一部分。
 * - 软删同时释放 `m=` 参数：下次渲染的导入地址自动少这一条。
 */
export async function removeSourceMirror(
  address: string,
  input: RemoveMirrorInput
): Promise<{ id: number; url: string }> {
  const addr = address.toLowerCase();
  return await withTransaction(async (tx) => {
    const source = await requireSourceForMirror(tx, input.sourceId);
    const author = (source.submitted_by_address ?? "").trim().toLowerCase();
    if (!input.admin && author !== addr) {
      throw new StarsError(
        "FORBIDDEN",
        403,
        "只有该源的发布者本人或管理员可以移除备用域名"
      );
    }
    const rows = await tx.query<{ id: string; url: string }>(
      "update source_mirrors set deleted_at = now() " +
        "where id = $1 and source_id = $2 and deleted_at is null returning id, url",
      [input.mirrorId, input.sourceId]
    );
    if (rows.length === 0) {
      throw new StarsError("MIRROR_NOT_FOUND", 404, "该备用域名不存在或已被移除");
    }
    // 不退款：已在加域时扣过，这里**不写任何反向分录**。
    return { id: Number(rows[0].id), url: rows[0].url };
  });
}
