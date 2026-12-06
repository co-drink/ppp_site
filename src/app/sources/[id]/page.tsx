import { notFound } from "next/navigation";
import Link from "next/link";
import { buildImportUri, matureFromRate, rateClass, rateLabel, ratingBadge } from "@/lib/ppp-uri";
import { autoRateSummaryOfRow } from "@/lib/auto-rate";
import { buildSourceImportUri } from "@/lib/source-hash";
import { queryOne } from "@/lib/db";
import { fmtTime, shortAddress } from "@/lib/format";
import CopyButton from "@/components/CopyButton";
import ImportPlayerButton from "@/components/ImportPlayerButton";

export const dynamic = "force-dynamic";

export const metadata = { title: "源详情" };

type SourceRow = {
  id: number;
  name: string;
  /** 自动识别结果；NULL = 自动识别失败（徽标显示「自动识别」）。 */
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  risk_level: string;
  status: string;
  submitted_by_address: string | null;
  created_at: string;
  approved_at: string | null;
  sha256: string | null;
  /** 评级唯一字段（v1.0.4）：字母 a–x；类名 / mature 都由它推导。 */
  rate: string | null;
};

const PROTOCOL_LABEL: Record<string, string> = { l0: "PPP L0", ppp: "PPP 插件", hpp: "HPP" };

export default async function SourceDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) notFound();

  const s = await queryOne<SourceRow>(
    "select * from sources where id = $1 and status = 'active'",
    [n]
  );
  if (!s) notFound();

  // v1.0.4：评级只有一个字段 `rate`（字母）——导入深链首段字母、类名、成人标记都从它来。
  const rate = typeof s.rate === "string" && s.rate ? s.rate : null;
  const tier = rateClass(rate);
  const cssClass = tier && tier !== "unrated" ? tier : "none";
  const importUri = buildSourceImportUri(s.url, s.sha256, rate);
  const isAdult = matureFromRate(rate);
  // v1.0.5：评级由服务端判定 —— 判定来源文案由 protocol + rate 反推（口径不一致的历史行不显示）。
  const ratingSource = autoRateSummaryOfRow(s.protocol, rate);

  return (
    <div>
      <p>
        <Link href="/?tab=sources">← 返回已服务的接口</Link>
      </p>
      <h1 className="page-title">{s.name}</h1>
      <div className="card-meta" style={{ marginBottom: 14 }}>
        <span className="badge badge-proto">
          {s.protocol ? PROTOCOL_LABEL[s.protocol] ?? s.protocol : "自动识别"}
        </span>
        {/* 内容类型识别不出来就不显示（绝不渲染 null 字样） */}
        {s.content_type && <span className="badge">{s.content_type}</span>}
        <span
          className={`badge badge-rating badge-rating-${cssClass}`}
          data-testid="source-rating-badge"
          data-rate={rate ?? "unrated"}
        >
          {ratingBadge(rate ?? "")}
        </span>
        <span className={`risk risk-${s.risk_level === "safe" ? "safe" : "gray"}`}>
          {s.risk_level}
        </span>
        <span>提交者 {shortAddress(s.submitted_by_address) ?? "—"}</span>
        <span>提交于 {fmtTime(s.created_at)}</span>
        {s.approved_at && <span>上线于 {fmtTime(s.approved_at)}</span>}
      </div>

      <div className="card">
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
        {/* 描述摘自源文档：没有就不渲染这一块（不写占位串、不渲染 null） */}
        {s.description && <div className="card-desc">{s.description}</div>}
        {/* v1.0.5：评级由服务端按源文档判定 —— 判定结果与来源 */}
        {ratingSource && (
          <div className="card-desc card-rating-source" data-testid="source-rating-source">
            {ratingSource}
          </div>
        )}
      </div>

      <p className="page-sub" style={{ marginTop: 16 }}>
        导入深链的字母同时编码评级与形态：<code>ppp://{rate ?? "c"}?src=…</code>
        {s.sha256 ? "（带 sha256，安装前逐字节校验内容未被篡改）" : ""}。评级为
        <strong>{ratingBadge(rate ?? "")}</strong>（<code>rate</code> 是唯一评级字段，
        {rateLabel(rate)}由它推导）；每类评级有宽 / 严两个子字母，
        由源地址的 sha256 取模 2 确定性选出，同一源永远得到同一个字母。旧的无字母裸地址
        `ppp://&lt;peer&gt;/&lt;item&gt;` 已废除。交给播放器 APP 后先展示源信息与评级，经你确认才导入。
        {isAdult && (
          <>
            {" "}
            该源评级为 <strong>NC-17 · 仅限成人</strong>：未开启成人开关的播放器会拒绝导入。
          </>
        )}
      </p>
    </div>
  );
}
