import { notFound } from "next/navigation";
import Link from "next/link";
import { buildImportUri } from "@/lib/ppp-uri";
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
  mature: boolean;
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

  // 服务端渲染时就生成导入深链：有 sha256 → 带哈希的 ppp://a?src=…&sha256=…，
  // 无 sha256 → 退回 ppp://i/<host>/<path>（与 /api/sources 的 importUri 同口径）；
  // （v0.8.1）mature:true → 成人导入 ppp://x?src=…（无 path，成人标记不走 query）。
  const isMature = s.mature === true;
  const importUri = buildSourceImportUri(s.url, s.sha256, isMature);

  return (
    <div>
      <p>
        <Link href="/?tab=sources">← 返回已服务的接口</Link>
      </p>
      <h1 className="page-title">{s.name}</h1>
      <div className="card-meta" style={{ marginBottom: 14 }}>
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
        <span>提交者 {shortAddress(s.submitted_by_address) ?? "—"}</span>
        <span>提交于 {fmtTime(s.created_at)}</span>
        {s.approved_at && <span>上线于 {fmtTime(s.approved_at)}</span>}
      </div>

      <div className="card">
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
        <div className="card-desc">{s.description || "（无描述）"}</div>
      </div>

      <p className="page-sub" style={{ marginTop: 16 }}>
        有内容哈希时深链是 <code>ppp://a?src=…&amp;sha256=…</code>（携带 sha256，安装前逐字节校验内容未被篡改）；
        没有哈希时退回 <code>ppp://i/cdn.jsdelivr.net/gh/…</code>——与上面的 https 订阅地址是同一个源，只是去掉
        scheme、加上 <code>i/</code> 保留前缀。交给播放器 APP 后先展示源信息与风险等级，经你确认才导入，不会直接当播放地址用。
        {isMature && (
          <>
            {" "}
            该源被标记为<strong>成人内容</strong>：深链用成人导入形态 <code>ppp://x?src=…</code>（无 path，成人标记不写进
            query），未开启成人开关的播放器会拒绝导入。
          </>
        )}
      </p>
    </div>
  );
}
