import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import AuthBar from "@/components/AuthBar";
import MobileNav from "@/components/MobileNav";

export const metadata: Metadata = {
  metadataBase: new URL("https://love3p.com"),
  title: {
    default: "PPP — 播放器侧归一化协议",
    template: "%s · PPP",
  },
  description: "PPP（Player-side Presentation Protocol）对外站点：已服务的接口、讨论区与协议规范。",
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
    title: "PPP — 播放器侧归一化协议",
    description: "PPP（Player-side Presentation Protocol）对外站点：已服务的接口、讨论区与协议规范。",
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
            {/* 项目 logo：源文件 site/public/ppp-icon.svg（只读，禁止改色） */}
            <img
              src="/ppp-icon.svg"
              alt="PPP"
              width={24}
              height={24}
              className="brand-logo"
            />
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
        <main>{children}</main>
        <footer className="site-footer">
          PPP · Player-side Presentation Protocol · 规范文档见 <Link href="/spec">/spec</Link>
        </footer>
      </body>
    </html>
  );
}
