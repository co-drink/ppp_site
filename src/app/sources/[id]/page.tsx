import { notFound } from "next/navigation";
import Link from "next/link";
import { queryOne } from "@/lib/db";
import { fmtTime, shortAddress } from "@/lib/format";
import CopyButton from "@/components/CopyButton";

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

  return (
    <div>
      <p>
        <Link href="/?tab=sources">← 返回已服务的接口</Link>
      </p>
      <h1 className="page-title">{s.name}</h1>
      <div className="card-meta" style={{ marginBottom: 14 }}>
        <span className="badge badge-proto">{PROTOCOL_LABEL[s.protocol] ?? s.protocol}</span>
        <span className="badge">{s.content_type}</span>
        <span className={`risk risk-${s.risk_level === "safe" ? "safe" : "gray"}`}>
          {s.risk_level}
        </span>
        <span>提交者 {shortAddress(s.submitted_by_address) ?? "—"}</span>
        <span>提交于 {fmtTime(s.created_at)}</span>
        {s.approved_at && <span>上线于 {fmtTime(s.approved_at)}</span>}
      </div>

      <div className="card">
        <div className="url-row">
          <code>{s.url}</code>
          <CopyButton value={s.url} />
        </div>
        <div className="card-desc">{s.description || "（无描述）"}</div>
      </div>

      <p className="page-sub" style={{ marginTop: 16 }}>
        订阅地址可直接复制到支持 PPP 的播放器。
      </p>
    </div>
  );
}
