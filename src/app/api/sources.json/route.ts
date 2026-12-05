/**
 * GET /api/sources.json — 只读源清单（§3.10 / Zang 定稿契约，**字段名不可改**）。
 *
 * - 只读、**无鉴权**、`Access-Control-Allow-Origin: *`（含 `OPTIONS` 预检）、
 *   `Cache-Control: public, max-age=60, s-maxage=60`；
 * - **禁止隐私字段**：钱包地址、提交人、IP 一律不输出（契约字段 + v0.8 新增 `mature`）；
 * - `sha256` 为 null 时 `importUri` 退回 `ppp://i/` 形式（§3.10 规则 2）；
 * - **（v0.8）`mature: true` ⇒ `importUri` 必须以 `ppp://x?src=` 开头**（§3.10 规则 6 / §3.8），
 *   禁止 `mature=1` 查询参数（§3.2 否定条款）。
 */
import { query } from "@/lib/db";
import { buildSourceImportUri } from "@/lib/source-hash";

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
  mature: boolean;
};

const HEX64_RE = /^[0-9a-f]{64}$/;

export async function GET() {
  try {
    const rows = await query<Row>(
      "select name, protocol, url, content_type, description, trust_weight, sha256, mature " +
        "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
    );
    const body = {
      // 清单口径版本：跟 `docs/PPP.spec.md` 的字段口径同步（v0.8 起为 0.8）。
      // 改规范升版时这里必须一起改——2026-12-05 曾滞留 0.6 而规范已到 0.8。
      ppp: "0.8",
      generatedAt: new Date().toISOString(),
      sources: rows.map((r) => {
        const sha256 = typeof r.sha256 === "string" && HEX64_RE.test(r.sha256) ? r.sha256 : null;
        const mature = r.mature === true; // v0.8：成人标记（发行方自述，只收紧不放宽）
        return {
          peerId: null,
          name: r.name,
          // 库内 `l0` = L0 静态档 → 清单口径 `ppp-static`；`hpp` 原样（§2.3 只认 hpp/ppp/ppp-static）
          protocol: r.protocol === "hpp" ? "hpp" : "ppp-static",
          url: r.url,
          srcPpp: null, // 未拉取源文档 → 无法确定（§3.10）
          sha256,
          importUri: buildSourceImportUri(r.url, sha256, mature),
          mature,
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
