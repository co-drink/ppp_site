"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";

type State = "idle" | "ok" | "fail";

/**
 * 卡片上的弱化复制按钮（次要色、小字号、极浅边框，不抢主按钮视线）。
 *
 * - `code` 是 hex 编码后的复制值：首页 HTML 不允许出现源地址明文，
 *   浏览器里解码后再写剪贴板；完整值也可从 DOM 的 `data-copy` 读到。
 * - 触控目标 ≥44×44（靠 padding / min-height 达成）。
 * - 复制成功原地变「已复制」1.5s；失败提示「复制失败」，绝不静默。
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
  const [state, setState] = useState<State>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function onClick() {
    const ok = await copyText(hexDecode(code));
    setState(ok ? "ok" : "fail");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), ok ? 1500 : 2400);
  }

  return (
    <button
      type="button"
      className={`copy-chip${className ? ` ${className}` : ""}`}
      data-copy={code}
      onClick={() => void onClick()}
      data-state={state}
    >
      {state === "ok" ? "已复制" : state === "fail" ? "复制失败" : label}
    </button>
  );
}
