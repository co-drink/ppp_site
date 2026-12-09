"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";

type CopyState = "idle" | "ok" | "fail";

/**
 * 卡片核心行的「导入地址」块（满宽重排后与「导入到播放器」按钮**同一行**，
 * 上→下结构见 `SourcesTab`：头部 → 描述 → 核心行 → 底部弱化行）：
 *
 * - 首页 SSR HTML / RSC payload 里不允许出现 `ppp://` 明文（Kevin 定），
 *   所以服务端只下发 hex 的 `code`；明文在 **`useEffect` 里解码写进 state**
 *   （只在浏览器跑，SSR 首屏渲染空占位），render 期与 useState 初始值都拿不到明文。
 * - **始终全文显示**（Kevin 2026-12-07 覆盖原「收起单行省略 + 展开/收起」口径）：
 *   不再有 `expanded` / `toggle` / 展开收起按钮（原展开按钮的 data-testid 已全仓删除），等宽 12px、行高 22px、`word-break: break-all` +
 *   `overflow-wrap: anywhere`、可选中、无 nowrap / ellipsis；
 *   宽度决定行数（1280 约 2 行，窄屏 3–5 行），**文本块高度 = 行数 × 22px**。
 * - 行高与按钮的关系（Kevin 对齐口径）：`.card-core` 用 `align-items: stretch`，
 *   左侧地址块（≥44px 最小触控行）决定行高，右侧复制 /「导入到播放器」/ 管理员 edit
 *   一并伸满同高、上下沿对齐 —— 不再出现「文本 3 行、按钮还是 44px 小方块贴顶」。
 * - 复制按钮恒在（复制内容为完整明文 `plain`，与显示是否换行无关）；
 *   44×44 触控（min-height 44，实际随行高拉伸）。
 * - 用 Material Symbols 图标（`<Icon>`，内联 path，无外链字体/CDN），
 *   复制成功后图标临时换成 `check`，成败文案（「已复制」/「复制失败」）改由
 *   **全局 toast** 播报（`ToastProvider` 的 `role=status` + `aria-live=polite`，绝不静默）——
 *   本行不渲染原位反馈行，不为反馈预留高度。
 * - 视觉弱于主按钮「导入到播放器」：小字 + 次要色，主按钮仍是唯一主按钮。
 */
export default function ImportUriRow({
  code,
  trailing,
  notice,
}: {
  /** hex 编码的导入链接（与 ImportPlayerButton 的 `code` 一致，避免明文进 HTML）。 */
  code: string;
  /**
   * 复制成功后**追加**到 toast 的提醒（Kevin 2026-12-09：备用域名提示不再占卡片版面）。
   * 现在用来播「地址已更新（已含 N 个备用域名），请重新导入播放器」。
   */
  notice?: string | null;
  /**
   * 地址文本之后、复制钮之前的**行内槽位**（当前放「备用域名」圆形 i 按钮，Kevin 2026-12-09）。
   * 放在这里是因为它是「这一条链接」的附属信息入口，跟着链接走、不另占一行。
   */
  trailing?: ReactNode;
}) {
  /** 明文只由 useEffect 在浏览器端解码写入（SSR 首屏为空串 → 不进 HTML/RSC）。 */
  const [plain, setPlain] = useState("");
  /** 只驱动**图标**（content_copy ⇄ check）；成败文案由全局 toast 承担。 */
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { notify } = useToast();

  // 只在浏览器跑：挂载后解码一次，随后全文渲染地址本身。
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
    // 成败文案走**全局 toast**（本行不渲染原位反馈行，不为反馈预留高度）。
    // 带备用域名时，把「地址已更新、要重新导入」并入同一条 toast —— 用户此刻正好拿到了新地址。
    if (!ok) {
      notify("复制失败", "error");
    } else if (notice) {
      notify(`已复制。${notice}`, "ok");
    } else {
      notify("已复制", "ok");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1500 : 2400);
  }

  return (
    <div className="import-uri" data-testid="import-uri-row">
      <div className="import-uri-main">
        {/* 行首图标：与地址首行文字垂直对齐（.card-core .import-uri-icon 的 margin-top） */}
        <Icon name="link" size={16} className="import-uri-icon" />
        <span className="import-uri-text" data-testid="import-uri-text">
          {/* 解码完成前用   占位保持行高（44px），不显示「导入链接」文案 */}
          {plain || "\u00a0"}
        </span>
        <span className="import-uri-actions">
          {trailing && <span className="import-uri-trailing">{trailing}</span>}
          <button
            type="button"
            className="import-uri-btn"
            onClick={() => void onCopy()}
            aria-label="复制导入链接"
            title="复制导入链接"
            data-testid="import-uri-copy"
          >
            <Icon name={state === "ok" ? "check" : "content_copy"} size={14} />
          </button>
        </span>
      </div>
    </div>
  );
}
