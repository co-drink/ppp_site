"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const PROTOCOL_OPTIONS = [
  { value: "l0", label: "PPP L0（静态 JSON）" },
  { value: "hpp", label: "HPP（L1 插件）" },
];

const CONTENT_OPTIONS = [
  { value: "live", label: "live（直播）" },
  { value: "vod", label: "vod（点播）" },
  { value: "mixed", label: "mixed（混合）" },
];

export default function SubmitForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState("l0");
  const [url, setUrl] = useState("");
  const [contentType, setContentType] = useState("live");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, protocol, url, content_type: contentType, description }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? `提交失败（HTTP ${res.status}）`);
        return;
      }
      setDone(true);
      router.refresh();
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="notice" role="status">
        ✅ 已提交，等待审核。审核通过前不会公开展示。
      </div>
    );
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="row-2">
        <div className="field">
          <label htmlFor="src-name">名称</label>
          <input
            id="src-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="源名称（≤80 字）"
            required
          />
        </div>
        <div className="field">
          <label htmlFor="src-protocol">协议</label>
          <select
            id="src-protocol"
            value={protocol}
            onChange={(e) => setProtocol(e.target.value)}
          >
            {PROTOCOL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="src-url">订阅 URL（必须 https://）</label>
        <input
          id="src-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          maxLength={500}
          placeholder="https://…"
          required
        />
      </div>
      <div className="field">
        <label htmlFor="src-content">内容类型</label>
        <select
          id="src-content"
          value={contentType}
          onChange={(e) => setContentType(e.target.value)}
        >
          {CONTENT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="src-desc">描述</label>
        <textarea
          id="src-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={5000}
          placeholder="这个源提供什么内容（≤5000 字）"
          style={{ minHeight: 100 }}
        />
      </div>
      {error && <div className="form-error">{error}</div>}
      <div>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "提交中…" : "提交审核"}
        </button>
      </div>
    </form>
  );
}
