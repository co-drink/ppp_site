import { query, queryOne, withTransaction } from "@/lib/db";
import { lockAddress, StarsError } from "@/lib/stars";
import { SUBMIT_FEE } from "@/lib/fuel";
import { assertBalance, chargeFee } from "@/lib/fuel-ledger";
import { requireSession } from "@/lib/session";
import { checkRateLimit, checkSubmitLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk, jsonFail } from "@/lib/validate";
import { buildSourceImportUri, buildSourceImportUriSafe, computeSourceSha256 } from "@/lib/source-hash";
import { mirrorsBySourceIds } from "@/lib/source-mirrors";
import { detectSource } from "@/lib/source-detect";
import { autoRate } from "@/lib/auto-rate";
import { duplicateSourceResponse, matureFromRate, rateLabel } from "@/lib/ppp-uri";
import { isZeroAddress, shortAddress as maskAddress } from "@/lib/format";
import { normalizeSourceUrl } from "@/lib/url-norm";

export const dynamic = "force-dynamic";

type SourceRow = {
  id: number;
  name: string;
  /** 自动识别结果；识别失败（拒定不了已知形态）为 NULL。 */
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: Date;
  approved_at: Date | null;
  trust_weight: string;
  sha256: string | null;
  /** 评级唯一字段（v1.0.4）：字母 a–x；类名 / mature 都由它推导。 */
  rate: string | null;
  /** 稳定源标识（v1.1）：导入深链的 `&id=`，跨 URL / 内容变更不变。 */
  source_id: string;
};

type ExistingSource = { id: number; name: string; rate: string | null };

const HEX64_RE = /^[0-9a-f]{64}$/;

/** 唯一索引冲突（并发提交同一 URL）→ 重新查已有条目，仍按 409 映射。 */
async function duplicateFromDb(urlNorm: string): Promise<Response> {
  const existing = await queryOne<ExistingSource>(
    "select id, name, rate from sources where url_norm = $1 limit 1",
    [urlNorm]
  ).catch(() => null);
  if (existing) return duplicateSourceResponse(existing);
  return duplicateSourceResponse({ id: 0, name: "", rate: null });
}

/**
 * 行 → 对外条目：评级只有一个字段 `rate`（字母 a–x）；
 * `ratingLabel` / `mature` 都是 `rate` 的派生视图，`importUri` 的字母 = `rate`。
 */
function toSourceEntry(r: SourceRow, mirrors: string[] = []): Record<string, unknown> {
  // `submitted_by_address` 不外泄完整地址（Kevin 2026-12-09）：公开接口统一给掩码。
  const {
    trust_weight,
    sha256,
    rate: rawRate,
    protocol,
    content_type,
    source_id,
    submitted_by_address,
    ...rest
  } = r;
  const hash = typeof sha256 === "string" && HEX64_RE.test(sha256) ? sha256 : null;
  const rate = typeof rawRate === "string" && rawRate ? rawRate : null;
  return {
    ...rest,
    // 自动识别失败（NULL）→ 字段直接省略，绝不输出 `null` 字样。
    ...(protocol ? { protocol } : {}),
    ...(content_type ? { content_type } : {}),
    trustWeight: Number(trust_weight ?? 0),
    // 全零地址（seed 真值）等同「未提供」→ null，不给用户看 `0x00…00`
    publisher:
      submitted_by_address && !isZeroAddress(submitted_by_address)
        ? maskAddress(submitted_by_address)
        : null,
    mature: matureFromRate(rate), // 派生：唯一真相源是 rate
    rate,
    ratingLabel: rateLabel(rate),
    sha256: hash,
    sourceId: source_id, // v1.1 稳定源标识（= importUri 的 `&id=`）
    importUri:
      buildSourceImportUriSafe(r.url, hash, rate, source_id, mirrors)?.uri ?? "",
    hashComputed: hash !== null,
  };
}

/** GET /api/sources — 公开：所有 active 源，按社区质押的 Star（trust_weight）降序。 */
export async function GET() {
  try {
    const rows = await query<SourceRow>(
      "select s.id, s.name, s.protocol, s.url, s.content_type, s.description, s.risk_level, s.submitted_by_address, s.created_at, s.approved_at, s.trust_weight, s.sha256, s.rate, s.source_id " +
        "from sources s left join source_pins p on p.source_id = s.id where s.status = 'active' " +
        "order by (p.rate is not null) desc, p.rate desc nulls last, s.trust_weight desc, s.created_at desc, s.id asc"
    );
    const mirrors = await mirrorsBySourceIds(rows.map((r) => r.id));
    return jsonOk({ sources: rows.map((r) => toSourceEntry(r, mirrors.get(r.id) ?? [])) });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/**
 * POST /api/sources — 钱包登录用户提交新源。
 * **新源直接上线**（status=active + approved_at=now()），不再进 pending 审核。
 * 限流按地址：24 小时最多 3 次提交，10 分钟最多 10 次写操作。
 *
 * 评级（v1.0.5，Kevin 2026-12-06）：**用户不填，客户端传的 `rate` 一律忽略**；服务端在登记时
 * 按源文档自动判定并落库（`ppp` 看 `meta.mature`、`hpp` 定死 NC-17、`l0` 看 `peer.mature`、
 * 判不出协议按最严；子字母仍 `sha256(源 URL) % 2`，见 `@/lib/auto-rate`）。
 *
 * **协议 / 内容类型 / 描述 = 服务端自动识别**（Kevin 2026-12-06）：
 * 客户端**不再需要**传 `protocol` / `content_type` / `description`，传了也一律不采信
 * （识别结果与文档摘录优先，绝不让客户端覆盖）。识别用的是下面这次抓取**已经拿到的
 * 响应体**，**不二次抓取**；判不出 → `protocol` / `content_type` 写 NULL（不阻塞提交），
 * `description` 只在文档里真有才写（**绝不写占位串**）。
 * `name` 用户填了就用用户的，没填用文档里的 `peer.name / name / plugins[0].name` 兜底。
 *
 * 入库前一步 `computeSourceSha256(url)`：https-only + SSRF 防护 + 手动重定向
 * （最多 2 跳、每跳重校验）+ 1 MiB 流式上限 + 8s 超时。
 * **失败不阻塞提交**：抓取失败 / 超限 / 被拒 → 源照常创建，`sha256 = null`，
 * 响应附 `hashComputed: false` 与 `hashReason: '<短原因>'`；成功则 `hashComputed: true`。
 */
export async function POST(req: Request) {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonError("未登录", 401)
  );
  if (session instanceof Response) return session;
  const address = session.address;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }

  const v = validateSource(body);
  if (v.errors.length) return jsonError(v.errors.join("；"), 400);

  // 同 URL 去重（v1.0.4 §3.3 步骤 5 第 2 条）：按 `url_norm`（addressIdentity 口径）查重，
  // **任何 status 都算重**；已存在即 409，文案带出库内既有分级（不因分级不同而新增第二条）。
  // 放在限流与哈希抓取之前：重复提交不消耗配额、也不发外网请求。
  const urlNorm = normalizeSourceUrl(v.value.url);
  try {
    const existing = await queryOne<ExistingSource>(
      "select id, name, rate from sources where url_norm = $1 limit 1",
      [urlNorm]
    );
    if (existing) return duplicateSourceResponse(existing);
  } catch {
    return jsonError("数据库不可用", 500);
  }

  const submit = checkSubmitLimit(address);
  if (!submit.ok) {
    return jsonError(`24 小时内最多提交 3 个源，请 ${submit.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(submit.retryAfterSec),
    });
  }

  const rl = checkRateLimit(address);
  if (!rl.ok) {
    return jsonError(`写入过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  // 服务端算哈希（内部 8s 硬超时，整条提交链路远低于 ~10s）；失败不阻塞
  const hash = await computeSourceSha256(v.value.url);

  // 自动识别：复用上面**同一次抓取**的响应体（不二次抓取）。
  // 判不出 → protocol / content_type = NULL；description / name 只在文档里真有才拿得到。
  const detected = detectSource(hash.body);

  // 名称：用户填了就尊重用户；没填用源文档兜底；都没有 → 400（不写空名）。
  const name = v.value.name || detected.name || "";
  if (!name) return jsonError("名称必填（源文档里也没有可用名称）", 400);

  // 描述：**只取源文档**，客户端传来的 description 一律忽略，取不到就是 NULL（不写占位串）。
  const description = detected.description;

  // 评级（v1.0.5，Kevin 2026-12-06）：**服务端判定** —— 用户不填、客户端传的 `rate` 一律忽略。
  // ppp → 看 meta.mature；hpp → 一律 NC-17；l0 → 看 peer.mature；判不出协议 → 按最严。
  const verdict = autoRate(v.value.url, detected.protocol, detected.mature);

  try {
    // 提交收费（阶段 A，Kevin 2026-12-08）：**插源 + 扣 1 FUEL 在同一个事务里**。
    //   锁地址（同行内质押/扣费串行）→ 余额断言（< 1 抛 400，文案带当前余额与所需，此时一行未写）
    //   → INSERT 源（拿到新 id）→ 扣费写 star_ledger(kind='submit_fee', ref='submit:<id>')。
    // 扣费 ref/source_id 要引用新源，所以扣在 INSERT 之后；但两步同事务，任一步抛错整体
    // ROLLBACK ——「扣了钱没入库」在物理上不可能出现（硬验收 4 实测）。
    const { inserted, charged } = await withTransaction(async (tx) => {
      await lockAddress(tx, address);
      await assertBalance(tx, address, SUBMIT_FEE);
      // source_id（v1.2）：**不传**，由 `sources.source_id`（GENERATED ALWAYS AS
      // ppp_source_id(id) STORED）在 INSERT 时由主键确定性派生一次，RETURNING 直接拿终值
      // （由主键确定性派生 `^[a-z0-9]{8}$`，与 URL / 哈希无关；此后任何编辑 / 重发都不再改它）。
      const rows = await tx.query<{ id: number; source_id: string }>(
        `insert into sources (name, protocol, url, url_norm, content_type, description, risk_level, status, submitted_by_address, approved_at, sha256, rate)
         values ($1, $2, $3, $4, $5, $6, $7, 'active', $8, now(), $9, $10) returning id, source_id`,
        [
          name,
          detected.protocol,
          v.value.url,
          urlNorm,
          detected.content_type,
          description,
          v.value.risk_level,
          address,
          hash.sha256,
          verdict.rate,
        ]
      );
      const fee = await chargeFee(tx, address, {
        kind: "submit_fee",
        ref: `submit:${rows[0].id}`,
        amount: SUBMIT_FEE,
        sourceId: rows[0].id,
      });
      return { inserted: rows, charged: fee };
    });
    return jsonOk(
      {
        ok: true,
        id: inserted[0].id,
        status: "active",
        // 评级只有一个字段：rate（字母）。ratingLabel / mature 都是它的派生视图。
        rate: verdict.rate,
        ratingLabel: rateLabel(verdict.rate),
        mature: matureFromRate(verdict.rate),
        ratingSource: verdict.reason,
        ratingSummary: verdict.summary,
        sourceId: inserted[0].source_id,
        importUri: buildSourceImportUri(v.value.url, hash.sha256, verdict.rate, inserted[0].source_id),
        message: "已提交并直接上线",
        hashComputed: hash.sha256 !== null,
        hashReason: hash.reason,
        // 提交费（FUEL）：扣了多少、扣后余额（余额只来自账本，见 star_ledger）。
        feeCharged: charged.charged,
        balance: charged.balance,
        // 服务端自动识别结果（protocol / content_type 判不出为 null → 页面显示「自动识别失败」）
        protocol: detected.protocol,
        content_type: detected.content_type,
        description,
        autoDetected: detected.protocol !== null,
      },
      201
    );
  } catch (err) {
    // 余额不足（FUEL 账本）→ 400，带当前余额与所需；事务已回滚，源与账本都无残留。
    if (err instanceof StarsError) return jsonFail({ error: err.code, ...err.extra }, err.status);
    // 并发同 URL：唯一索引 uq_sources_url_norm 冲突 → 同样映射为 409（不做 500）。
    if ((err as { code?: string } | null)?.code === "23505") {
      return duplicateFromDb(urlNorm);
    }
    return jsonError("写入失败", 500);
  }
}
