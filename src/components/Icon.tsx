import { MATERIAL_SYMBOLS, MATERIAL_SYMBOL_VIEW_BOX, type MaterialSymbolName } from "@/lib/material-symbols";

/**
 * 内联 Material Symbols 图标（server-safe：无 "use client"，可在 RSC / client 组件里用）。
 *
 * 图标数据来自 `src/lib/material-symbols.ts`（Google Material Symbols，Apache-2.0，
 * 官方 symbols/web/<name>/materialsymbolsoutlined/<name>_24px.svg 的 path 原值），
 * 全部内联渲染，不引任何外链字体 / CDN。
 *
 * 用法：<Icon name="expand_more" size={20} title="展开" />
 * - 不传 `title`：装饰性图标，`aria-hidden` + `focusable="false"`；
 * - 传 `title`：加 `<title>`，role="img"，不 aria-hidden。
 */
export default function Icon({
  name,
  size = 20,
  title,
  className,
}: {
  name: MaterialSymbolName;
  /** 边长 px（宽高相等），默认 20。 */
  size?: number;
  /** 无障碍标题；缺省时图标对读屏隐藏（由按钮的 aria-label 承担语义）。 */
  title?: string;
  className?: string;
}) {
  const d = MATERIAL_SYMBOLS[name];
  return (
    <svg
      viewBox={MATERIAL_SYMBOL_VIEW_BOX}
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      focusable="false"
      className={className ? `ms-icon ${className}` : "ms-icon"}
    >
      {title ? <title>{title}</title> : null}
      <path d={d} />
    </svg>
  );
}
