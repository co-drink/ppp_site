import type { SourceStats } from "@/lib/source-stats";

/**
 * 卡片头部的两个统计小徽标（Kevin 2026-12-09：放在「增加当量」按钮左侧、上下排列）。
 *
 *  - 上：汉字「总」做成的 SVG 图标 + **片总量**
 *  - 下：汉字「今」做成的 SVG 图标 + `+` + **今日新增**
 *
 * 规则（沿用 CR-源统计口径）：
 *  - `items === null` → 整块不渲染（不显示「未知」占位）；
 *  - `dailyNew === null` → 只显示上面那一格；
 *  - 估算值（estimate）在数字前加「约」；
 *  - 徽标刻意做小（13px 图标 / 11px 字），不参与主视觉层。
 *
 * 说明：本轮**先把「统计说明」弹层入口撤掉**（Kevin：以后再加入口），
 * 所以这里只做数字展示，不再带 `asOf` / 算法说明的交互。
 */

/** 汉字 → 内联 SVG（用 text 节点，字形由系统字体渲染；`aria-hidden` 由外层 aria-label 兜）。 */
function Glyph({ char }: { char: "总" | "今" }) {
  return (
    <svg
      className="stats-glyph"
      viewBox="0 0 16 16"
      width="13"
      height="13"
      aria-hidden="true"
      focusable="false"
    >
      <text
        x="8"
        y="8"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="12.5"
        fill="currentColor"
      >
        {char}
      </text>
    </svg>
  );
}

/** 千分位（不依赖 Intl：SSR 与客户端逐字节一致）。 */
function group(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 数字展示：estimate 加「约」；≥10000 用「万」（1 位小数）省宽度。 */
function fmt(n: number, confidence: "exact" | "estimate"): string {
  const abs = Math.abs(n);
  if (abs >= 10000) {
    const wan = (n / 10000).toFixed(1).replace(/\.0$/, "");
    return `${confidence === "estimate" ? "约 " : ""}${wan}万`;
  }
  return `${confidence === "estimate" ? "约 " : ""}${group(n)}`;
}

export default function StatsBadges({ stats }: { stats: SourceStats | null }) {
  if (!stats || stats.items === null) return null;
  const total = fmt(stats.items, stats.confidenceItems);
  const daily =
    stats.dailyNew === null ? null : fmt(stats.dailyNew, stats.confidenceDaily);

  return (
    <div className="stats-badges" data-testid="source-stats-badges">
      <span className="stats-badge" aria-label={`片总量 ${stats.items}`} title={`片总量 ${group(stats.items)}`}>
        <Glyph char="总" />
        <b>{total}</b>
      </span>
      {daily !== null && (
        <span
          className="stats-badge"
          aria-label={`今日新增 ${stats.dailyNew}`}
          title={`今日新增 ${group(stats.dailyNew ?? 0)}`}
        >
          <Glyph char="今" />
          <b>
            +{daily}
          </b>
        </span>
      )}
    </div>
  );
}
