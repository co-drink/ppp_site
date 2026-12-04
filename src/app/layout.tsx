import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import AuthBar from "@/components/AuthBar";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://love3p.com"),
  title: {
    default: "PPP — 播放器侧归一化协议",
    template: "%s · PPP",
  },
  description: "PPP（Player-side Presentation Protocol）对外站点：已服务的接口、讨论区与协议规范。",
  icons: {
    icon: [
      { url: "/ppp-icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", type: "image/png", sizes: "32x32" },
    ],
    apple: "/apple-touch-icon.png",
    shortcut: "/favicon-32.png",
  },
  manifest: "/site.webmanifest",
  openGraph: {
    title: "PPP — 播放器侧归一化协议",
    description: "PPP（Player-side Presentation Protocol）对外站点：已服务的接口、讨论区与协议规范。",
    images: ["/og-image.png"],
    type: "website",
    siteName: "PPP",
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og-image.png"],
  },
  other: { "msapplication-TileColor": "#0b0b0c" },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <header className="site-header">
          <Link href="/" className="brand">
            {/* 项目 logo（源文件 site/public/ppp-icon.svg，禁止改色）；白底圆角容器保证暗色主题下可见 */}
            <img
              src="/ppp-icon.svg"
              alt="PPP logo"
              width={26}
              height={26}
              className="brand-logo"
            />
            PPP
          </Link>
          <nav className="site-nav">
            <Link href="/?tab=sources">已服务的接口</Link>
            <Link href="/?tab=discuss">讨论</Link>
            <Link href="/spec">规范</Link>
            <Link href="/submit">提交</Link>
            <Link href="/about">关于</Link>
          </nav>
          <div className="auth-slot">
            <AuthBar />
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          PPP · Player-side Presentation Protocol · 规范文档见 <Link href="/spec">/spec</Link>
        </footer>
      </body>
    </html>
  );
}
