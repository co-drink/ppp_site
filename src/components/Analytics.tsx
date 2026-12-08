"use client";

/**
 * 第三方分析脚本（GA4 + GTM）——全站唯一注入点，ID 取自 `src/lib/analytics.ts` 单一真源。
 *
 * 加载时机：全部 `next/script` `strategy="afterInteractive"`（hydration 后异步注入，不阻塞首屏）。
 * 关闭方式：构建时把 `NEXT_PUBLIC_GA_ID=` / `NEXT_PUBLIC_GTM_ID=` 设为空串 → 本组件不渲染任何脚本。
 *
 * GTM 用官方 snippet（`l='dataLayer'`，第 5 个参数为容器 ID）；GA4 用官方
 * `gtag.js` + 内联 `gtag('js'/'config')`，`config` 带 `send_page_view: true`
 * ——**首屏 page_view 由它发**，组件自身的 SPA 追踪首挂载不重复发。
 *
 * SPA 路由：App Router 客户端跳转不重载页面、不重发 page_view，故用 `usePathname()`
 * + `useEffect` 在**路径真的变化**时补发一次 `gtag('event','page_view',{page_path})`。
 */
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { GA_ID, GTM_ID } from "@/lib/analytics";

declare global {
  interface Window {
    /** GTM / gtag 共用队列（官方 snippet 与 gtag 内联脚本都会初始化它） */
    dataLayer?: unknown[];
    /** GA4 内联 snippet 定义的 gtag：`function(){dataLayer.push(arguments);}` */
    gtag?: (...args: unknown[]) => void;
  }
}

/** GTM 官方 snippet（容器 ID 由单一真源注入；注释里的地址是它在本容器下的实际解析结果） */
const GTM_SNIPPET = GTM_ID
  ? `/* 实际加载地址：https://www.googletagmanager.com/gtm.js?id=${GTM_ID} */
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`
  : "";

/** GA4 官方内联 snippet：定义 window.gtag 与 dataLayer，随后 js / config 入队 */
const GA_SNIPPET = GA_ID
  ? `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID}',{send_page_view:true});`
  : "";

export default function Analytics() {
  const pathname = usePathname();
  // null = 尚未记过路径；用「上次记过的路径」而不是「是否首次挂载」判重，
  // 这样 StrictMode 的 effect 双调用也不会多发，只有路径真的变了才发。
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (lastPath.current === null) {
      lastPath.current = pathname;
      return; // 首屏 page_view 已由 gtag('config',{send_page_view:true}) 发出，不重复
    }
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;

    const payload = {
      page_path: pathname,
      page_location: window.location.href,
      page_title: document.title,
    };
    // gtag 与 dataLayer.push 等价（gtag 本身就是 push(arguments)）；
    // gtag 尚未注入时直接推队列，事件不会丢。
    if (typeof window.gtag === "function") {
      window.gtag("event", "page_view", payload);
    } else if (Array.isArray(window.dataLayer)) {
      window.dataLayer.push(["event", "page_view", payload]);
    }
  }, [pathname]);

  if (!GA_ID && !GTM_ID) return null; // 两个 env 都显式置空 → 全站零第三方脚本

  return (
    <>
      {/* afterInteractive 的 Script 在 SSR 阶段返回 null（next/dist/client/script.js:335），
          带 src 的只落一条 <link rel="preload">；GTM 是内联 snippet，Next 不会替它 preload，
          这里补一条同样 URL 的 preload（snippet 里 dl='' ⇒ 实际请求地址与它逐字相同），
          既让容器地址出现在首屏 HTML，也让 gtm.js 提前排队、不等 hydration。 */}
      {GTM_ID ? (
        <link
          rel="preload"
          as="script"
          href={`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`}
        />
      ) : null}
      {GTM_ID ? (
        <Script
          id="gtm-script"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{ __html: GTM_SNIPPET }}
        />
      ) : null}
      {GA_ID ? (
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
          strategy="afterInteractive"
        />
      ) : null}
      {GA_ID ? (
        <Script
          id="ga-config"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{ __html: GA_SNIPPET }}
        />
      ) : null}
    </>
  );
}
