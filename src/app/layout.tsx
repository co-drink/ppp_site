import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import AuthBar from "@/components/AuthBar";
import BottomTabs from "@/components/BottomTabs";
import { ToastProvider } from "@/components/Toast";
import { SubmitDialogHost } from "@/components/SubmitDialog";
import Analytics from "@/components/Analytics";
import { GTM_ID } from "@/lib/analytics";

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

// 导航只留两项（Kevin 2026-12-07 口径，2026-12-08 改为**固定底部标签栏**）：媒体源（首页）+ Bunker。
// /spec、/about 路由仍在，只是不再给导航入口（/spec 仍由页脚指引）；
// 提交已从独立路由 /submit 改成全局提交模态（SubmitDialogHost），/submit 直接 404。
// 导航本体在 src/components/BottomTabs.tsx（usePathname 判当前页），头部只留品牌 + 账户。

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {/* GTM 官方 <noscript> 兜底：必须紧跟 <body> 开头（容器 ID 取自单一真源，
            显式 `NEXT_PUBLIC_GTM_ID=` 置空时整段不渲染）。iframe 无 JS 才可见。 */}
        {GTM_ID ? (
          <noscript>
            <iframe
              src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
              height="0"
              width="0"
              style={{ display: "none", visibility: "hidden" }}
            />
          </noscript>
        ) : null}
        <header className="site-header">
          {/* 2026-12-08 Kevin：PPP 全称已不在导航里 ⇒ 品牌恢复文字（Logo + PPP + 全称小字），
              否则全站再也看不到 Pluggable Payload Protocol。≤480px 只留「PPP」（.brand-full 隐藏）。
              logo 紧挨可见文字 ⇒ alt=""（装饰性），链接可读名由「PPP」文字本身给出。 */}
          <Link href="/" className="brand">
            {/* 项目 logo：直接用源件 public/ppp-icon.svg（品牌渐变底 + 纯白图形的单一真源）；尺寸/圆角由 .brand-logo 定 */}
            <img src="/ppp-icon.svg" alt="" className="brand-logo" />
            <span className="brand-name">PPP</span>
            <span className="brand-full">(Pluggable Payload Protocol)</span>
          </Link>
          <div className="auth-slot">
            <AuthBar />
          </div>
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
        {/* 页脚 2 行（Kevin 2026-12-08）：行 1 = 版权/法务/规范链接，行 2 = 许可 + 不存储声明。
            每行是 flex-wrap 的一组 items，**靠 gap 分隔、不用「·」字符**（换行时行首不会留孤立圆点）。
            品牌全称只在头部（.brand-full）出现，页脚不再重复 "PPP · Pluggable Payload Protocol ·"。
            ≤600px 隐藏行 2 的两项许可（.footer-license，许可全文在 /terms 与仓内 LICENSE），
            保证窄屏总行数 ≤4。 */}
        <footer className="site-footer">
          <p className="footer-row">
            <span className="footer-item">© PPP 2024-2026</span>
            <Link href="/terms" className="footer-item">Terms of Service</Link>
            <Link href="/privacy" className="footer-item">Privacy Policy</Link>
            <Link href="/spec" className="footer-item">规范文档 /spec</Link>
          </p>
          <p className="footer-row">
            <span className="footer-item footer-license">本站内容 CC BY-NC-ND 4.0</span>
            <span className="footer-item footer-license">协议规范 AGPL-3.0</span>
            <span className="footer-item">PPP 不存储、不分发任何媒体内容</span>
          </p>
        </footer>
        {/* 底部标签栏：两项真链接（媒体源 / Bunker），fixed 在视口底部，z-index 60
            （< 管理 modal 61 < 提交模态 80 < toast 100）。放 </body> 前：
            页脚在它之前 ⇒ body 的 padding-bottom 把内容整体垫高 56px + 安全区，滚到底不被遮。 */}
        <BottomTabs />
        {/* 分析脚本（GA4 + GTM，next/script afterInteractive，见 src/components/Analytics.tsx）：
            放 body 末尾即可，不进 <head>；两个 env 都置空时本组件渲染 null。 */}
        <Analytics />
      </body>
    </html>
  );
}
