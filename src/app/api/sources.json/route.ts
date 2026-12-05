/**
 * GET /api/sources.json — 只读源清单（Zang 定稿契约，**字段名不可改**）。
 *
 * - 只读、**无鉴权**、`Access-Control-Allow-Origin: *`（含 `OPTIONS` 预检）、
 *   `Cache-Control: public, max-age=60, s-maxage=60`；
 * - **禁止隐私字段**：钱包地址、提交人、IP 一律不输出；
 * - （v1.0 字母表）每条输出 `ratingClass`（null 或 `g|pg|pg13|r|nc17`）、
 *   `ratingLetter`（本次导入链接实际使用的字母，`ppp://<字母>?src=…`）、
 *   `ratingLabel`（中文类名，如 `R 限制级`）；`mature` 改为派生布尔
 *   （`ratingClass === 'nc17'`，`sources.mature` 列保留但不再写入）。
 */
import { query } from "@/lib/db";
import { buildSourceImportUri } from "@/lib/source-hash";
import { asRatingClass, importLetterFor, ratingLabelOf } from "@/lib/ppp-uri";

export const dynamic = "force-dynamic";

const HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=60, s-maxage=60",
};

type Row = {
  name: string;
  protocol: string;
  url: string;
  content_type: string;
  description: string | null;
  trust_weight: string;
  sha256: string | null;
  rating_class: string | null;
};

const HEX64_RE = /^[0-9a-f]{64}$/;

export async function GET() {
  try {
    const rows = await query<Row>(
      "select name, protocol, url, content_type, description, trust_weight, sha256, rating_class " +
        "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
    );
    const body = {
      // 清单口径版本：跟规范文档的字段口径同步（v1.0 评级字母表起为 1.0）。
      ppp: "1.0",
      generatedAt: new Date().toISOString(),
      sources: rows.map((r) => {
        const sha256 = typeof r.sha256 === "string" && HEX64_RE.test(r.sha256) ? r.sha256 : null;
        const ratingClass = asRatingClass(r.rating_class); // null = 未分级
        const ratingLetter = importLetterFor(r.url, ratingClass);
        return {
          peerId: null,
          name: r.name,
          // 库内 `l0` = L0 静态档 → 清单口径 `ppp-static`；`hpp` 原样（§2.3 只认 hpp/ppp/ppp-static）
          protocol: r.protocol === "hpp" ? "hpp" : "ppp-static",
          url: r.url,
          srcPpp: null, // 未拉取源文档 → 无法确定（§3.10）
          sha256,
          importUri: buildSourceImportUri(r.url, sha256, ratingClass),
          ratingClass,
          ratingLetter,
          ratingLabel: ratingLabelOf(ratingClass),
          mature: ratingClass === "nc17", // 派生：mature 列已 deprecated
          trustWeight: Number(r.trust_weight ?? 0),
          contentType: r.content_type,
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
