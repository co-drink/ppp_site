import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import Providers from "@/components/Providers";
import AuthBar from "@/components/AuthBar";
import { googleConfigured } from "@/lib/auth";

export const metadata: Metadata = {
  title: {
    default: "PPP — 播放器侧归一化协议",
    template: "%s · PPP",
  },
  description: "PPP（Player-side Presentation Protocol）对外站点：已服务的接口、讨论区与协议规范。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <Providers>
          <header className="site-header">
            <Link href="/" className="brand">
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
              <AuthBar configured={googleConfigured} />
            </div>
          </header>
          <main>{children}</main>
          <footer className="site-footer">
            PPP · Player-side Presentation Protocol · 规范文档见 <Link href="/spec">/spec</Link>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
