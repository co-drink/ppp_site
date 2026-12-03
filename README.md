# PPP 站点（site/）

PPP 协议对外站点：Next.js 15（App Router, TypeScript）+ Auth.js v5（Google）+ Neon Postgres。
**独立 npm 项目**，不在根仓 pnpm workspace 内。

## 页面

| 路径 | 说明 |
| --- | --- |
| `/?tab=sources` | 已服务的接口（`status='active'` 的源卡片：协议 / 内容类型 / 订阅地址一键复制 / 风险等级 / 提交者 / 时间） |
| `/?tab=discuss` | 纯文字讨论组（列表 + 全帖 + 回复；无图片、无附件、无 HTML 渲染） |
| `/sources/[id]` | 源详情 |
| `/posts/[id]` | 帖子详情与回复 |
| `/spec` | `content/PPP.spec.md` 构建期渲染（remark + rehype，带目录锚点与版本/日期） |
| `/submit` | 提交新源（Google 登录后 → `status='pending'`，不公开） |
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
| `AUTH_SECRET` | `openssl rand -base64 32` 生成 |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | **当前留空**（凭据待 Kevin 创建） |
| `ADMIN_EMAILS` | 逗号分隔管理员邮箱，含 `coldrinx@gmail.com` |

**缺 Google 凭据时的降级（只读模式，不会 500）**：讨论区可看、发帖/回复按钮禁用并提示
「登录尚未配置」；`/submit` 同样提示；`/admin` 恒 404；写接口一律 401。

## 安全约定

- 所有写入接口校验会话邮箱（401 未登录），管理员操作再校验 `ADMIN_EMAILS`（403/404）。
- 校验：源 URL 必须 `https://` 且 ≤500 字；名称 ≤80；标题 ≤120；正文 ≤5000。
- 限流：同邮箱 10 分钟最多 5 次写入 —— **内存计数，仅单实例有效**（多进程各自计数）。
- 讨论区纯文本：React 默认转义 + `white-space: pre-wrap`；仅 `/spec` 使用 `dangerouslySetInnerHTML`。
- 无任何外部跟踪脚本。
