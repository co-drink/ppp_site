import type { SourceStats } from "@/lib/source-stats";

/**
 * 卡片头部的两个统计小徽标（Kevin 2026-12-09）。
 *
 *  - 上：汉字「总」做成的 SVG 图标 + **片总量**
 *  - 下：汉字「今」做成的 SVG 图标 + `+` + **今日新增**
 *
 * 展示规则（Kevin 2026-12-09 追加：**两格都要有内容，缺值写「?」**）：
 *  - 每张卡片**恒出两格**；`items` / `dailyNew` 为 `null` 时那一格显示 `?`（不显示 0，0 是「确实没有」）；
 *  - 完全没有统计行的源（第三方 hpp / 未实现 stats）同样显示 `?`，保持视觉一致；
 *  - 估算值（estimate）在数字前加「约」；
 *  - 徽标刻意做小（13px 图标 / 11px 字），不参与主视觉层。
 *
 * 说明：本轮**先把「统计说明」弹层入口撤掉**（Kevin：以后再加入口），
 * 所以这里只做数字展示，不再带 `asOf` / 算法说明的交互；`?` 的含义靠 `title` / `aria-label` 说明。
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

/** 纯数字展示：≥10000 用「万」（1 位小数）省宽度，其余千分位。 */
function number(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}万`;
  return group(n);
}

/** 数字展示：estimate 加「约」前缀。 */
function fmt(n: number, confidence: "exact" | "estimate"): string {
  return `${confidence === "estimate" ? "约 " : ""}${number(n)}`;
}

export default function StatsBadges({ stats }: { stats: SourceStats | null }) {
  const totalKnown = stats !== null && stats.items !== null;
  const dailyKnown = stats !== null && stats.dailyNew !== null;

  // 缺值 ⇒ 「?」；两格都恒在（Kevin：都要有内容）
  const totalText = totalKnown ? fmt(stats.items as number, stats.confidenceItems) : "?";
  // 估算值把「约」放在 `+` 前面，读作「约 +150」而不是「+约150」
  const dailyText = dailyKnown
    ? `${stats.confidenceDaily === "estimate" ? "约 " : ""}+${number(stats.dailyNew as number)}`
    : "?";

  const totalTitle = totalKnown ? `片总量 ${group(stats.items as number)}` : "片总量 未知";
  const dailyTitle = dailyKnown ? `今日新增 ${group(stats.dailyNew as number)}` : "今日新增 未知";

  return (
    <div className="stats-badges" data-testid="source-stats-badges">
      <span
        className="stats-badge"
        data-unknown={totalKnown ? "false" : "true"}
        aria-label={totalTitle}
        title={totalTitle}
      >
        <Glyph char="总" />
        <b>{totalText}</b>
      </span>
      <span
        className="stats-badge"
        data-unknown={dailyKnown ? "false" : "true"}
        aria-label={dailyTitle}
        title={dailyTitle}
      >
        <Glyph char="今" />
        <b>{dailyText}</b>
      </span>
    </div>
  );
}
