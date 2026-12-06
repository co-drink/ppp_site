"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";

type CopyState = "idle" | "ok" | "fail";

/**
 * 卡片底部弱化的「原始地址」行（取代原先的文字按钮「复制源地址」）：
 *
 * - 结构：标签「原始地址」+ **单行省略**的地址 + 右侧纯图标复制按钮。
 *   **没有展开/收起**，不向用户展示完整地址（要看完整地址走上面的导入链接行）。
 * - 视觉弱于上面的导入链接行：等宽 11px、次要色 `var(--muted)`、无边框/无背景强调。
 * - SSR 明文闸（Kevin 定）：首页 SSR HTML / RSC payload 不得出现 `ppp://` 明文，
 *   所以服务端只下发 hex 的 `code`；明文只在 **`useEffect` 里解码**（SSR 首屏为空占位）。
 * - 解码完成前用 `\u00a0` 占位保持行高，占位 → 地址切换不抖动。
 * - 复制走 `copyText()`，成功图标临时换 `check`，状态行 `role=status` + `aria-live=polite`
 *   输出「已复制」/「复制失败」（min-height 预留，绝不静默）；按钮点击目标 44×44。
 */
export default function OriginalUrlRow({
  code,
}: {
  /** hex 编码的原始地址（与其它卡片组件同口径，避免明文进 SSR HTML）。 */
  code: string;
}) {
  /** 明文只由 useEffect 在浏览器端解码写入（SSR 首屏为空串 → 不进 HTML/RSC）。 */
  const [plain, setPlain] = useState("");
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setPlain(hexDecode(code));
  }, [code]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function onCopy() {
    if (!plain) return;
    const ok = await copyText(plain);
    setState(ok ? "ok" : "fail");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1500 : 2400);
  }

  return (
    <span className="original-url" data-testid="original-url-row">
      <span className="original-url-main">
        <span className="original-url-label">原始地址</span>
        <span className="original-url-text" data-testid="original-url-text">
          {/* 解码完成前用 \u00a0 占位保持行高；永远单行省略，无展开态 */}
          {plain || "\u00a0"}
        </span>
        <button
          type="button"
          className="icon-btn original-url-copy"
          onClick={() => void onCopy()}
          aria-label="复制原始地址"
          title="复制原始地址"
          data-testid="original-url-copy"
        >
          <Icon name={state === "ok" ? "check" : "content_copy"} size={18} />
        </button>
      </span>
      {/* 反馈行：常驻一行（min-height 预留，出现/消失不抖动），role=status 播报 */}
      <span
        className="original-url-status"
        role="status"
        aria-live="polite"
        data-state={state}
        data-testid="original-url-status"
      >
        {state === "ok" ? "已复制" : state === "fail" ? "复制失败" : ""}
      </span>
    </span>
  );
}
