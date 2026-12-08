"use client";

import { copyText } from "@/lib/clipboard";
import { useToast } from "@/components/Toast";

/**
 * 落地页的「复制导入地址」按钮。
 *
 * - 复用全站同一套 `copyText()`（navigator.clipboard → execCommand 回退）与
 *   **全局 toast**（`ToastProvider` 的 role=status）回报成败，绝不静默；
 * - 按钮文字恒定，不原地改写成「已复制」（原位反馈已交棒给 toast，与卡片上的
 *   `CopyButton` / `ImportUriRow` 同一口径）；
 * - `uri` 由 server component 传入，直接当 props 用（不是 hex 编码的 `code`：
 *   这里本来就是**要给用户看**的地址，页面里也已经明文渲染了 `<code>`）。
 */
export default function CopyImportButton({ uri }: { uri: string }) {
  const { notify } = useToast();

  async function onClick() {
    const ok = await copyText(uri);
    notify(ok ? "已复制导入地址" : "复制失败，请长按地址手动复制", ok ? "ok" : "error");
  }

  return (
    <button
      type="button"
      className="btn shortlink-landing-copy"
      data-copy-length={uri.length}
      onClick={() => void onClick()}
    >
      复制导入地址
    </button>
  );
}
