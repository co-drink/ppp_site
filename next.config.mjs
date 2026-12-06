import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 根仓是 pnpm workspace（site 不在其中）；钉死本目录，避免向上找锁文件。
  outputFileTracingRoot: root,
  turbopack: { root },
  // 浏览器/爬虫会硬请求 /favicon.ico，不能 404；用 32px PNG 兜底。
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/favicon.ico", destination: "/favicon-32.png" },
      ],
    };
  },
  // 兼容旧链接（Kevin 2026-12-06）：首页不再用 tab 参数，讨论独立成 /discuss。
  // 注意：next.config 的 redirects 会把 query 原样带过去（`/?tab=sources` 会 308 回
  // 自己、`/discuss` 会挂上 `?tab=discuss`），所以这两条放在 page.tsx 里用
  // permanentRedirect 处理，Location 才是干净的 /discuss 与 /。
};

export default nextConfig;
