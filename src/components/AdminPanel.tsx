"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { shortAddress } from "@/lib/format";
import SourceEditor from "./SourceEditor";
import AdminSourcesSection from "./AdminSourcesSection";
import AdminPlayersSection from "./AdminPlayersSection";

type PendingSource = {
  id: number;
  name: string;
  /** 自动识别结果；NULL = 自动识别失败。 */
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: string;
};

type AdminPost = {
  id: number;
  title: string;
  author_name: string | null;
  author_address: string | null;
  created_at: string;
  deleted_at: string | null;
  reply_count: number;
};

async function api(path: string, method: string, body?: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(path, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return { ok: true };
    const json = await res.json().catch(() => null);
    return { ok: false, error: json?.error ?? `HTTP ${res.status}` };
  } catch {
    return { ok: false, error: "网络错误" };
  }
}

function fmt(iso: string) {
  try {
    return new Date(iso).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false });
  } catch {
    return iso;
  }
}

/**
 * `?edit=<sourceId>`（源卡片管理员入口深链）：要自动展开的源 id。
 * 非数字 / 缺省一律 null（不猜、不报错）。Next 15 里 client component 用
 * `useSearchParams()` 必须被 Suspense 包住，否则 build 报 CSR bailout —— 见下方默认导出。
 */
function useEditTargetId(): number | null {
  const raw = useSearchParams().get("edit") ?? "";
  return /^\d+$/.test(raw) ? Number(raw) : null;
}

export default function AdminPanel(props: { pending: PendingSource[]; posts: AdminPost[] }) {
  // Suspense 边界只包「读 URL 参数」的这棵子树；fallback=null 表示参数读取不挂起页面。
  return (
    <Suspense fallback={null}>
      <AdminPanelInner {...props} />
    </Suspense>
  );
}

function AdminPanelInner({
  pending,
  posts,
}: {
  pending: PendingSource[];
  posts: AdminPost[];
}) {
  const router = useRouter();
  const editId = useEditTargetId();
  const [error, setError] = useState<string | null>(null);

  // —— 直录 active 源（跳过审核）——
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState("l0");
  const [url, setUrl] = useState("");
  const [contentType, setContentType] = useState("live");
  const [risk, setRisk] = useState("safe");
  const [description, setDescription] = useState("");
  const [okMsg, setOkMsg] = useState<string | null>(null);

  async function createActive(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOkMsg(null);
    const r = await api("/api/admin/sources", "POST", {
      name,
      protocol,
      url,
      content_type: contentType,
      description,
      risk_level: risk,
    });
    if (!r.ok) {
      setError(r.error ?? "创建失败");
      return;
    }
    setName("");
    setUrl("");
    setDescription("");
    setOkMsg("已直接新增为 active 源");
    router.refresh();
  }

  async function decide(id: number, action: "approve" | "reject") {
    setError(null);
    const r = await api(`/api/admin/sources/${id}`, "PATCH", { action });
    if (!r.ok) setError(r.error ?? "操作失败");
    router.refresh();
  }

  async function removePost(id: number) {
    if (!window.confirm("确认删除该帖？（软删 deleted_at）")) return;
    setError(null);
    const r = await api(`/api/posts/${id}`, "DELETE");
    if (!r.ok) setError(r.error ?? "删除失败");
    router.refresh();
  }

  return (
    <div>
      {error && <div className="form-error" style={{ marginBottom: 12 }}>{error}</div>}

      <section className="admin-section">
        <h2>新增 active 源（直录，跳过审核）</h2>
        <form className="form" onSubmit={createActive}>
          <div className="row-2">
            <div className="field">
              <label htmlFor="a-name">名称</label>
              <input
                id="a-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                required
                placeholder="ppp_fanmingming / ppp_bili_kn …"
              />
            </div>
            <div className="field">
              <label htmlFor="a-protocol">协议</label>
              <select id="a-protocol" value={protocol} onChange={(e) => setProtocol(e.target.value)}>
                <option value="l0">PPP L0</option>
                <option value="hpp">HPP</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="a-url">媒体源原始地址（https 绝对地址）</label>
            <input
              id="a-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              maxLength={500}
              placeholder="https://…"
              required
            />
          </div>
          <div className="row-2">
            <div className="field">
              <label htmlFor="a-content">内容类型</label>
              <select
                id="a-content"
                value={contentType}
                onChange={(e) => setContentType(e.target.value)}
              >
                <option value="live">live</option>
                <option value="vod">vod</option>
                <option value="mixed">mixed</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="a-risk">风险等级</label>
              <select id="a-risk" value={risk} onChange={(e) => setRisk(e.target.value)}>
                <option value="safe">safe</option>
                <option value="gray">gray</option>
              </select>
            </div>
          </div>
          <div className="field">
            <label htmlFor="a-desc">描述</label>
            <textarea
              id="a-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={5000}
              style={{ minHeight: 80 }}
            />
          </div>
          {okMsg && <div className="form-ok">{okMsg}</div>}
          <div>
            <button className="btn btn-primary" type="submit">
              新增 active 源
            </button>
          </div>
        </form>
      </section>

      <section className="admin-section">
        <h2>待审核源（pending：{pending.length}）</h2>
        {pending.length === 0 ? (
          <div className="notice">没有待审核的源。</div>
        ) : (
          pending.map((s) => (
            <div className="admin-row" key={s.id}>
              <div className="grow">
                <strong>{s.name}</strong>{" "}
                <span className="muted">
                  {[
                    s.protocol ? (s.protocol === "l0" ? "PPP L0" : "HPP") : "自动识别",
                    s.content_type, // 识别不出来就不显示这一段
                    s.risk_level,
                    shortAddress(s.submitted_by_address) ?? "匿名",
                    fmt(s.created_at),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                <div className="muted" style={{ wordBreak: "break-all" }}>
                  {s.url}
                </div>
              </div>
              <button className="btn btn-primary" type="button" onClick={() => decide(s.id, "approve")}>
                通过
              </button>
              <button className="btn" type="button" onClick={() => decide(s.id, "reject")}>
                拒绝
              </button>
              {/* 待审行同样可「编辑 + 保存并重新发布」（重新发布会直接置为 active）；
                  ?edit=<id> 命中本行时默认展开并滚动到可见 */}
              <SourceEditor
                source={s}
                onChanged={() => router.refresh()}
                defaultOpen={editId === s.id}
              />
            </div>
          ))
        )}
      </section>

      <AdminSourcesSection editId={editId} />

      <AdminPlayersSection />

      <section className="admin-section">
        <h2>讨论帖（{posts.length}）</h2>
        {posts.length === 0 ? (
          <div className="notice">还没有讨论帖。</div>
        ) : (
          posts.map((p) => (
            <div className="admin-row" key={p.id} style={p.deleted_at ? { opacity: 0.6 } : undefined}>
              <div className="grow">
                <strong>{p.title}</strong>{" "}
                {p.deleted_at && <span className="tag-deleted">已删除</span>}
                <div className="muted">
                  {p.author_name || shortAddress(p.author_address) || "匿名"} · {fmt(p.created_at)} ·{" "}
                  {p.reply_count} 条回复
                </div>
              </div>
              {!p.deleted_at && (
                <button className="btn btn-danger" type="button" onClick={() => removePost(p.id)}>
                  删除
                </button>
              )}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
