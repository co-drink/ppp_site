"use client";

import { useState } from "react";

/**
 * 钱包页的「我的邀请链接」：链接形如 `https://love3p.com/<sourceId>/<编码后的我的 id>`。
 *
 * 被邀请人打开该链接即种下邀请 cookie，**首次连接钱包**时绑定邀请关系；
 * 之后对方充值（USDC → FUEL）时，沿链向上最多 N 级分润（比例在 /admin 可改）。
 */
export default function InviteCard({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // 非 https / 无剪贴板权限：退回老办法
      const el = document.createElement("textarea");
      el.value = url;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      el.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <section className="card invite-card" data-testid="invite-card">
      <h2 className="card-title">邀请链接</h2>
      <p className="page-sub">
        对方从这条链接进来并连接钱包，就算你的邀请人；对方每充一笔 FUEL，你按层级拿返点（返点进 FUEL 余额，不足 1 按 1 算）。
      </p>
      <div className="invite-row">
        <code className="invite-url" data-testid="invite-url">
          {url}
        </code>
        <button type="button" className="btn" onClick={() => void copy()} data-testid="invite-copy">
          {copied ? "已复制" : "复制"}
        </button>
      </div>
    </section>
  );
}
