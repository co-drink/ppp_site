"use client";

import { useState } from "react";
import Link from "next/link";

type NavItem = { href: string; label: string; sub?: string };

/**
 * 移动端顶栏菜单：一个 ≥44×44 的 ☰ 按钮 + 展开后占满一行的链接面板。
 * 面板是普通文档流（flex 换行），展开时把页面内容往下推，**不覆盖内容**；
 * 点任一链接即收起。
 */
export default function MobileNav({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="nav-toggle"
        aria-expanded={open}
        aria-controls="mobile-nav-panel"
        aria-label={open ? "关闭菜单" : "打开菜单"}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">{open ? "✕" : "☰"}</span>
      </button>
      {open && (
        <nav id="mobile-nav-panel" className="nav-panel" aria-label="主导航">
          {items.map((item) => (
            <Link key={item.href} href={item.href} onClick={() => setOpen(false)}>
              {item.label}
              {item.sub ? <span className="nav-sub">{item.sub}</span> : null}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
