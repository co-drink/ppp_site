"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/Icon";
import type { MaterialSymbolName } from "@/lib/material-symbols";

/**
 * 固定底部标签栏（移动 + 桌面同一套，Kevin 2026-12-08 口径：导航弃顶部横排）。
 *
 * 只有两个去处，且此后不再增项 ⇒ 两项常驻视口底部拇指区，宽屏时两项居中
 * （参考稿 `nav-v2-desktop.html` 的 A 方案）。用真 `<Link>`：可收藏、可后退、
 * 交给 Next 客户端路由（不做 pushState 手写，保住 SEO 与无 JS 可用性）。
 *
 * 当前页判定：`/` → 媒体源；`/bunker` 与 `/posts/*` → Bunker；
 * 其它页（/terms /privacy /spec /about …）**两项都不高亮**。
 */
type Tab = { href: string; label: string; icon: MaterialSymbolName };

const TABS: Tab[] = [
  { href: "/", label: "媒体源", icon: "grid_view" },
  { href: "/bunker", label: "Bunker", icon: "chat" },
];

/** 去掉末尾斜杠（`/bunker/` ≡ `/bunker`）；根路径 `/` 保持原样。 */
function normalize(pathname: string): string {
  if (!pathname) return "/";
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

function isActive(pathname: string, href: string): boolean {
  const p = normalize(pathname);
  if (href === "/") return p === "/";
  if (href === "/bunker") return p === "/bunker" || p.startsWith("/posts/");
  return false;
}

export default function BottomTabs() {
  const pathname = usePathname() ?? "/";

  return (
    <nav className="bottom-tabs" aria-label="主导航">
      {TABS.map((tab) => {
        const active = isActive(pathname, tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className="bottom-tab"
            aria-current={active ? "page" : undefined}
          >
            {/* 图标是装饰：语义由可见文字「媒体源 / Bunker」承担（aria-hidden，见 Icon） */}
            <Icon name={tab.icon} size={20} />
            <span className="bottom-tab-label">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
