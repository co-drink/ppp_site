"use client";

import type { ReactNode } from "react";
import { openSubmitDialog, type SubmitMode } from "@/lib/submit-dialog";

/**
 * 提交入口按钮（取代所有指向 `/submit` 的 `<Link>`）。
 *
 * 首页 / 区块是 server component，不能直接挂 onClick —— 统一包这层 client trigger，
 * 点击即 `openSubmitDialog(mode)`，由根布局的 `SubmitDialogHost` 渲染模态。
 * 样式沿用原链接的 class（`.btn` / `.icon-btn`），读屏语义走 `ariaLabel`。
 */
export default function SubmitTrigger({
  mode,
  className,
  children,
  ariaLabel,
  testid,
}: {
  mode: SubmitMode;
  className?: string;
  children?: ReactNode;
  ariaLabel?: string;
  testid?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      aria-label={ariaLabel}
      // 图标按钮补一个 hover 提示（ariaLabel 有值时才出现，纯装饰按钮不受影响）
      title={ariaLabel}
      aria-haspopup="dialog"
      data-testid={testid}
      onClick={(e) => {
        // 先聚焦自己再打开：合成点击 / 键盘激活时 activeElement 未必已经是本按钮，
        // 而 openSubmitDialog 记的是 document.activeElement（关闭后焦点要还给它）。
        e.currentTarget.focus();
        openSubmitDialog(mode);
      }}
    >
      {children}
    </button>
  );
}
