import Link from "next/link";
import { buildImportUri, asRatingClass, importLetterFor, ratingBadge } from "@/lib/ppp-uri";
import { buildSourceImportUri } from "@/lib/source-hash";
import { query } from "@/lib/db";
import { getSessionAddress } from "@/lib/session";
import { fmtTime, shortAddress } from "@/lib/format";
import CopyButton from "@/components/CopyButton";
import ImportPlayerButton from "@/components/ImportPlayerButton";
import StakeButton from "@/components/StakeButton";

type SourceRow = {
  id: number;
  name: string;
  protocol: string;
  url: string;
  content_type: string;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: string;
  trust_weight: string;
  sha256: string | null;
  /** @deprecated v1.0 起保留但不再写入；展示一律用 `rating_class`。 */
  mature: boolean;
  rating_class: string | null;
};

const PROTOCOL_LABEL: Record<string, string> = { l0: "PPP L0", hpp: "HPP" };

/** 权重展示：去掉 numeric 落回来的尾随 0（1.500000 → 1.5）。 */
export function fmtTrustWeight(v: string | number): string {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return "0";
  return String(Math.round(n * 1e6) / 1e6);
}

export default async function SourcesTab() {
  const rows = await query<SourceRow>(
    "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, trust_weight, sha256, mature, rating_class " +
      "from sources where status = 'active' order by trust_weight desc, created_at desc, id asc"
  );
  const address = await getSessionAddress();

  if (rows.length === 0) {
    return (
      <div className="notice">
        还没有已上线的源。
        <Link className="btn" href="/submit">
          提交新源
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="card-list" data-testid="sources-list">
        {rows.map((s) => {
          // v1.0 字母表：导入深链 = ppp://<导入字母>?src=…[&sha256=…]，
          // 字母由 `sha256(url) % 2` 在该评级的两个子级里确定（与 /api/sources 同口径）。
          const ratingClass = asRatingClass(s.rating_class);
          const ratingLetter = importLetterFor(s.url, ratingClass);
          const importUri = buildSourceImportUri(s.url, s.sha256, ratingClass);
          return (
            <article className="card" key={s.id} data-source-id={s.id}>
              <div className="card-head">
                <h3>
                  <Link href={`/sources/${s.id}`}>{s.name}</Link>
                </h3>
                <span className="badge badge-proto">{PROTOCOL_LABEL[s.protocol] ?? s.protocol}</span>
                <span className="badge">{s.content_type}</span>
                <span
                  className={`badge badge-rating${ratingClass ? ` badge-rating-${ratingClass}` : " badge-rating-none"}`}
                  data-testid="source-rating-badge"
                  data-rating-class={ratingClass ?? "unrated"}
                  title={ratingClass ? `评级 ${ratingClass}` : "未分级"}
                >
                  {ratingBadge(ratingLetter, ratingClass)}
                </span>
                <span className={`risk risk-${s.risk_level === "safe" ? "safe" : "gray"}`}>
                  {s.risk_level}
                </span>
                <span className="star-badge" title="社区质押的 Star（trust_weight）">
                  ★ {fmtTrustWeight(s.trust_weight)}
                </span>
              </div>
              <div className="url-row" data-testid="ppp-deeplink-row">
                <code data-testid="ppp-deeplink">{importUri}</code>
                <ImportPlayerButton
                  uri={buildImportUri(s.url, { ratingClass })}
                  importUri={importUri}
                  sha256={s.sha256}
                />
              </div>
              <div className="url-row url-row-sub">
                <code className="url-sub">{s.url}</code>
                <CopyButton value={s.url} label="复制订阅地址" />
              </div>
              <div className="card-meta">
                <span>提交者 {shortAddress(s.submitted_by_address) ?? "—"}</span>
                <span>{fmtTime(s.created_at)}</span>
                <Link href={`/sources/${s.id}`}>查看详情 →</Link>
                <StakeButton sourceId={s.id} sourceName={s.name} address={address} />
              </div>
              {"\n"}
            </article>
          );
        })}
      </div>
      <p style={{ marginTop: 18 }}>
        <Link className="btn btn-primary" href="/submit">
          提交新源
        </Link>
      </p>
    </div>
  );
}
