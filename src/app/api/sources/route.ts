import { query } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { checkRateLimit, checkSubmitLimit } from "@/lib/ratelimit";
import { validateSource, jsonError, jsonOk } from "@/lib/validate";
import { buildSourceImportUri, computeSourceSha256 } from "@/lib/source-hash";

export const dynamic = "force-dynamic";

type SourceRow = {
  id: number;
  name: string;
  protocol: string;
  url: string;
  content_type: string;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: Date;
  approved_at: Date | null;
  trust_weight: string;
  sha256: string | null;
  mature: boolean;
};

const HEX64_RE = /^[0-9a-f]{64}$/;

/** 行 → 对外条目：老字段一个不少，新增 `sha256` / `importUri` / `hashComputed` / `mature`。 */
function toSourceEntry(r: SourceRow): Record<string, unknown> {
  const { trust_weight, sha256, mature, ...rest } = r;
  const hash = typeof sha256 === "string" && HEX64_RE.test(sha256) ? sha256 : null;
  const isMature = mature === true; // v0.8：成人标记 → importUri 必须是 ppp://x/ 前缀
  return {
    ...rest,
    trustWeight: Number(trust_weight ?? 0),
    mature: isMature,
    sha256: hash,
    importUri: buildSourceImportUri(r.url, hash, isMature),
    hashComputed: hash !== null,
  };
}

/** GET /api/sources — 公开：所有 active 源，按社区质押的 Star（trust_weight）降序。 */
export async function GET() {
  try {
    const rows = await query<SourceRow>(
      "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, approved_at, trust_weight, sha256, mature " +
        "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
    );
    return jsonOk({ sources: rows.map(toSourceEntry) });
  } catch {
    return jsonError("数据库不可用", 500);
  }
}

/**
 * POST /api/sources — 钱包登录用户提交新源。
 * **新源直接上线**（status=active + approved_at=now()），不再进 pending 审核。
 * 限流按地址：24 小时最多 3 次提交，10 分钟最多 10 次写操作。
 *
 * 入库前新增一步 `computeSourceSha256(url)`：https-only + SSRF 防护 + 手动重定向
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

  try {
    const rows = await query<{ id: number }>(
      `insert into sources (name, protocol, url, content_type, description, risk_level, status, submitted_by_address, approved_at, sha256, mature)
       values ($1, $2, $3, $4, $5, $6, 'active', $7, now(), $8, $9) returning id`,
      [
        v.value.name,
        v.value.protocol,
        v.value.url,
        v.value.content_type,
        v.value.description,
        v.value.risk_level,
        address,
        hash.sha256,
        v.value.mature,
      ]
    );
    return jsonOk(
      {
        ok: true,
        id: rows[0].id,
        status: "active",
        mature: v.value.mature,
        message: "已提交并直接上线",
        hashComputed: hash.sha256 !== null,
        hashReason: hash.reason,
      },
      201
    );
  } catch {
    return jsonError("写入失败", 500);
  }
}
