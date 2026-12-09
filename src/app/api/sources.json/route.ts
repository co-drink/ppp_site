/**
 * GET /api/sources.json — 只读源清单（Zang 定稿契约，**字段名不可改**）。
 *
 * - 只读、**无鉴权**、`Access-Control-Allow-Origin: *`（含 `OPTIONS` 预检）、
 *   `Cache-Control: public, max-age=60, s-maxage=60`；
 * - **禁止隐私字段**：钱包地址、提交人、IP 一律不输出；
 * - （v1.0.4 评级合并）每条只输出一个评级字段 `rate`（值 = 库内评级字母 `a`–`x`，
 *   **必须等于 `importUri` 的首段字母**）；中文类名 `ratingLabel` 由 `rate` 推导，
 *   `mature` 也是 `rate` 的派生视图（`u/v/w/x` → true）。
 *   **MUST NOT** 再输出 `ratingClass` / `ratingLetter`；`sources.rating_class` /
 *   `sources.mature` 两列均已 deprecated（保留但不再写入）。
 */
import { query } from "@/lib/db";
import { buildSourceImportUriSafe } from "@/lib/source-hash";
import { mirrorsBySourceIds } from "@/lib/source-mirrors";
import { matureFromRate, rateLabel } from "@/lib/ppp-uri";

export const dynamic = "force-dynamic";

const HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=60, s-maxage=60",
};

type Row = {
  id: number;
  name: string;
  /** 自动识别结果；NULL = 自动识别失败（清单里直接省略该字段，不输出 null）。 */
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  trust_weight: string;
  sha256: string | null;
  rate: string | null;
  /** v1.1 稳定源标识：`sources.source_id`，与 `importUri` 里的 `&id=` 逐字一致。 */
  source_id: string;
};

const HEX64_RE = /^[0-9a-f]{64}$/;

export async function GET() {
  try {
    const rows = await query<Row>(
      "select s.id, s.name, s.protocol, s.url, s.content_type, s.description, s.trust_weight, s.sha256, s.rate, s.source_id " +
        "from sources s left join source_pins p on p.source_id = s.id where s.status = 'active' " +
        "order by (p.rate is not null) desc, p.rate desc nulls last, s.trust_weight desc, s.created_at desc, s.id asc"
    );
    // 备用域名要与卡片 / 短链同一口径（否则清单给的 importUri 比页面上少 &m=）
    const mirrors = await mirrorsBySourceIds(rows.map((r) => r.id));
    const body = {
      // 清单口径版本：跟规范文档的字段口径同步（v1.0.4 评级合并为 rate）。
      ppp: "1.0",
      generatedAt: new Date().toISOString(),
      sources: rows.map((r) => {
        const sha256 = typeof r.sha256 === "string" && HEX64_RE.test(r.sha256) ? r.sha256 : null;
        const rate = typeof r.rate === "string" && r.rate ? r.rate : null; // 唯一评级字段（历史源可为 null）
        return {
          peerId: null,
          name: r.name,
          // 库内 `l0` = L0 静态档 → 清单口径 `ppp-static`；`ppp` = PPP 原生插件 → `ppp`；
          // `hpp` 原样（§2.3 只认 hpp/ppp/ppp-static）。自动识别失败（NULL）→ **字段省略**。
          ...(r.protocol
            ? { protocol: r.protocol === "hpp" ? "hpp" : r.protocol === "ppp" ? "ppp" : "ppp-static" }
            : {}),
          url: r.url,
          srcPpp: null, // 未拉取源文档 → 无法确定（§3.10）
          sha256,
          // v1.1：`id` = 稳定源标识（与 importUri 的 `&id=` 同值，逐字相等）
          id: r.source_id,
          importUri:
            buildSourceImportUriSafe(
              r.url,
              sha256,
              rate,
              r.source_id,
              mirrors.get(r.id) ?? []
            )?.uri ?? "",
          rate,
          ratingLabel: rateLabel(rate),
          mature: matureFromRate(rate), // 派生视图，唯一真相源是 rate
          trustWeight: Number(r.trust_weight ?? 0),
          ...(r.content_type ? { contentType: r.content_type } : {}),
          description: r.description ?? "",
        };
      }),
    };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", ...HEADERS },
    });
  } catch {
    return new Response(JSON.stringify({ error: "数据库不可用" }), {
      status: 500,
      headers: { "content-type": "application/json; charset=utf-8", ...HEADERS },
    });
  }
}

/** CORS 预检：只读清单，允许 GET / OPTIONS。 */
export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...HEADERS,
      "access-control-allow-methods": "GET, OPTIONS",
      "access-control-allow-headers": "content-type",
      "access-control-max-age": "86400",
    },
  });
}
