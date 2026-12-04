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
};

export default nextConfig;
