/**
 * 分析脚本 ID 的**单一真源**（Kevin 2026-12-08 接入 GA4 + GTM；ID 只在本文件出现一次，
 * 组件 / 布局 / 文案一律从这里取，禁止在别处再写死 ID）。
 *
 * 开关语义（GA 与 GTM 共用同一套解析规则）：
 * - 构建时**未设置**该环境变量 → 回落到默认 ID（开箱即用，线上默认开启）；
 * - 设置为**空串**（`NEXT_PUBLIC_GA_ID=`）→ 返回 ""，渲染层据此**一个脚本都不注入**
 *   （本地调试 / 日后整体撤下都不需要改代码）；
 * - 设置为其它值 → 用该值（换容器 / 灰度不用改代码）。
 *
 * 环境变量在**构建期**被 Next 内联进 bundle，所以「关掉」必须重新 `next build`
 * （`next start` 的进程内改 env 对已构建的客户端 bundle 无效）。
 */

const DEFAULT_GA_ID = "G-4QB1EYR2GH";
const DEFAULT_GTM_ID = "GTM-T4JG38R2";

function resolveId(env: string | undefined, fallback: string): string {
  return (env === undefined ? fallback : env).trim();
}

/** Google Analytics 4 Measurement ID；"" = 不注入 gtag */
export const GA_ID = resolveId(process.env.NEXT_PUBLIC_GA_ID, DEFAULT_GA_ID);

/** Google Tag Manager 容器 ID；"" = 不注入 GTM（含 <body> 开头的 noscript iframe） */
export const GTM_ID = resolveId(process.env.NEXT_PUBLIC_GTM_ID, DEFAULT_GTM_ID);
