# PPP 站点（site/）

PPP 协议对外站点：Next.js 15（App Router, TypeScript）+ EVM 钱包签名登录（viem，无 next-auth）+ Neon Postgres。
**独立 npm 项目**，不在根仓 pnpm workspace 内。

## 页面

| 路径 | 说明 |
| --- | --- |
| `/?tab=sources` | 已服务的接口（`status='active'` 的源卡片：协议 / 内容类型 / 订阅地址一键复制 / 风险等级 / 提交者 / 时间） |
| `/?tab=discuss` | 纯文字讨论组（列表 + 全帖 + 回复；无图片、无附件、无 HTML 渲染） |
| `/sources/[id]` | 源详情 |
| `/posts/[id]` | 帖子详情与回复 |
| `/spec` | `content/PPP.spec.md` 构建期渲染（remark + rehype，带目录锚点与版本/日期） |
| `/submit` | 提交新源（连接钱包后 → 直接 `status='active'` 上线，24 小时最多 3 个） |
| `/admin` | 管理员审核（pending 通过/拒绝、讨论帖删除、直录 active 源）；非管理员 404 |
| `/about` | 一句话介绍 + 两个已上线源的示例地址（纯静态文本，不依赖 DB） |

## 命令

```bash
npm install
npm run migrate   # 幂等建表（db/schema.sql），连接串取自 DATABASE_URL / ~/.config/ppp/neon.env
npm run dev       # http://localhost:3100
npm run build && npm start
npm run sync-spec # 把 <repo>/docs/PPP.spec.md 同步到 site/content/PPP.spec.md
npm run check-spec # 校验 content/ 副本与 docs/ 真源一致（不一致退出码 1）
```

> `npm run dev` 与 `npm run build` 共用 `.next/`，**不要同时跑**（build 会覆盖 dev 的产物导致 500）。

## 规范正文的真源与副本（`docs/` vs `content/`）

- **`<repo>/docs/PPP.spec.md` 是真源**，只在那里改；本仓 `site/scripts/sync-spec.mjs` 不会写 `docs/`。
- **`site/content/PPP.spec.md` 是入库的构建副本**：`site/src/lib/spec.ts` 构建期优先读它，
  这样 `site/` 脱离仓库其他目录也能构建（Vercel Root Directory 设为 `site/` 时只上传 `site/`，
  上级没有 `docs/`）。
- **改了 spec 必须跑 `npm run sync-spec`，并把 `site/content/PPP.spec.md` 与改动一起提交**
  （`docs/` 和 `content/` 两处 diff 要同时入库）。
- 提交前可跑 `npm run check-spec` 自检：副本与真源不一致会打印
  「spec 已变更，请跑 npm run sync-spec」并以退出码 1 失败。
- 真源缺失时（例如只拷贝了 `site/`）`sync-spec` **不报错**：打印提示后继续用已提交的
  `content/` 副本，构建不受影响。

## 环境变量（`site/.env.local`，已被 git 忽略）

| 变量 | 说明 |
| --- | --- |
| `DATABASE_URL` | Neon Postgres 连接串（本地从 `~/.config/ppp/neon.env` 取，勿提交） |
| `AUTH_SECRET` | `openssl rand -base64 32` 生成（会话 / 挑战 JWT 的 HMAC 密钥） |
| `SITE_DOMAIN` | 挑战消息里的域名行（缺省 `love3p.com`） |
| `ADMIN_ADDRESSES` | 逗号分隔管理员**钱包地址**；**当前留空 = 不开放任何 admin 能力**（`/admin` 恒 404） |

**降级（未连接钱包时不会 500）**：讨论区 / 源列表 / 规范全部可读；发帖、回复、提交、删除等写接口
一律 401 并提示「连接钱包」；`/admin` 恒 404。

## 登录（EVM 钱包签名）

`连接钱包 → POST /api/auth/challenge（拿 message + challengeToken）→ personal_sign →
POST /api/auth/verify（viem 验签 + 消费一次性 nonce + upsert users）→ httpOnly cookie `ppp_session`（7 天）`。
挑战码 5 分钟有效、**单次使用**；`GET /api/auth/me` 返回 `{address, displayName, isAdmin}`，
`POST /api/auth/logout` 清 cookie。自检：`node scripts/auth-selftest.mjs`（临时私钥只在内存，不落盘）。

## 安全约定

- 所有写入接口校验会话地址（401 未登录），管理员操作再校验 `ADMIN_ADDRESSES`（403/404）。
- 校验：源 URL 必须 `https://` 且 ≤500 字；名称 ≤80；标题 ≤120；正文 ≤5000。
- 限流（按地址）：写操作 10 分钟最多 10 次；新源提交 24 小时最多 3 次 —— **内存计数，仅单实例有效**（多进程各自计数）。
- 讨论区纯文本：React 默认转义 + `white-space: pre-wrap`；仅 `/spec` 使用 `dangerouslySetInnerHTML`。
- 无任何外部跟踪脚本。
