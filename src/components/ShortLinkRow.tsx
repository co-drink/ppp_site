"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";

type CopyState = "idle" | "ok" | "fail";

/**
 * 卡片底部弱化行里的**可见短链**行（接在「原始地址」之后）：
 *
 * - 展示 `love3p.com/<sourceId>`（**纯文本**展示；值仍按卡片惯例走 hex 下发、
 *   浏览器端 useEffect 解码 —— 首页 SSR 明文闸的口径不变，短链字面量不含 `ppp://`）。
 * - **点击复制**：点文字或点右侧纯图标按钮都走同一条 `copyText()`，成败文案由**全局 toast**
 *   承担（`ToastProvider`），不新造按钮样式 —— 结构 / 类名复用 `.original-url` 那一行，
 *   只多一个 `.short-link` 修饰类（用途：放不下时**整段换行**，不缩字、不出省略号）。
 * - 复制值 = `love3p.com/<sourceId>`（不带 scheme，与卡片上展示的字面量一致）。
 */
export default function ShortLinkRow({ code }: { code: string }) {
  /** 明文只由 useEffect 在浏览器端解码写入（与其它卡片组件同口径）。 */
  const [plain, setPlain] = useState("");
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
    notify(ok ? "已复制" : "复制失败", ok ? "ok" : "error");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1500 : 2400);
  }

  return (
    <span className="original-url short-link" data-testid="source-short-link">
      <span className="original-url-main">
        <span className="original-url-label">短链</span>
        {/* 纯文本（可选中）；点击即复制 —— 键盘可达性由右侧图标按钮承担 */}
        <span
          className="original-url-text"
          data-testid="source-short-link-text"
          title="点击复制短链"
          onClick={() => void onCopy()}
        >
          {plain || "\u00a0"}
        </span>
        <button
          type="button"
          className="icon-btn original-url-copy"
          onClick={() => void onCopy()}
          aria-label="复制短链"
          title="复制短链"
          data-testid="source-short-link-copy"
        >
          <Icon name={state === "ok" ? "check" : "content_copy"} size={16} />
        </button>
      </span>
    </span>
  );
}
