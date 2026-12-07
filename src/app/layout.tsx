import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import AuthBar from "@/components/AuthBar";
import MobileNav from "@/components/MobileNav";
import { ToastProvider } from "@/components/Toast";

export const metadata: Metadata = {
  metadataBase: new URL("https://love3p.com"),
  title: {
    default: "PPP — 一个安全方便的开放媒体源协议",
    template: "%s · PPP",
  },
  description: "PPP（Pluggable Payload Protocol / 可插拔载荷协议）对外站点：已服务的接口、讨论区与协议规范。",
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
    description: "PPP（Pluggable Payload Protocol / 可插拔载荷协议）对外站点：已服务的接口、讨论区与协议规范。",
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

const NAV = [
  { href: "/", label: "已服务的接口" },
  { href: "/discuss", label: "讨论" },
  { href: "/spec", label: "规范" },
  { href: "/submit", label: "提交" },
  { href: "/about", label: "关于" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            {/* 项目 logo：直接用源件 public/ppp-icon.svg（品牌渐变底 + 纯白图形的单一真源）；尺寸/圆角由 .brand-logo 定 */}
            <img src="/ppp-icon.svg" alt="PPP" className="brand-logo" />
            PPP
          </Link>
          <nav className="site-nav" aria-label="主导航">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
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
            toast 容器 position:fixed，落在 main 内不影响视口定位。 */}
        <main>
          <ToastProvider>{children}</ToastProvider>
        </main>
        <footer className="site-footer">
          PPP · Pluggable Payload Protocol · 规范文档见 <Link href="/spec">/spec</Link>
        </footer>
      </body>
    </html>
  );
}
