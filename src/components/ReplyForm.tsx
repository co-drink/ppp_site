"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ReplyForm({ postId }: { postId: number }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/replies", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ post_id: postId, body }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? `回复失败（HTTP ${res.status}）`);
        return;
      }
      setBody("");
      router.refresh();
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form" onSubmit={onSubmit} style={{ marginTop: 14 }}>
      <div className="field">
        <label htmlFor={`reply-${postId}`}>回复（纯文本）</label>
        <textarea
          id={`reply-${postId}`}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={5000}
          placeholder="写下你的回复（≤5000 字，纯文本）"
          required
          style={{ whiteSpace: "pre-wrap", minHeight: 90 }}
        />
      </div>
      {error && <div className="form-error">{error}</div>}
      <div>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "提交中…" : "回复"}
        </button>
      </div>
    </form>
  );
}
