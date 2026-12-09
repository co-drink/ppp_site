"use client";

import Icon from "@/components/Icon";

/**
 * FUEL 计量单位的**图形标识**（Kevin 2026-12-09：UI 里的「FUEL」字样用油桶图标代替）。
 *
 * 用法：紧跟在数字后面当单位用 —— `1 ⛽`、`1000 ⛽`。
 * 可访问性：图标带 `role="img" aria-label="FUEL"`，读屏仍读作「FUEL」，
 * 不会因为换成图形而丢掉单位含义；鼠标悬停 `title` 也给出文字。
 * 纯展示组件（`"use client"` 只为能在客户端交互组件里直接引用）。
 */
export default function FuelIcon({ size = 16 }: { size?: number }) {
  return (
    <span className="fuel-icon" role="img" aria-label="FUEL" title="FUEL">
      <Icon name="oil_barrel" size={size} />
    </span>
  );
}
