"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";

type CopyState = "idle" | "ok" | "fail";

/**
 * 卡片底部的弱化「导入链接」行（P1）：
 *
 * - 首页 SSR HTML / RSC payload 里不允许出现 `ppp://` 明文（Kevin 定），
 *   所以收起态只渲染占位文案，**完整地址只在用户点「展开」的那一刻**
 *   由 `hexDecode(code)` 解码写进 state 再渲染——初始 HTML 里没有明文。
 * - 展开后：等宽 11–12px、次要色 var(--muted)、word-break: break-all、可选中；
 * - 复制走 `copyText()`（带 execCommand 兜底），成功/失败都在本行的
 *   `role="status"` 行里可见反馈（aria-live=polite），该行 min-height 预留，
 *   文案出现/消失都不抖动；绝不静默。
 * - 视觉弱于主按钮「导入到播放器」：小字 + 次要色 + 极浅虚线分隔，主按钮仍是唯一主按钮。
 */
export default function ImportUriRow({
  code,
  label = "导入链接",
}: {
  /** hex 编码的导入链接（与 ImportPlayerButton 的 `code` 一致，避免明文进 HTML）。 */
  code: string;
  label?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  /** 明文只在点击「展开」后写入；state 里存的始终是浏览器端解码结果。 */
  const [plain, setPlain] = useState("");
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function toggle() {
    if (!expanded) setPlain(hexDecode(code)); // 展开这一刻才解码
    setExpanded((v) => !v);
    setState("idle");
  }

  async function onCopy() {
    if (!plain) return;
    const ok = await copyText(plain);
    setState(ok ? "ok" : "fail");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1500 : 2400);
  }

  return (
    <div className="import-uri" data-testid="import-uri-row" data-expanded={expanded}>
      <div className="import-uri-main">
        <span
          className={expanded ? "import-uri-text import-uri-text-full" : "import-uri-text"}
          data-testid="import-uri-text"
        >
          {/* 收起态只写「导入链接」（窄卡片里长句会被省略号截断）；提示语由「展开」按钮 + aria-label 承担 */}
          {expanded ? plain : label}
        </span>
        <span className="import-uri-actions">
          <button
            type="button"
            className="import-uri-btn"
            onClick={toggle}
            aria-expanded={expanded}
            aria-label={expanded ? "收起导入链接" : "展开查看完整地址"}
            data-testid="import-uri-toggle"
          >
            {expanded ? "收起" : "展开"}
          </button>
          {expanded && (
            <button
              type="button"
              className="import-uri-btn"
              onClick={() => void onCopy()}
              data-testid="import-uri-copy"
            >
              复制
            </button>
          )}
        </span>
      </div>
      {/* 反馈行：常驻一行（min-height 预留，出现/消失不抖动），role=status 播报 */}
      <span
        className="import-uri-status"
        role="status"
        aria-live="polite"
        data-state={state}
        data-testid="import-uri-status"
      >
        {state === "ok" ? "已复制" : state === "fail" ? "复制失败" : ""}
      </span>
    </div>
  );
}
