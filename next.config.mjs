import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 根仓是 pnpm workspace（site 不在其中）；钉死本目录，避免向上找锁文件。
  outputFileTracingRoot: root,
  turbopack: { root },
  // 浏览器/爬虫会硬请求 /favicon.ico，不能 404；用 32px PNG 兜底。
  // 2026-12-10：钱包页改名叫「我的」⇒ /wallet 永久跳 /my（旧书签、外部链接不断）。
  async redirects() {
    return [{ source: "/wallet", destination: "/my", permanent: true }];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/favicon.ico", destination: "/favicon-32.png" },
      ],
    };
  },
  // 旧参数兼容（Kevin 2026-12-06 定 tab 拆分；2026-12-07 讨论改名 Bunker）：首页不再用 tab 参数，
  // `/?tab=discuss` → `/bunker`。注意：next.config 的 redirects 会把 query 原样带过去
  // （`/?tab=sources` 会 308 回自己），所以这条放在 page.tsx 里用 permanentRedirect 处理，
  // Location 才是干净的 /bunker 与 /。旧路径 /discuss **不留重定向**，直接 404（Kevin 2026-12-07）。
};

export default nextConfig;
