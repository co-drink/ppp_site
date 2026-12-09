import Icon from "@/components/Icon";
import { fmtAgo, isZeroAddress, shortAddress, type TimeInput } from "@/lib/format";

/**
 * 卡片元信息行（媒体源卡片 / 播放器卡片共用）：`👤 {掩码地址} · {相对时间}`。
 *
 * - 「发布者」三字已改为官方 Material Symbols `person` 图标（Kevin 2026-12-08 口径）：
 *   可见文本零「发布者」，语义由图标容器承担 ——
 *   `<span class="card-publisher-icon" role="img" aria-label="发布者">`（本组件选用方案 A：
 *   容器给 role="img" + aria-label，内部 Icon 不传 title ⇒ aria-hidden，避免嵌套两个 img 角色）。
 *   读屏读到的仍是「发布者 <地址> · <时间>」，与改前一致。
 * - 地址用 `shortAddress()` 掩码（`0x1234…abcd`）；`title` 给完整地址便于核对。
 * - 无地址时不编造：由调用方给 `fallback` 文案（媒体源「匿名提交」/ 播放器「团队录入」），
 *   此时**不渲染 title**。
 * - 全零地址（`0x000…000`，seed 库真值，非 NULL）同样视为「未提供」⇒ 走 fallback，
 *   不给用户看 `0x0000…0000`。
 * - 视觉：12px + `var(--muted)` 小字，弱于卡片主按钮；允许折行。
 *   图标 16px、`line-height:0` 容器 ⇒ 不把行盒顶高，`.card-foot` 两段 44px 等高不受影响。
 */
export default function PublisherMeta({
  address,
  at,
  fallback,
}: {
  /** 提交人地址（仅用于**生成掩码**；完整值不落 DOM）。 */
  address: string | null | undefined;
  /** 发布时间（`created_at`：string / Date / 时间戳均可）。 */
  at: TimeInput;
  /** 无地址时的占位文案，不编造地址。 */
  fallback: string;
}) {
  const masked = isZeroAddress(address) ? null : shortAddress(address);
  return (
    // title 也用掩码：**绝不**把完整钱包地址放进 DOM 属性（Kevin 2026-12-09 指出 alt/title 泄露）
    <p className="card-publisher" data-testid="card-publisher" title={masked ?? undefined}>
      <span className="card-publisher-icon" role="img" aria-label="发布者">
        <Icon name="person" size={16} />
      </span>
      {masked ?? fallback} · {fmtAgo(at)}
    </p>
  );
}
