"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import Icon from "@/components/Icon";

/**
 * 卡片核心区的**地址块**（`uri-block`）。
 *
 * 结构（Kevin 2026-12-09 重排后定稿）：
 * ```
 * .uri-block
 * ├─ .uri-line    → .uri-icon（链接图标） + .uri-text（可折叠）
 * └─ .uri-toggle  → 折叠态且溢出时出现的「展开 / 收起」图标（无文字）
 * ```
 * 行为：
 * - **折叠态**（默认）：`.uri-text` 高度 = 2 行（44px），与右侧主按钮几乎同高、上下对齐；
 *   内容超长时溢出隐藏，右下角出现展开图标；
 * - **展开态**：`.uri-text` 高度随内容（可很高），展开图标仍在同一位置（复制按钮左侧），
 *   只是随文本块下移 —— 它的定位是「块内右下角」，不是固定在视口某处；
 * - 只有**真的溢出**才显示图标（短地址不出图标，避免无意义的开关）。
 *
 * 明文只在浏览器端 `hexDecode` 解出（SSR / RSC 里没有 `ppp://`）。
 */
export default function UriBlock({ code }: { code: string }) {
  const [plain, setPlain] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setPlain(hexDecode(code));
    setExpanded(false);
  }, [code]);

  /** 折叠态下量「内容是否超过 2 行」；展开态不量（量了必然相等）。 */
  const measure = useCallback(() => {
    if (expanded) return;
    const el = textRef.current;
    if (!el) return;
    setOverflowing(el.scrollHeight > el.clientHeight + 2);
  }, [expanded]);

  useEffect(() => {
    measure();
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [measure, plain]);

  return (
    <div className="uri-block" data-testid="uri-block">
      <div className="uri-line">
        <Icon name="link" size={14} className="uri-icon" />
        <span
          ref={textRef}
          className="uri-text"
          data-testid="uri-text"
          data-expanded={expanded ? "true" : "false"}
        >
          {/* 解码完成前用不换行空格占位，保持 2 行高度不塌陷 */}
          {plain || "\u00a0"}
        </span>
      </div>
      {(overflowing || expanded) && (
        <button
          type="button"
          className="uri-toggle"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? "收起导入地址" : "展开导入地址"}
          title={expanded ? "收起" : "展开"}
          data-testid="uri-toggle"
        >
          <Icon name={expanded ? "expand_less" : "expand_more"} size={16} />
        </button>
      )}
    </div>
  );
}
