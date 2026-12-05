import Link from "next/link";
import { buildImportUri } from "@/lib/ppp-uri";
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
  mature: boolean;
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
    "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, trust_weight, sha256, mature " +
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
          // 服务端渲染时就生成导入深链：有 sha256 → 带哈希的 ppp://a?src=…&sha256=…，
          // 无 sha256 → 退回 ppp://i/<host>/<path>（与 /api/sources 的 importUri 同口径）；
          // （v0.8.1）mature:true → 成人导入 ppp://x?src=…（无 path，成人标记不走 query）。
          const isMature = s.mature === true;
          const importUri = buildSourceImportUri(s.url, s.sha256, isMature);
          return (
            <article className="card" key={s.id} data-source-id={s.id}>
              <div className="card-head">
                <h3>
                  <Link href={`/sources/${s.id}`}>{s.name}</Link>
                </h3>
                <span className="badge badge-proto">{PROTOCOL_LABEL[s.protocol] ?? s.protocol}</span>
                <span className="badge">{s.content_type}</span>
                {isMature && (
                  <span className="badge badge-adult" data-testid="source-mature-badge">
                    成人
                  </span>
                )}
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
                  uri={buildImportUri(s.url, isMature)}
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
