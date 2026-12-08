"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import Icon from "@/components/Icon";

/**
 * 源卡片统计行（CR-源统计stats能力与日更口径 §3.3，Kevin 指定口径）：
 *
 * `片总量 1,638 · 今日 +12`，行尾常驻一枚「统计说明」图标（44×44 触控）。
 *  - `items === null` → **整行不渲染**（不显示「未知」占位，由调用方判断，本组件也兜一层）；
 *  - `confidenceItems === 'estimate'` → 数字前加「约」，≥10000 时用「万」（1 位小数）；
 *  - `dailyNew === null` → 省略「· 今日 +N」整段；
 *  - **数字旁不堆算法说明**：口径 / 截至时间 / 算法备注一律只放进弹层。
 *
 * 本组件不取数（数字由服务端算好传进来），也不引任何依赖：弹层复用全局 `.modal-backdrop` /
 * `.modal` 体系，Esc / 点遮罩关闭、打开时锁 body 滚动、关闭后焦点还给图标按钮。
 */

export type SourceStatsView = {
  items: number | null;
  dailyNew: number | null;
  confidenceItems: "exact" | "estimate";
  confidenceDaily: "exact" | "estimate";
  /** 算法一句话（落库的 algo_note）；空串时弹层退化成通用口径。 */
  algoNote: string;
  /** `asOf` 的人读格式（服务端按 Asia/Shanghai 预先格式化，避免 SSR / 客户端时区差异）。 */
  asOfText: string;
  /** 上次重算失败 → 弹层多一句「本次为旧数据」。 */
  failed: boolean;
};

/** 千分位（不依赖 Intl：SSR 与客户端逐字节一致）。 */
function group(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * 统计数字的展示形态：
 *  - `exact` → 千分位整数（`1,638`）；
 *  - `estimate` → 前缀「约」，≥10000 用「万」并保留 1 位小数（`约 1.1 万`）。
 */
export function fmtStatCount(n: number, confidence: "exact" | "estimate"): string {
  if (confidence === "estimate") {
    if (n >= 10000) return `约 ${(n / 10000).toFixed(1)} 万`;
    return `约 ${group(n)}`;
  }
  return group(n);
}

/**
 * 卡片统计行。`stats.items === null` 时返回 null（整行不渲染 —— 不显示「未知」）。
 */
export default function SourceStatsRow({ stats }: { stats: SourceStatsView }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();

  const items = stats.items;
  if (items === null) return null;

  // 打开：锁 body 滚动 + 焦点移进面板；关闭（卸载）：恢复滚动 + 焦点还给图标按钮。
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      const btn = buttonRef.current;
      if (btn && document.contains(btn)) btn.focus();
    };
  }, [open]);

  // Esc 关闭（轻量弹层：不做焦点陷阱，语义仍是 dialog）
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // 点遮罩关闭：起点必须就在遮罩上（从面板里拖出来松手不误关）
  function onBackdropMouseDown(e: MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget) return;
    setOpen(false);
  }

  const dailySegment =
    stats.dailyNew === null
      ? null
      : `今日 ${stats.confidenceDaily === "estimate" ? "约 " : ""}+${group(stats.dailyNew)}`;

  return (
    <div className="source-stats" data-testid="source-stats">
      <p className="source-stats-nums" data-testid="source-stats-nums">
        <span>片总量 {fmtStatCount(items, stats.confidenceItems)}</span>
        {dailySegment && <span aria-hidden="true"> · </span>}
        {dailySegment && <span>{dailySegment}</span>}
      </p>
      <button
        ref={buttonRef}
        type="button"
        className="icon-btn source-stats-info"
        aria-label="统计说明"
        title="统计说明"
        data-testid="source-stats-info"
        onClick={() => setOpen(true)}
      >
        <Icon name="info" size={16} />
      </button>

      {open && (
        <div
          className="modal-backdrop"
          onMouseDown={onBackdropMouseDown}
          onClick={onBackdropMouseDown}
        >
          <div
            ref={panelRef}
            className="modal stats-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            data-testid="source-stats-modal"
          >
            <h3 id={titleId}>统计说明</h3>
            <p className="stats-note">
              统计口径：条目数取自
              {stats.algoNote || "本站服务端读取的源文档"}；日更为最近 24 小时新增条目数。数据截至
              {stats.asOfText}，同一源每 24 小时最多取数一次（由首次访问触发，不在浏览器端统计）。
            </p>
            {stats.failed && (
              <p className="stats-stale" data-testid="source-stats-stale">
                本次为旧数据。
              </p>
            )}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
