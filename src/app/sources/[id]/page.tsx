import { notFound } from "next/navigation";
import Link from "next/link";
import { buildImportUri, asRatingClass, importLetterFor, ratingBadge } from "@/lib/ppp-uri";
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
  protocol: string;
  url: string;
  content_type: string;
  description: string | null;
  risk_level: string;
  status: string;
  submitted_by_address: string | null;
  created_at: string;
  approved_at: string | null;
  sha256: string | null;
  /** @deprecated v1.0 起保留但不再写入；展示一律用 `rating_class`。 */
  mature: boolean;
  rating_class: string | null;
};

const PROTOCOL_LABEL: Record<string, string> = { l0: "PPP L0", hpp: "HPP" };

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

  // v1.0 字母表：导入深链 = ppp://<导入字母>?src=…[&sha256=…]（与 /api/sources 同口径）。
  const ratingClass = asRatingClass(s.rating_class);
  const ratingLetter = importLetterFor(s.url, ratingClass);
  const importUri = buildSourceImportUri(s.url, s.sha256, ratingClass);
  const isAdult = ratingClass === "nc17";

  return (
    <div>
      <p>
        <Link href="/?tab=sources">← 返回已服务的接口</Link>
      </p>
      <h1 className="page-title">{s.name}</h1>
      <div className="card-meta" style={{ marginBottom: 14 }}>
        <span className="badge badge-proto">{PROTOCOL_LABEL[s.protocol] ?? s.protocol}</span>
        <span className="badge">{s.content_type}</span>
        <span
          className={`badge badge-rating${ratingClass ? ` badge-rating-${ratingClass}` : " badge-rating-none"}`}
          data-testid="source-rating-badge"
          data-rating-class={ratingClass ?? "unrated"}
        >
          {ratingBadge(ratingLetter, ratingClass)}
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
            uri={buildImportUri(s.url, { ratingClass })}
            importUri={importUri}
            sha256={s.sha256}
          />
        </div>
        <div className="url-row url-row-sub">
          <code className="url-sub">{s.url}</code>
          <CopyButton value={s.url} label="复制订阅地址" />
        </div>
        <div className="card-desc">{s.description || "（无描述）"}</div>
      </div>

      <p className="page-sub" style={{ marginTop: 16 }}>
        导入深链的字母同时编码评级与形态：<code>ppp://{ratingLetter}?src=…</code>
        {s.sha256 ? "（带 sha256，安装前逐字节校验内容未被篡改）" : ""}。评级为
        <strong>{ratingBadge(ratingLetter, ratingClass)}</strong>；每类评级有宽 / 严两个子字母，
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
