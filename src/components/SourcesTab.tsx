import Link from "next/link";
import { query } from "@/lib/db";
import { fmtTime, shortAddress } from "@/lib/format";
import CopyButton from "@/components/CopyButton";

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
};

const PROTOCOL_LABEL: Record<string, string> = { l0: "PPP L0", hpp: "HPP" };

export default async function SourcesTab() {
  const rows = await query<SourceRow>(
    "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at " +
      "from sources where status = 'active' order by created_at desc"
  );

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
      <div className="card-list">
        {rows.map((s) => (
          <article className="card" key={s.id}>
            <div className="card-head">
              <h3>
                <Link href={`/sources/${s.id}`}>{s.name}</Link>
              </h3>
              <span className="badge badge-proto">{PROTOCOL_LABEL[s.protocol] ?? s.protocol}</span>
              <span className="badge">{s.content_type}</span>
              <span className={`risk risk-${s.risk_level === "safe" ? "safe" : "gray"}`}>
                {s.risk_level}
              </span>
            </div>
            <div className="url-row">
              <code>{s.url}</code>
              <CopyButton value={s.url} />
            </div>
            <div className="card-meta">
              <span>提交者 {shortAddress(s.submitted_by_address) ?? "—"}</span>
              <span>{fmtTime(s.created_at)}</span>
              <Link href={`/sources/${s.id}`}>查看详情 →</Link>
            </div>
          </article>
        ))}
      </div>
      <p style={{ marginTop: 18 }}>
        <Link className="btn btn-primary" href="/submit">
          提交新源
        </Link>
      </p>
    </div>
  );
}
