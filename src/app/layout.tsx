import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import AuthBar from "@/components/AuthBar";
import MobileNav from "@/components/MobileNav";
import { ToastProvider } from "@/components/Toast";
import { SubmitDialogHost } from "@/components/SubmitDialog";

export const metadata: Metadata = {
  metadataBase: new URL("https://love3p.com"),
  title: {
    default: "PPP — 一个安全方便的开放媒体源协议",
    template: "%s · PPP",
  },
  description: "PPP（Pluggable Payload Protocol / 可插拔载荷协议）对外站点：社区媒体源与播放器索引、Bunker 讨论区与协议规范。",
  icons: {
    icon: [
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/ppp-icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
    shortcut: "/favicon-32.png",
  },
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "PPP — 一个安全方便的开放媒体源协议",
    description: "PPP（Pluggable Payload Protocol / 可插拔载荷协议）对外站点：社区媒体源与播放器索引、Bunker 讨论区与协议规范。",
    images: ["/og-image.png"],
    type: "website",
    locale: "zh_CN",
    siteName: "PPP",
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

// Next 15 起 metadata.themeColor 已弃用，主题色走 viewport
export const viewport: Viewport = {
  themeColor: "#0b1220",
  width: "device-width",
  initialScale: 1,
};

// 导航只留两项（Kevin 2026-12-07 口径）：PPP（首页）+ Bunker。
// /spec、/about 路由仍在，只是不再给导航入口（/spec 仍由页脚指引）；
// 提交已从独立路由 /submit 改成全局提交模态（SubmitDialogHost），/submit 直接 404。
type NavItem = { href: string; label: string; sub?: string };

const NAV: NavItem[] = [
  { href: "/", label: "PPP", sub: "(Pluggable Payload Protocol)" },
  { href: "/bunker", label: "Bunker｜帮客讨论舱" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <header className="site-header">
          {/* 2026-12-07 Kevin：头部只留 Logo、去掉文字「PPP」（同屏只让导航第一项出现 PPP）。
              纯图标链接必须有可读名称 ⇒ aria-label="PPP 首页"；触控 min-height 44 与 gap 8 由 .brand 保持。 */}
          <Link href="/" className="brand" aria-label="PPP 首页">
            {/* 项目 logo：直接用源件 public/ppp-icon.svg（品牌渐变底 + 纯白图形的单一真源）；尺寸/圆角由 .brand-logo 定 */}
            <img src="/ppp-icon.svg" alt="PPP" className="brand-logo" />
          </Link>
          <nav className="site-nav" aria-label="主导航">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
                {/* 首项副文案：小字 + 次要色，跟在「PPP」后面；不参与读屏逐字验收以外的内容 */}
                {item.sub ? <span className="nav-sub">{item.sub}</span> : null}
              </Link>
            ))}
          </nav>
          <div className="auth-slot">
            <AuthBar />
          </div>
          <MobileNav items={NAV} />
        </header>
        {/* ToastProvider 是 client 组件（`src/components/Toast.tsx`），
            这里只包住 children，根布局本身仍是 server component。
            toast 容器 position:fixed，落在 main 内不影响视口定位。
            SubmitDialogHost（提交模态）**必须在 ToastProvider 内**：模态里的
            复制 / 导入提示要能用 toast；模态 z-index 80 < toast 100，仍被 toast 压住。 */}
        <main>
          <ToastProvider>
            <SubmitDialogHost>{children}</SubmitDialogHost>
          </ToastProvider>
        </main>
        <footer className="site-footer">
          <p className="footer-line">
            PPP · Pluggable Payload Protocol · 规范文档见 <Link href="/spec">/spec</Link>
          </p>
          {/* 法务链接（英语标题，Kevin 2026-12-07）+ 版权 + 一句最短声明 */}
          <p className="footer-line footer-links">
            <Link href="/terms">Terms of Service</Link>
            <span aria-hidden="true"> · </span>
            <Link href="/privacy">Privacy Policy</Link>
          </p>
          <p className="footer-line">© PPP 2024-2026</p>
          <p className="footer-note">
            本站内容以 CC BY-NC-ND 4.0、协议规范以 AGPL-3.0 发布（详见仓内 LICENSE / LICENSE.zh.md）。
            媒体源由社区提交，PPP 不存储、不分发任何媒体内容。
          </p>
        </footer>
      </body>
    </html>
  );
}
