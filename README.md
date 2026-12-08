# PPP 站点（ppp_site）

PPP 协议对外站点：Next.js 15（App Router, TypeScript）+ EVM 钱包签名登录（viem，无 next-auth）+ Neon Postgres。

**独立仓库**（2026-12-06 从 `co-drink/ppp` 的 `site/` 目录拆出，历史完整保留）。
协议规范与 SDK 在另一个仓：`co-drink/ppp`（AGPL-3.0-only）。

## 页面

| 路径 | 说明 |
| --- | --- |
| `/?tab=sources` | 已服务的接口（`status='active'` 的源卡片：协议 / 内容类型 / 媒体源原始地址一键复制 / 风险等级 / 提交者 / 时间） |
| `/bunker` | Bunker｜帮客讨论舱：纯文字讨论组（列表 + 全帖 + 回复；无图片、无附件、无 HTML 渲染）。旧参数 `/?tab=discuss` 仍 308 跳到这里；旧路径 `/discuss` 不做兼容，直接 404 |
| `/sources/[id]` | 源详情 |
| `/posts/[id]` | 帖子详情与回复 |
| `/spec` | `content/PPP.spec.md` 构建期渲染（remark + rehype，带目录锚点与版本/日期） |
| 提交模态（无独立路由） | 提交媒体源 / 播放器：HERO 双 CTA、两个区块右上「+」、列表空态按钮与 about 页「提交新源」打开全局模态（媒体源 / 播放器两个 tab 互切；连接钱包后 → 直接 `status='active'` 上线，24 小时最多 3 个）。原独立路由 `/submit` 已删除，直接访问 404 |
| `/admin` | 管理员审核（pending 通过/拒绝、讨论帖删除、直录 active 源）；非管理员 404 |
| `/about` | 一句话介绍 + 两个已上线源的示例地址（纯静态文本，不依赖 DB） |

## 命令

```bash
npm install
npm run migrate   # 幂等建表（db/schema.sql），连接串取自 DATABASE_URL / ~/.config/ppp/neon.env
npm run dev       # http://localhost:3100
npm run build && npm start
npm run sync-spec # 跨仓取上游真源（PPP_SPEC_SRC 或 GitHub）→ content/PPP.spec.md
npm run check-spec # 校验 content/ 副本与上游真源一致（不一致 / 取不到上游均退出码 1）
```

> `npm run dev` 与 `npm run build` 共用 `.next/`，**不要同时跑**（build 会覆盖 dev 的产物导致 500）。

## 规范正文的真源与副本（`docs/` vs `content/`）

- **规范真源在 `co-drink/ppp` 的 `docs/PPP.spec.md`**，只在那里改；本仓 `scripts/sync-spec.mjs` 不会写过去。
- **本仓已从 ppp 仓拆出，仓内没有 `../docs`**，故 `sync-spec` **跨仓取源，两级**：
  1. 环境变量优先：`PPP_SPEC_SRC=/abs/path/PPP.spec.md npm run sync-spec`；
  2. 其次 GitHub：`raw.githubusercontent.com/co-drink/ppp/main/docs/PPP.spec.md`
     （raw 404/失败再回退 API `contents`；私有仓用环境变量或 `~/.config/git/co-drink.env`
     的 `GITHUB_TOKEN` 带 `Authorization: Bearer` —— **token 只在内存读取，不写进本仓任何文件**）。
- **`content/PPP.spec.md` 是入库的构建副本**：`src/lib/spec.ts` 构建期优先读它，
  本仓因此不依赖 ppp 仓即可独立构建部署。
- **改了 spec 必须跑 `npm run sync-spec`，并把 `content/PPP.spec.md` 与改动一起提交**
  （ppp 仓的 `docs/` 改动与本仓 `content/` 改动要同时提交）。
- 提交前可跑 `npm run check-spec` 自检：副本与上游真源不一致会打印
  「spec 已变更，请跑 npm run sync-spec」并以退出码 1 失败。
- **两级都取不到上游时**（断网 / 私有仓无 token / `PPP_SPEC_SRC` 指向不存在的文件）：
  打印「未取得上游规范，仅保留已提交副本（未同步）」；`sync-spec` 同步模式在
  `content/` 副本存在时退出 0（**构建不受影响**），而 **`check-spec` 一律退出 1**
  —— 拿不到上游就是「未知」，不得假绿。
- **本仓 `docs/` 目录装的是前端 UI 规范** [`docs/UI-规范.md`](docs/UI-规范.md)（图标体系 / 导入地址行 / 颜色），不是协议规范；改 UI 口径先改它再改码。

## 环境变量（`site/.env.local`，已被 git 忽略）

| 变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | Neon Postgres 连接串（本地从 `~/.config/ppp/neon.env` 取，勿提交） |
| `AUTH_SECRET` | `openssl rand -base64 32` 生成（会话 / 挑战 JWT 的 HMAC 密钥） |
| `SITE_DOMAIN` | 挑战消息里的域名行（缺省 `love3p.com`） |
| `ADMIN_ADDRESSES` | 逗号分隔管理员**钱包地址**；**当前留空 = 不开放任何 admin 能力**（`/admin` 恒 404） |
| `NEXT_PUBLIC_GA_ID` | GA4 Measurement ID。**构建时**置空串（`NEXT_PUBLIC_GA_ID=`）= 不注入 gtag；未设置 = 回落默认 `G-4QB1EYR2GH` |
| `NEXT_PUBLIC_GTM_ID` | GTM 容器 ID。置空 = 不注入 GTM（含 `<body>` 开头的 noscript iframe）；未设置 = 回落默认 `GTM-T4JG38R2` |

> **分析脚本（GA4 + GTM）**：注入点 `src/components/Analytics.tsx`（ID 单一来源 `src/lib/analytics.ts`），
> 全部 `next/script` `strategy="afterInteractive"`——hydration 后异步加载、不阻塞首屏；
> SPA 路由切换由 `usePathname()` 补发 `page_view`。**关掉 = 构建期把上面两个 env 置空后重新 `next build`**
> （NEXT_PUBLIC_* 在构建期内联，改 `next start` 的进程 env 无效）；隐私口径见 `/privacy`。

**降级（未连接钱包时不会 500）**：讨论区 / 源列表 / 规范全部可读；发帖、回复、提交、删除等写接口
一律 401 并提示「连接钱包」；`/admin` 恒 404。

## 登录（EVM 钱包签名）

`连接钱包 → POST /api/auth/challenge（拿 message + challengeToken）→ personal_sign →
POST /api/auth/verify（viem 验签 + 消费一次性 nonce + upsert users）→ httpOnly cookie `ppp_session`（7 天）`。
挑战码 5 分钟有效、**单次使用**；`GET /api/auth/me` 返回 `{address, displayName, isAdmin}`，
`POST /api/auth/logout` 清 cookie。自检：`node scripts/auth-selftest.mjs`（临时私钥只在内存，不落盘）。

## 安全约定

- 所有写入接口校验会话地址（401 未登录），管理员操作再校验 `ADMIN_ADDRESSES`（403/404）。
- 校验：媒体源原始地址必须 `https://` 且 ≤500 字；名称 ≤80；标题 ≤120；正文 ≤5000。
- 限流（按地址）：写操作 10 分钟最多 10 次；新源提交 24 小时最多 3 次 —— **内存计数，仅单实例有效**（多进程各自计数）。
- 讨论区纯文本：React 默认转义 + `white-space: pre-wrap`；仅 `/spec` 使用 `dangerouslySetInnerHTML`。
- 分析脚本（GA4 + GTM）按需注入，其余无外部跟踪/广告脚本。

## 许可证

**CC BY-NC-ND 4.0**（Attribution-NonCommercial-NoDerivatives 4.0 International，署名—非商业性使用—禁止演绎）。

- **禁止商用**：不得用于任何商业目的；
- **禁止演绎**：不得修改、fork 二次开发、并入其它项目；
- 仅允许**原样复制 / 镜像**（需署名 + 附许可链接）。

法律文本：[`LICENSE`](LICENSE)（官方 legalcode 英文全文）；中文要点与例外：[`LICENSE.zh.md`](LICENSE.zh.md)。
本仓**不是开源软件**；需要改造或部署，必须取得书面许可。

例外：`content/PPP.spec.md` 是 PPP 规范副本，归 `co-drink/ppp` 的 `docs/`，按 **AGPL-3.0-only** 授权。

> GitHub 的自动识别库不含任何「禁止商用」许可，故本仓徽标显示 `Other / NOASSERTION` —— 属预期，
> 机器可读标识见 `package.json` 的 `"license": "CC-BY-NC-ND-4.0"`。
