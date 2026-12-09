"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";

type CopyState = "idle" | "ok" | "fail";

/**
 * 卡片底部弱化的「原始地址」行（取代原先的文字按钮「复制源地址」）：
 *
 * - 结构：标签「原始地址」+ **单行省略**的地址 + 右侧纯图标复制按钮。
 *   **没有展开/收起**，不向用户展示完整地址（要看完整地址走上面的导入链接行）。
 * - 视觉弱于上面的导入链接行：等宽 11px、次要色 `var(--muted)`、无边框/无背景强调；
 *   复制图标 16px（比核心行的 18px 再降一档，点击区仍 44×44）。
 * - SSR 明文闸（Kevin 定）：首页 SSR HTML / RSC payload 不得出现 `ppp://` 明文，
 *   所以服务端只下发 hex 的 `code`；明文只在 **`useEffect` 里解码**（SSR 首屏为空占位）。
 * - 解码完成前用 `\u00a0` 占位保持行高，占位 → 地址切换不抖动。
 * - 复制走 `copyText()`，成功图标临时换 `check`，成败文案（「已复制」/「复制失败」）
 *   改由**全局 toast** 输出（`ToastProvider` 的 `role=status` + `aria-live=polite`，
 *   绝不静默）；本行不再渲染原位反馈行 —— 顺带删掉「绝对定位反馈层 + 反馈出现时
 *   临时隐藏标签」这套 hack，行高/宽度从头到尾只有一个来源。
 *   按钮点击目标 44×44。
 */
export default function OriginalUrlRow({
  code,
}: {
  /** hex 编码的原始地址（与其它卡片组件同口径，避免明文进 SSR HTML）。 */
  code: string;
}) {
  /** 明文只由 useEffect 在浏览器端解码写入（SSR 首屏为空串 → 不进 HTML/RSC）。 */
  const [plain, setPlain] = useState("");
  /** 只驱动**图标**（content_copy ⇄ check）；成败文案由全局 toast 承担。 */
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { notify } = useToast();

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
    // 成败文案走**全局 toast**（原位反馈行与「出现时隐藏标签」的 hack 已删）
    notify(ok ? "已复制" : "复制失败", ok ? "ok" : "error");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1500 : 2400);
  }

  return (
    <span className="original-url" data-testid="original-url-row">
      <span className="original-url-main">
        {/* 标签改成图标（Kevin 2026-12-09：文字不呈现，改用图标占位）；
            语义仍在：role=img + aria-label / title 都会读作「媒体源原始地址」 */}
        <span className="original-url-label" role="img" aria-label="媒体源原始地址" title="媒体源原始地址">
          <Icon name="public" size={14} />
        </span>
        <span className="original-url-text" data-testid="original-url-text">
          {/* 解码完成前用 \u00a0 占位保持行高；永远单行省略，无展开态 */}
          {plain || "\u00a0"}
        </span>
        <button
          type="button"
          className="icon-btn original-url-copy"
          onClick={() => void onCopy()}
          aria-label="复制媒体源原始地址"
          title="复制媒体源原始地址"
          data-testid="original-url-copy"
        >
          <Icon name={state === "ok" ? "check" : "content_copy"} size={16} />
        </button>
      </span>
    </span>
  );
}
