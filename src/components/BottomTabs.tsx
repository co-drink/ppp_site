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
/**
 * 每项两份文案（Kevin 2026-12-08 口径）：宽屏双语 `Sources｜媒体源` / `Bunker｜帮客讨论舱`，
 * 窄屏（≤600px）只留英文 `Sources` / `Bunker`。两份都在 DOM 里，靠 CSS 媒体查询
 * `display:none` 二选一（**不能用 opacity/width**，否则读屏会把两份都念出来）。
 * 分隔符统一全角 `｜` 且不加空格，与 h1「Bunker｜帮客讨论舱」一致。
 */
type Tab = {
  href: string;
  /** 宽屏可见：双语（全角｜无空格） */
  labelDesktop: string;
  /** 窄屏可见：纯英文 */
  labelMobile: string;
  icon: MaterialSymbolName;
};

const TABS: Tab[] = [
  { href: "/", labelDesktop: "Sources｜媒体源", labelMobile: "Sources", icon: "grid_view" },
  { href: "/bunker", labelDesktop: "Bunker｜帮客讨论舱", labelMobile: "Bunker", icon: "chat" },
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
            {/* 图标是装饰：语义由可见文字承担（aria-hidden，见 Icon）。
                两份文案都渲染，靠 CSS 按断点 display:none 掉另一份 ⇒ 可见文本本身就是
                accessible name（窄屏 = 英文，宽屏 = 双语），故**不加 aria-label**，
                免得覆盖可见文本、违反「标签在名称中」。 */}
            <Icon name={tab.icon} size={20} />
            <span className="tab-label tab-label-desktop">{tab.labelDesktop}</span>
            <span className="tab-label tab-label-mobile">{tab.labelMobile}</span>
          </Link>
        );
      })}
    </nav>
  );
}
