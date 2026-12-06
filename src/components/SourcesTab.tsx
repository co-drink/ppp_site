import Link from "next/link";
import { buildImportUri, rateClass, ratingBadge } from "@/lib/ppp-uri";
import { autoRateSummaryOfRow } from "@/lib/auto-rate";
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
  /** 自动识别结果；NULL = 自动识别失败（徽标显示「自动识别」）。 */
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: string;
  trust_weight: string;
  sha256: string | null;
  /** 评级唯一字段（v1.0.4）：字母 a–x；类名 / mature 都由它推导。 */
  rate: string | null;
};

const PROTOCOL_LABEL: Record<string, string> = { l0: "PPP L0", ppp: "PPP 插件", hpp: "HPP" };

/** 权重展示：去掉 numeric 落回来的尾随 0（1.500000 → 1.5）。 */
export function fmtTrustWeight(v: string | number): string {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return "0";
  return String(Math.round(n * 1e6) / 1e6);
}

/** `rate` → 徽标配色类（样式按评级类分组；未分级归入 none）。 */
function ratingCssClass(rate: string | null): string {
  const tier = rateClass(rate);
  return tier && tier !== "unrated" ? tier : "none";
}

export default async function SourcesTab() {
  const rows = await query<SourceRow>(
    "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at, trust_weight, sha256, rate " +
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
          // v1.0.4：评级只有一个字段 `rate`（字母）——深链首段字母、类名都从它来。
          const rate = typeof s.rate === "string" && s.rate ? s.rate : null;
          const importUri = buildSourceImportUri(s.url, s.sha256, rate);
          // v1.0.5：评级由服务端判定 —— 判定来源文案由 protocol + rate 反推（口径不一致的历史行不显示）。
          const ratingSource = autoRateSummaryOfRow(s.protocol, rate);
          return (
            <article className="card" key={s.id} data-source-id={s.id}>
              <div className="card-head">
                <h3>
                  <Link href={`/sources/${s.id}`}>{s.name}</Link>
                </h3>
                <span className="badge badge-proto">
                  {s.protocol ? PROTOCOL_LABEL[s.protocol] ?? s.protocol : "自动识别"}
                </span>
                {/* 内容类型识别不出来就不显示（绝不渲染 null 字样） */}
                {s.content_type && <span className="badge">{s.content_type}</span>}
                <span
                  className={`badge badge-rating badge-rating-${ratingCssClass(rate)}`}
                  data-testid="source-rating-badge"
                  data-rate={rate ?? "unrated"}
                  title={rate ? `评级 ${rate}` : "未分级"}
                >
                  {ratingBadge(rate ?? "")}
                </span>
                <span className={`risk risk-${s.risk_level === "safe" ? "safe" : "gray"}`}>
                  {s.risk_level}
                </span>
                <span className="star-badge" title="社区质押的 Star（trust_weight）">
                  ★ {fmtTrustWeight(s.trust_weight)}
                </span>
              </div>
              {/* v1.0.5：评级由服务端按源文档判定 —— 显示判定结果与来源 */}
              {ratingSource && (
                <div className="card-desc card-rating-source" data-testid="source-rating-source">
                  {ratingSource}
                </div>
              )}
              <div className="url-row" data-testid="ppp-deeplink-row">
                <code data-testid="ppp-deeplink">{importUri}</code>
                <ImportPlayerButton
                  uri={buildImportUri(s.url, { rate })}
                  importUri={importUri}
                  sha256={s.sha256}
                />
              </div>
              <div className="url-row url-row-sub">
                <code className="url-sub">{s.url}</code>
                <CopyButton value={s.url} label="复制订阅地址" />
              </div>
              {/* 描述摘自源文档：没有就不显示这一行（不渲染「（无描述）」/ 空白块） */}
              {s.description && <div className="card-desc">{s.description}</div>}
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
