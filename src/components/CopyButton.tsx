"use client";

import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import { useToast } from "@/components/Toast";

/**
 * 卡片上的弱化复制按钮（次要色、小字号、极浅边框，不抢主按钮视线）。
 *
 * - `code` 是 hex 编码后的复制值：首页 HTML 不允许出现源地址明文，
 *   浏览器里解码后再写剪贴板；完整值也可从 DOM 的 `data-copy` 读到。
 * - 触控目标 ≥44×44（靠 padding / min-height 达成）。
 * - 成败反馈走**全局 toast**：`notify("已复制")` / `notify("复制失败", "error")`。
 *   按钮文字恒为 `label`，不再原地改写（原「文字翻成已复制」的原位反馈已交棒），
 *   也就不必再留 `data-state` 与配套的失败态配色 —— 绝不静默由 toast 保证。
 */
export default function CopyButton({
  code,
  label = "复制",
  className = "",
}: {
  code: string;
  label?: string;
  className?: string;
}) {
  const { notify } = useToast();

  async function onClick() {
    const ok = await copyText(hexDecode(code));
    notify(ok ? "已复制" : "复制失败", ok ? "ok" : "error");
  }

  return (
    <button
      type="button"
      className={`copy-chip${className ? ` ${className}` : ""}`}
      data-copy={code}
      onClick={() => void onClick()}
    >
      {label}
    </button>
  );
}
