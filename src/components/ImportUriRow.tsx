"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";

type CopyState = "idle" | "ok" | "fail";

/**
 * 卡片核心行的「导入地址」块（P1；满宽重排后与「导入到播放器」按钮**同一行**，
 * 上→下结构见 `SourcesTab`：头部 → 描述 → 核心行 → 底部弱化行）：
 *
 * - 首页 SSR HTML / RSC payload 里不允许出现 `ppp://` 明文（Kevin 定），
 *   所以服务端只下发 hex 的 `code`；明文在 **`useEffect` 里解码写进 state**
 *   （只在浏览器跑，SSR 首屏渲染空占位），render 期与 useState 初始值都拿不到明文。
 * - 收起态：直接显示地址本身，单行省略（`.import-uri-text` nowrap+ellipsis），
 *   解码完成前用 ` ` 占位保持行高，**不回退成「导入链接」文案**。
 * - 展开态：等宽 11–12px、次要色 var(--muted)、word-break: break-all、可选中。
 * - 展开/收起**两态都渲染复制按钮**（复制内容恒为完整明文 `plain`，与显示是否截断无关）。
 * - 三个按钮（展开/收起/复制）用 Material Symbols 图标（`<Icon>`，内联 path，
 *   无外链字体/CDN），点击目标 44×44；复制成功后图标临时换成 `check`，
 *   状态行仍输出「已复制」/「复制失败」（role=status + aria-live=polite，绝不静默）。
 * - 视觉弱于主按钮「导入到播放器」：小字 + 次要色（极浅虚线分隔在底部弱化行 .card-foot），
 *   主按钮仍是唯一主按钮。
 */
export default function ImportUriRow({
  code,
}: {
  /** hex 编码的导入链接（与 ImportPlayerButton 的 `code` 一致，避免明文进 HTML）。 */
  code: string;
}) {
  const [expanded, setExpanded] = useState(false);
  /** 明文只由 useEffect 在浏览器端解码写入（SSR 首屏为空串 → 不进 HTML/RSC）。 */
  const [plain, setPlain] = useState("");
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 只在浏览器跑：挂载后解码一次，收起态就能显示地址本身。
  useEffect(() => {
    setPlain(hexDecode(code));
  }, [code]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function toggle() {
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
        {/* 行首图标：让「这是一条地址」在收起/展开两态都可见（行内 svg 计数收起 2 / 展开 3）。 */}
        <Icon name="link" size={16} className="import-uri-icon" />
        <span
          className={expanded ? "import-uri-text import-uri-text-full" : "import-uri-text"}
          data-testid="import-uri-text"
        >
          {/* 收起态：地址本身单行省略；解码完成前用 \u00a0 占位保持行高，不显示「导入链接」文案 */}
          {plain || "\u00a0"}
        </span>
        <span className="import-uri-actions">
          <button
            type="button"
            className="import-uri-btn"
            onClick={toggle}
            aria-expanded={expanded}
            aria-label={expanded ? "收起导入链接" : "展开查看完整地址"}
            title={expanded ? "收起导入链接" : "展开查看完整地址"}
            data-testid="import-uri-toggle"
          >
            <Icon name={expanded ? "expand_less" : "expand_more"} size={20} />
          </button>
          {/* 复制按钮**两态常驻**（Kevin 口径：地址【展开/收起】【复制】【导入到播放器】三控件任何状态都在）；
              收起态复制的仍是解码后的**完整导入链** `plain`（不是被省略的显示串）。 */}
          <button
            type="button"
            className="import-uri-btn"
            onClick={() => void onCopy()}
            aria-label="复制导入链接"
            title="复制导入链接"
            data-testid="import-uri-copy"
          >
            <Icon name={state === "ok" ? "check" : "content_copy"} size={20} />
          </button>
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
