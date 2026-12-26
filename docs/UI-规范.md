# 前端 UI 规范（ppp_site）

> **定位**：本仓自己的 UI 口径（图标体系、卡片结构——导入地址行 / 加热按钮 / 管理员编辑入口 / 媒体源原始地址行、颜色、首页布局与卡片元信息行、文案口径）。
> 协议规范是 `content/PPP.spec.md`（`co-drink/ppp` 仓 `docs/PPP.spec.md` 的构建副本），
> **本文不替代协议规范、也不复制其内容**；两者各管一摊。
>
> **体例**：每条规则后标注仓内依据（`path:line`）。样式类依据优先写**选择器 + 文件**（如 `.vote-btn`@`src/app/globals.css`，行号只作辅助）、
> 代码类依据可写**函数名 + 文件**（如 `fmtAgo()`@`src/lib/format.ts`），以降低行号漂移风险；行号引用在每批改动后须逐条重核。
> **行号为 2026-12-07 本轮全量重校值**（globals.css / 多个组件行号已大幅漂移，旧值一律作废）。
> 标 **「待实现」** 的条目是已定口径但仓内尚无对应代码，改码时补齐；标 **「待修正 / 观察项」** 的是本轮核对发现的偏差。

---

## 1. 图标体系：Google Material Symbols（自托管内联）

### 1.1 用哪套、怎么渲染

- 图标统一用 **Google Material Symbols · Outlined**，24px 网格（源文件 `<name>_24px.svg`），
  官方 viewBox **`0 -960 960 960`**（960 网格，y 从 -960 起）。
  - 依据：`src/lib/material-symbols.ts:8`（来源写明 24px 网格）、`src/lib/material-symbols.ts:15`
    （`MATERIAL_SYMBOL_VIEW_BOX = "0 -960 960 960"`）、`src/components/Icon.tsx:30`（`viewBox={MATERIAL_SYMBOL_VIEW_BOX}`）。
- path 数据**集中存放**在 `src/lib/material-symbols.ts`（`MATERIAL_SYMBOLS` 表 `17-52`，**13 条**，逐条带来源注释），
  由 **`src/components/Icon.tsx`** 统一渲染为内联 `<svg><path/></svg>`。
  - 依据：`src/lib/material-symbols.ts:17-52`、`src/components/Icon.tsx:1,27,40`（取表 → `<path d>`）。
- 图标颜色 **`fill="currentColor"`**，跟随所在文字颜色，不写死色值。
  - 依据：`src/components/Icon.tsx:33`。
- 按钮内的图标块级化（`display:block`），避免行内基线偏移。
  - 依据：`src/app/globals.css` `.ms-icon`（`display: block` @625-627，注释 @623-624）。

### 1.2 为什么自托管（不引 Google Fonts CDN / 图标字体）

- **自托管内联 path，禁止引外链字体或 CDN**。两条理由：大陆网络不可达 Google Fonts；
  首屏多一个阻塞请求。
  - 依据：`src/components/Icon.tsx:6-8`（「全部内联渲染，不引任何外链字体 / CDN」）、
    `src/lib/material-symbols.ts:7-8`（来源只写 GitHub 仓地址，仅作出处注释，不引资源）、
    `src/app/globals.css:623-624`（`.ms-icon` 注释「无外链字体/CDN」）。
  - 实测：全仓检索 `@font-face` / `fonts.googleapis` / `fonts.gstatic` / `material-icons` /
    `.woff` / `.woff2` / `.ttf`（`src/`、`public/`、`scripts/`、`next.config.mjs`、`package.json`）—— **0 命中**（2026-12-07 复测）。

### 1.3 path 的来源与许可（红线）

- path **必须**取自官方仓 `https://github.com/google/material-design-icons` 的
  `symbols/web/<name>/materialsymbolsoutlined/<name>_24px.svg`（Outlined 变体，24px）。
  - 依据：`src/lib/material-symbols.ts:7-8`；现存 **13 个**图标（清单见 §1.7）的逐条来源注释
    （`material-symbols.ts:18,20,22,24,27,29,31,34,37,40,43,46,49`）即指向该路径。
  - **已实测**（2026-12-07 复测，13 条全量拉官方 SVG 比对 `<path d>`）：**12 条逐字节一致**；
    **`thumb_down` 一处不一致 —— 待修正**：仓内 `…l174-174v406Zm0…`、官方 `…l174-174v-406Zm0…`
    （仓内少一个负号）。这违反下方红线，改码时按红线重贴官方原值即可，**本文不代改码**。
    （旧口径「8 条全部逐字节一致（2026-12-06）」随图标扩到 13 条而失效。）
- 许可 **Apache-2.0**（官方仓 license，SPDX `Apache-2.0`；`material-symbols.ts:6` 的 LICENSE 链接可访问）；
  **文件头必须保留来源与许可注释**，不得删。
  - 依据：`src/lib/material-symbols.ts:2-11`（「来源与许可」块）。
- **禁止自行绘制 / 改写 path 数值**（含缩放、镜像、简化）。
  - 依据：`src/lib/material-symbols.ts:10-11`（「新增图标必须从上述仓库同名 SVG 取 `<path d>` 原值粘贴，
    禁止自绘、禁止改写数值」）。

### 1.4 尺寸

- **默认 20px**（`<Icon>` 不传 `size` 即 20，宽高相等）。
  - 依据：`src/components/Icon.tsx:16,21-22`。
- **密集行（卡片 / 区块内操作行）的按钮图标 16–20px**，现状逐处取值：
  | 位置 | size | 依据 |
  | --- | --- | --- |
  | 导入地址行复制 | **20** | `src/components/ImportUriRow.tsx:85` |
  | 导入地址行首装饰地址图标（非按钮） | **16** | `src/components/ImportUriRow.tsx:71` |
  | 媒体源原始地址行复制 | **16** | `src/components/OriginalUrlRow.tsx:76` |
  | 卡片「增加当量」加热按钮 | **20** | `src/components/StakeButton.tsx:117` |
  | 区块标题行右上角 `add` 提交入口（两处） | **20** | `src/app/page.tsx:104`、`src/components/PlayersSection.tsx:45` |
  | 管理员「编辑该源」`edit` 入口 | **20** | `src/components/SourcesTab.tsx:107` |
  | 播放器卡片「下载」 | **18** | `src/components/PlayersSection.tsx:84` |
  | 播放器投票两枚 | **20** | `src/components/PlayerVoteButtons.tsx:93,110` |
  | 管理面板折叠 `expand_*`（两处） | **18** | `src/components/SourceEditor.tsx:167`、`src/components/AdminPlayersSection.tsx:109` |
  - 现状特例记录：行首**装饰性**地址图标取 **16**，低于 18–20 区间 —— 非按钮、只标示「这是一条地址」，
    样式 `src/app/globals.css` `.import-uri-icon`（@661-666）与 `.card-core .import-uri-icon`（@504-507，
    与首行文字垂直对齐）；新增**按钮**图标按 18–20 取值。
- **主按钮内图标 20–24px**：**待实现** —— 主按钮「导入到播放器」当前无图标
  （`src/components/ImportPlayerButton.tsx:71-78` 为纯文字 `btn btn-primary`），接入图标时按此区间取值。

### 1.5 无障碍

- **纯图标按钮必须有 `aria-label` + `title`**，值为**中文动作语**。
  - 依据（已实现）：`src/components/ImportUriRow.tsx:81-82`（复制：「复制导入链接」，`data-testid` 在 `83`）、
    `src/components/OriginalUrlRow.tsx:72-73`（「复制媒体源原始地址」，`data-testid` 在 `74`）、
    `src/components/StakeButton.tsx:113-114`（加热：**`aria-label`/`title` = 「增加当量（当前 N FUEL）」**，
    `data-testid="source-heat-btn"` 在 `115`）、
    `src/components/SourcesTab.tsx:103-105`（管理员编辑：「编辑该源（管理员）」，`data-testid="source-admin-edit"` 在 `105`）、
    `src/app/page.tsx:100-102` / `src/components/PlayersSection.tsx:41-43`（区块右上角提交入口：
    「提交新媒体源」/「提交新播放器」，`data-testid` 分别 `sources-submit` / `players-submit`）、
    `src/components/PlayerVoteButtons.tsx:88-89,105-106`（播放器投票「点赞」/「点踩」，`aria-pressed` 在 `87,104`）。
  - 2026-12-08：移动端 ☰ 汉堡菜单已随顶部导航一起删除（改固定底部标签栏，见 §导航），此条待补项作废。
- 图标本身：传 `title` → `role="img"` + `<title>`；**不传 `title` 即装饰性**，
  渲染 `aria-hidden="true"`（语义由外层按钮的 `aria-label` 承担）。
  - 依据：`src/components/Icon.tsx:11-12,34-35,39`；实际调用均不传 `title`
    （`src/components/ImportUriRow.tsx:71,85`、`src/components/StakeButton.tsx:117`、
    `src/components/OriginalUrlRow.tsx:76`、`src/components/PlayerVoteButtons.tsx:93,110`、
    `src/app/page.tsx:104`、`src/components/PlayersSection.tsx:45,84`、`src/components/SourcesTab.tsx:107`
    → 装饰性、不进读屏树）。
  - 装饰性字形同理：`src/components/BottomTabs.tsx`（`<Icon>` 两枚 tab 图标，语义由可见文字「媒体源 / Bunker」承担）。
- 点击目标 **≥ 44×44px**。
  - 依据（样式以**选择器 + 文件**引用，行号仅辅助；均在 `src/app/globals.css`）：
    `.import-uri-btn`（`width:44px` @679 + `min-height:44px` @681，高度交给 flex stretch 随行高拉伸，
    注释 @673-675）、`.icon-btn`（`width/height:44px` @706-707，原始地址行复制 / 区块提交入口共用）、
    `.card-core .admin-edit`（`width:44px` @524 + `min-height:44px` @528）、
    `.heat-btn`（`min-width:44px` @394 + `height:44px` @396，注释 @393）、
    `.vote-btn`（`min-width:44px` @1877 + `height:44px` @1879，宽度随计数自适应，注释 @1876）、
    `.bottom-tab`（`min-height:44px` + `padding:8px 18px`，底部标签栏两项）、`.btn`（`min-height:44px /* 触控目标 ≥44 */`）、
    `.copy-chip`（`min-height:44px` @553）、`.brand`（`min-height:44px` @126）。

### 1.6 例外：文案里的 emoji 不换图标（已收窄到内页，过渡态）

- **卡片 / 区块上的图标化操作都带可见文字或数字**（旧「纯图标、无任何可见文案」口径已作废）：
  加热按钮 = 火焰图标 + **当量数字**（§5.3）、下载按钮 = 图标 +「下载」文字、
  投票两枚 = 图标 + 计数；仍为纯图标的只有复制（两行）、区块提交入口、管理员编辑入口。
  - 依据：`src/components/StakeButton.tsx:117-120`（`<Icon>` + `.heat-count` 数字）、
    `src/components/PlayersSection.tsx:84-85`（图标 +「下载」）、
    `src/components/ImportUriRow.tsx:85`、`src/components/OriginalUrlRow.tsx:76`（纯图标复制）。
- emoji 例外**只保留在内页文案**里：`/my`（原 `/wallet`）的 `❄️ 冷却` 按钮（**过渡态**——反向操作口径未定，先不动）、
  `/submit` 的成功提示 `✅ 已上线…` / `⚠️ 已上线，但未能…`（文案本体，非 UI 图标）、
  `/submit?type=player` 的 `✅ 已提交…`。
  - 依据：`src/components/WalletPanel.tsx:297`（`❄️ 冷却` 按钮文案）、`src/components/SubmitForm.tsx:127,130`、
    `src/components/PlayerSubmitForm.tsx:126`——全仓 `src/` 检索 `🔥` **0 命中**、`❄️` **仅
    `WalletPanel.tsx:297` 一处**；`WalletPanel` 只在 `/my` 使用（`src/app/my/page.tsx`）。
  - 内页引导语已随卡片口径同步去 emoji：`src/components/WalletPanel.tsx:268` 现为
    `去源卡片点蘑菇云图标（增加当量）`（旧文案「去源卡片点『🔥 加热』」已不存在）。
  - **观察项（文案与图标不同步，待同步）**：卡片按钮图标已从 `explosion`（蘑菇云）换成
    `local_fire_department`（`StakeButton.tsx:117`），而 `WalletPanel.tsx:268` 仍写「蘑菇云图标」——
    改码时把该句改成与卡片一致的叫法，本文不代改码。
- 「减少当量」**不在卡片上**，属内页（`/my`），Kevin 尚未构思 ⇒ 内页现有 `❄️ 冷却` 按钮
  **保持原样**（本批未改）；将来换图标时按 §1.7 清单取 `ac_unit`（加热对 `local_fire_department`）。

### 1.7 图标清单（现存 13 条 path）

- 13 条 path 全部集中在 `MATERIAL_SYMBOLS` 表（`src/lib/material-symbols.ts:17-52`），逐条带官方源文件注释：

| 名字 | 用途 | 来源 path 注释位置 |
| --- | --- | --- |
| `add` | 区块标题行右上角「提交」入口图标（媒体源 / 播放器各一处） | `src/lib/material-symbols.ts:18` |
| `expand_more` | 管理面板行折叠（展开态图标）；导入地址行展开按钮已删 | `src/lib/material-symbols.ts:20` |
| `expand_less` | 管理面板行折叠（收起态图标） | `src/lib/material-symbols.ts:22` |
| `content_copy` | 复制按钮默认图标（导入地址行、媒体源原始地址行） | `src/lib/material-symbols.ts:24` |
| `check` | 复制成功后的临时图标（两行复制按钮） | `src/lib/material-symbols.ts:27` |
| `link` | 导入地址行首装饰地址图标（16px，非按钮） | `src/lib/material-symbols.ts:29` |
| `explosion` | **历史**：源卡片「增加当量」旧图标，现无任何调用点，条目保留待统一清理 | `src/lib/material-symbols.ts:31` |
| `ac_unit` | **历史**：卡片「冷却」旧图标，现无任何调用点，条目保留待统一清理 | `src/lib/material-symbols.ts:34` |
| `local_fire_department` | 源卡片「增加当量」加热按钮图标（§5.3） | `src/lib/material-symbols.ts:37` |
| `thumb_up` | 播放器投票「点赞」 | `src/lib/material-symbols.ts:40` |
| `thumb_down` | 播放器投票「点踩」（path 见 §1.3 待修正项） | `src/lib/material-symbols.ts:43` |
| `edit` | 源卡片管理员「编辑该源」入口（§5.4） | `src/lib/material-symbols.ts:46` |
| `download` | 播放器卡片「下载」按钮图标（文字 + 图标，18px） | `src/lib/material-symbols.ts:49` |

- 调用点（全仓 `Icon name=` 检索所得，2026-12-07）：
  `add` → `src/app/page.tsx:104`、`src/components/PlayersSection.tsx:45`；
  `expand_more` / `expand_less` → `src/components/SourceEditor.tsx:167`、`src/components/AdminPlayersSection.tsx:109`；
  `content_copy` / `check` → `src/components/ImportUriRow.tsx:85`、`src/components/OriginalUrlRow.tsx:76`；
  `link` → `src/components/ImportUriRow.tsx:71`；`local_fire_department` → `src/components/StakeButton.tsx:117`；
  `thumb_up` / `thumb_down` → `src/components/PlayerVoteButtons.tsx:93,110`；
  `edit` → `src/components/SourcesTab.tsx:107`；`download` → `src/components/PlayersSection.tsx:84`；
  `explosion` / `ac_unit` → **0 调用点**（历史条目）。
- 播放器三态投票（点赞 `thumb_up` / 点踩 `thumb_down` / 未选择）+ 计数展示（`vote-count` 在 `94,111`）+
  自身选择高亮（`data-mine` 在 `86,103` + `aria-pressed` 在 `87,104`）：
  `src/components/PlayerVoteButtons.tsx:79-113`
  （挂载 `src/components/PlayersSection.tsx:101-107`，样式 `src/app/globals.css:1859-1926`：
  `.player-votes` / `.player-vote-row` / `.vote-btn` / `.vote-count` / `.vote-sep` 一族）。
- **红线不变（§1.3）**：path 只能从官方仓同名 SVG 取 `<path d>` 原值粘贴，
  **禁止自绘、禁止改写数值**。

---

## 2. 卡片里的导入地址行（`ImportUriRow`）

组件：`src/components/ImportUriRow.tsx`；样式：`src/app/globals.css` `.import-uri*`
（主块 @629-697，含 `.import-uri` / `.import-uri-main` / `.import-uri-text` / `.import-uri-icon` /
`.import-uri-actions` / `.import-uri-btn`；卡片核心行内的覆盖见 §2.2）。

### 2.1 始终全文显示：等宽小字、自动折行、可选中（**无折叠态**）

- **导入地址行始终渲染完整地址**（Kevin 2026-12-07 覆盖旧「收起态单行省略 + 折叠切换」口径）：
  组件里**已无 `expanded` / `toggle` / 折叠按钮**（原折叠按钮的 `data-testid` 全仓已删，
  检索 `import-uri-toggle` = 0），地址明文解码后直接全文渲染。
  - 依据：`src/components/ImportUriRow.tsx:18-21`（组件注释点名该口径与日期）、
    `src/components/ImportUriRow.tsx:67-90`（唯一结构：行首图标 + 地址 + 复制按钮）、
    `src/app/globals.css:646-648`（`.import-uri-text` 注释「始终全文显示…原 `.import-uri-text-full` 类已删并入本类」）。
- 样式四件套：**等宽 12px、行高 22px、`word-break: break-all` + `overflow-wrap: anywhere`、可选中**，
  **无 `nowrap` / `overflow:hidden` / `text-overflow` ⇒ 无省略号**（`scrollWidth === clientWidth`）。
  - 依据：`src/app/globals.css` `.import-uri-text`（@643-660：等宽栈 @649、`font-size:12px` @650、
    `line-height:22px` @652、`min-height:44px` @653、`white-space:normal` @655、`word-break:break-all` @656、
    `overflow-wrap:anywhere` @657、`user-select:text` + `-webkit-user-select:text` @658-659、
    `color:var(--muted)` @654；注释 @646-648、行高口径 @651）。
- **行数由宽度决定，文本块高度 = 行数 × 22px**：实测（本地 3199 生产构建，commit `a61dc57`）
  **1280 两行 = 44px、800 三行 = 66px、390 五~六行 = 110~132px**；CSS 注释同口径「1280 约 2 行，窄屏 3–5 行」。
  - 依据：`src/app/globals.css:651`、`src/components/ImportUriRow.tsx:21`（「宽度决定行数…块高 = 行数 × 22px」）。
- 解码完成前用 ` ` 占位保持行高（`min-height:44px`），占位 → 地址切换**不抖动**。
  - 依据：`src/components/ImportUriRow.tsx:73-74`（注释 + `{plain || " "}`）、
    `src/app/globals.css:653`。
- 地址行视觉**弱于主按钮**：小字（12px）+ 次要色；主按钮「导入到播放器」仍是卡片唯一主按钮；
  旧「极浅虚线 `border-top` 分隔」已随重排删除（分隔交给卡片 grid gap 与底部行留白）。
  - 依据：`src/app/globals.css:629-636`（`.import-uri` 只有 `display:grid` + `gap`，注释 @629-631
    「极浅虚线分隔下移到底部弱化行」）、`globals.css:650,654`、
    `src/components/ImportUriRow.tsx:31`（组件注释同口径）。

### 2.2 与右侧按钮同高：`.card-core` 用 `align-items: stretch`

- **左侧文本块决定行高，右侧复制按钮、「导入到播放器」、管理员 `edit` 一并伸满同高、上下沿对齐**
  （实测 Δtop / Δbottom = 0），不再出现「文本 3 行、按钮还是 44px 小方块贴顶」。
  - 依据：`src/app/globals.css` `.card-core`（@475-487：`flex-wrap:wrap` @479、`align-items:stretch` @484、
    等高对齐注释 @480-483）、`.card-core .import-uri-main`（@493-497，三者同高）、
    `.card-core .import-uri-text`（@498-502，`min-height:44px` @501 = 触控下限 + 行高来源）、
    `.card-core .ppp-import`（@508-515，`display:flex` + `align-items:stretch` @513-514）、
    `.card-core .admin-edit`（@519-535，`height:auto` + `min-height:44px` @527-528）、
    `.import-uri-btn`（@672-688，`height:auto` + `min-height:44px` @680-681）。
  - 实测（commit `a61dc57`）：**1280** core 44 / 文本 44 / 复制 44 / 导入 44，top 与 bottom 差 0；
    **800** core 66，三者均 66；**390** 文本 110、复制 110；三档 `scrollWidth == innerWidth`。
- **390 下主按钮按既有 `flex-wrap` 换行，不强制跟高**：地址块 `flex:1 1 240px` 放不下时整块换行，
  「导入到播放器」落到第二行保持 44px，不塞进 110px 高以免按钮变形（按钮文字 `white-space:nowrap`）。
  - 依据：`src/app/globals.css:479`（`.card-core` `flex-wrap: wrap`）、
    `globals.css:488-492`（`.card-core .import-uri` `flex: 1 1 240px`，注释「390 下主按钮自然落到第二行」）、
    `globals.css:454-456`（`.ppp-import .btn` `white-space: nowrap`）。
- 明文只在浏览器端 `useEffect` 解码（SSR HTML / RSC payload 无 `ppp://`，见 §2.4）。

### 2.3 复制：走 `copyText()`，成败都必须可见反馈

- 复制一律走 **`src/lib/clipboard.ts` 的 `copyText()`**：优先 `navigator.clipboard.writeText`，
  失败 / 非安全上下文回退 `document.execCommand('copy')` + 临时 textarea；返回布尔值，**绝不静默**。
  - 依据：`src/lib/clipboard.ts:6-16`（`copyText` 主路径 + 回退）、`clipboard.ts:18-45`（`legacyCopy`，
    `execCommand` 在 `clipboard.ts:38`）、`clipboard.ts:1-5` 注释（「绝不静默」）。
  - 调用点：`src/components/ImportUriRow.tsx:59`、`src/components/CopyButton.tsx:29`、
    `src/components/ImportPlayerButton.tsx:52`、`src/components/OriginalUrlRow.tsx:52`。
- 成功 / 失败都给**可见反馈**：改走**全局 toast**（`ToastProvider` 的
  `role="status"` + `aria-live="polite"` + `aria-atomic="false"`），文案「已复制」/「复制失败」；
  右下角堆叠、同屏最多 3 条（超出丢最早）、`ok` 3s / `error` 5s 自动消散，
  容器 `pointer-events:none` 不拦截点击、单条（原生 `<button>`）可点关闭，
  `error` 单条带 `role="alert"`；`prefers-reduced-motion` 下无位移过渡。
  复制成功后图标仍临时换成 `check`（零布局影响，原样保留，1500/2400ms 复位）。
  - **口径（Kevin 裁定 2026-12-07，本轮复核：与现状一致）**：toast **只做瞬时确认**；
    表单校验、409 重复地址、`hashReason` 黄条这类需要用户反复查看 / 处理的错误**一律留在原位**，不搬进 toast。
  - 依据：`src/components/Toast.tsx`（`notify` 只做瞬时确认的口径注释 @24-28、`MAX_VISIBLE=3` @35、
    `AUTO_DISMISS` 3000/5000ms @37、容器 `role="status"` @118-124、单条 `<button>` @126-136）、
    `src/app/layout.tsx:83`（`<ToastProvider>{children}</ToastProvider>`，根布局仍是 server）、
    `src/app/globals.css:1994-2093`（「全局 toast」段：口径注释 @1994-1997、`.toast-stack` @2013-2025、
    `.toast` @2026-2044、状态色 @2049-2062、`prefers-reduced-motion` @2074-2078、≤480 贴底 @2080-2093）、
    `src/components/ImportUriRow.tsx:57-65`（`onCopy` → `notify` @62）、
    `src/components/CopyButton.tsx:28-31`（同口径；按钮文字恒为 `label`，不再原地改写）。
  - **仍留在原位（不搬 toast）**：`src/components/SubmitForm.tsx:184-189` 的 `role="status"`
    实时校验预览行（注释「预留最小高度，出现/消失不抖动布局」）、
    `src/components/SubmitForm.tsx:217` 的 `.form-error`（409 重复地址 / 网络错误，`setError` 在 `98,117`）、
    `src/components/SubmitForm.tsx:125-133` 的提交结果与 `hashReason` 提示、
    `src/components/SourceEditor.tsx:268-271` 的 `hashReason` 黄条、
    `src/components/ImportPlayerButton.tsx:79` 的 `role="status"` 提示行。
  - **原位反馈行已删**：`.import-uri-status`（`min-height:1.5em` 预留高度）连同其状态色规则、
    `src/components/ImportUriRow.tsx` 里的状态 `<span>` 一并移除 ——
    不再为一行小字做布局手术，`.card-core` 高度只由内容决定
    （`src/app/globals.css:696-697` 注释即此口径）。

### 2.4 SSR HTML / RSC payload 不得含 `ppp://` 明文

- **首页（普通用户向）的 SSR HTML 与 RSC flight payload 不得出现 `ppp://` 明文**，
  连客户端组件的 **props 属性值**也不行（RSC 会把 props 原样序列化进 HTML）。
  服务端只传 **hex**：`src/lib/plain.ts` 的 `hexEncode()`；客户端在 **`useEffect` 里 `hexDecode()` 后再渲染**
  （只在浏览器跑，SSR 首屏渲染空占位，render 期与 `useState` 初始值都拿不到明文）。
  - 口径与原因：`src/lib/plain.ts:4-7`（注释点名此口径与 Kevin 2026-12-06 定的时间）、
    `src/lib/plain.ts:15-19`（`hexEncode`）、`plain.ts:21-28`（`hexDecode`）。
  - 解码时机（**已实现**）：`src/components/ImportUriRow.tsx:39-40,46-49`
    （状态注释 + `useEffect(() => setPlain(hexDecode(code)), [code])`）。
  - 服务端只发 hex：`src/components/SourcesTab.tsx:95,96,121`（导入行 / 主按钮 / 媒体源原始地址行
    三个 `hexEncode(...)` 调用）、`src/components/WalletPanel.tsx:222`（`CopyButton code={hexEncode(treasury)}`）。
  - 客户端才还原明文：`src/components/ImportUriRow.tsx:47-49`、`src/components/CopyButton.tsx:29`、
    `src/components/ImportPlayerButton.tsx:48`。
  - **实测**：首页组件图（`app/page.tsx`、`app/layout.tsx` 及首页全部子组件）去注释后检索 `ppp://` —— **0 命中**；
    现网首页 HTML 实测 `ppp://` **0 命中**，`data-copy` 属性值均为 hex；
    本轮改版后复测（commit `a61dc57`）SSR 与 RSC 中 `ppp://` = 0、三档视口无横向溢出。
- **例外（协议说明文案）**：`/about`、`/spec`、`/quick` 及 `/submit` 的提示语里，`ppp://` 是协议说明文案本体，照常明文出现。
  - 依据：`src/app/about/page.tsx:51-66`（`buildImportUri(...)` 直接渲染深链示例 @61,64,66）、
    `src/app/quick/page.tsx:179-181,196-199`（地址写法示例）、
    `src/components/SubmitForm.tsx:204`（`（已自动把 ppp:// 深链还原为 https）`，客户端条件渲染）；
    `/spec` 渲染 `content/PPP.spec.md` 正文（`README.md:16`）。
  - 本条只约束「首页把地址当数据传」的场景，不约束协议说明页的文案。

### 2.5 行内按钮的无障碍

- 行内**只剩复制按钮**（折叠按钮已删，见 §2.1）：`aria-label` + `title` = 「复制导入链接」，`data-testid="import-uri-copy"`。
  - 依据：`src/components/ImportUriRow.tsx:76-87`（按钮块，`aria-label`/`title` @81-82、`data-testid` @83、图标 @85）。
- 按钮宽 44px、`min-height:44px`（border-box，含 1px 边框），**高度随左侧地址块 stretch 拉伸**、图标居中、无文字。
  - 依据：`src/app/globals.css` `.import-uri-btn`（@672-688：`width:44px` @679、`height:auto` @680、
    `min-height:44px` @681，注释 @673-675）。
- 按钮内图标 `color: inherit`，跟随按钮文字色（hover 变 `--fg`）。
  - 依据：`src/app/globals.css:689-695`（`.import-uri-btn .ms-icon` `color:inherit` @689-691、
    `.import-uri-btn:hover` @692-695）。

---

## 3. 卡片里的媒体源原始地址行（`OriginalUrlRow`）

组件：`src/components/OriginalUrlRow.tsx`；样式：`src/app/globals.css:727-785`（`.original-url*`，
窄屏收窄 @778-785）+ 共用纯图标按钮 `src/app/globals.css:701-725`（`.icon-btn`）；
挂载点：`src/components/SourcesTab.tsx:111-122`（`.card-foot` 底部弱化行，`PublisherMeta` 之后）。

### 3.1 结构：标签【媒体源原始地址】+ 截断展示 + 纯图标复制（无展开 / 收起）

- 行结构 = 标签**【媒体源原始地址】** + 地址（**截断展示**）+ 右侧**纯图标**复制按钮；
  **没有展开 / 收起**，不向用户展示完整地址（要看完整地址走上方的导入地址行）。
  - 依据：`src/components/OriginalUrlRow.tsx:14-15`（组件注释「单行省略的地址 + 右侧纯图标复制按钮 /
    **没有展开/收起**，不向用户展示完整地址」）、`src/components/OriginalUrlRow.tsx:60-79`
    （标签 `63`、省略地址 `64-67`、图标按钮 `68-77`，**无 toggle**）。
- 地址**单行省略**（`white-space:nowrap` + `overflow:hidden` + `text-overflow:ellipsis`），
  且 `max-width:40ch` 压制长地址 ⇒ 一律真截断、不占满整行；等宽 **11px**、次要色。
  - 依据：`src/app/globals.css` `.original-url-text`（@757-768，注释 @755-756「永远没有展开态」「一律真截断」、
    `max-width:40ch` @760、`font-size:11px` @762、三件套 @765-767）。
- 视觉**弱于上面的导入地址行**：标签 11px 次要色；本行复制按钮**无边框无背景**
  （hover 只提亮图标色）。
  - 依据：`src/components/OriginalUrlRow.tsx:16`（组件注释同口径）、
    `src/app/globals.css:747-754`（`.original-url-label`，`font-size:11px` @750）、
    `globals.css:769-773`（`.original-url .icon-btn` 边框透明）。
- 解码完成前用 ` ` 占位保持行高，占位 → 地址切换不抖动。
  - 依据：`src/components/OriginalUrlRow.tsx:20`（注释）、`src/components/OriginalUrlRow.tsx:65-66`
    （`{plain || " "}`）。
- **与导入地址行的区别（两者口径不同，必须分清）**：

  | | 导入地址行（§2） | 媒体源原始地址行（本节） |
  | --- | --- | --- |
  | 内容 | `ppp://` 深链：`buildSourceImportUri(s.url, s.sha256, rate)` 派生 | 该源的 **https 订阅地址** `s.url` 本身 |
  | 展示 | **始终全文**，等宽 12px、折行、可选中、无省略 | **单行省略 + `max-width:40ch`**，不展示完整地址 |
  | 折叠切换 | 无（2026-12-07 起删掉） | 从来没有 |
  | 位置 | 卡片核心行 `.card-core`（与主按钮同高） | 底部弱化行 `.card-foot` |
  | 复制图标 | 20px | 16px |

  - 依据：`src/components/SourcesTab.tsx:69`（`importUri` 由 `buildSourceImportUri(...)` 派生）、
    `SourcesTab.tsx:95`（→ `ImportUriRow`）、`SourcesTab.tsx:121`（`<OriginalUrlRow code={hexEncode(s.url)} />`）、
    `src/components/ImportUriRow.tsx:18-21`（导入行全文口径）、
    `src/components/OriginalUrlRow.tsx:14-15`（原始地址行截断口径）。

### 3.2 复制：走 `copyText()`，成败都必须可见反馈

- 复制一律走 `src/lib/clipboard.ts` 的 `copyText()`（§2.3 同口径，绝不静默）。
  - 依据：`src/components/OriginalUrlRow.tsx:50-58`（`onCopy`：`copyText` → `notify`
    → `setState` 定时复位图标 `1500/2400ms`）。
- 成功 / 失败都给**可见反馈**：走**全局 toast**（§2.3 同一口径与依据：
  `src/components/Toast.tsx` + `src/app/globals.css:1994-2093`「全局 toast」段），文案「已复制」/「复制失败」；
  复制成功后图标仍临时换成 `check`（零布局影响，原样保留）。
  - **原位反馈层已删**：`.original-url-status`（绝对定位反馈层 + `role="status"`）、
    「反馈出现时临时隐藏「媒体源原始地址」标签」的占位规则、以及 `.original-url` 上仅为
    反馈层而加的 `position: relative` 与根节点 `data-state` 一并移除 ——
    本行的高度 / 宽度从此只有一个来源（`src/app/globals.css:774-776` 注释即此口径）。
  - 状态色（现住 `src/app/globals.css`「全局 toast」段注释，实测 WCAG 比值）：
    ok 浅 `#15803d` on `#ffffff` = 5.016:1 / 深 `#4ade80` on `#171a20` = 10.001:1；
    fail 浅 `#dc2626` = 4.829:1 / 深 `#f87171` = 6.300:1，两档均 ≥4.5。
- 纯图标按钮：`aria-label` + `title` = 「复制媒体源原始地址」，点击目标 44×44。
  - 依据：`src/components/OriginalUrlRow.tsx:72-73`、`src/app/globals.css:701-714`
    （`.icon-btn` 固定 `width/height:44px` 在 `706-707`）。

### 3.3 SSR HTML / RSC payload 不得含明文（与 §2.4 同口径）

- 服务端只下发 **hex**：`hexEncode(s.url)`；明文只在 **`useEffect` 里 `hexDecode()` 后写入 state**
  （SSR 首屏为空占位，render 期与 `useState` 初始值都拿不到明文）。
  - 依据：`src/components/SourcesTab.tsx:121`（`hexEncode(s.url)`）、
    `src/components/OriginalUrlRow.tsx:33-34,40-42`（`useState("")` +
    `useEffect(() => setPlain(hexDecode(code)), [code])`）、
    `src/lib/plain.ts:4-7`（口径原因：RSC 把 props 原样序列化进 HTML；媒体源原始地址常含
    `manifest.json` 等技术字样）。

---

## 4. 颜色

- 主色拆成**两个变量**，各司其职：
  - **`--accent`**：链接 / 文字色。浅色 `#0071BB`，**暗色主题必须提亮**到 `#4DA6F0`
    （暗底上 `#0071BB` 当文字只有 3.642:1 / 3.385:1，不合格；`#4DA6F0` 对暗底实测 7.167:1 / 6.662:1 / 6.160:1，全部 ≥4.5）。
    - 依据：`src/app/globals.css:13`（浅色 `--accent: #0071BB`）、`globals.css:35-40`
      （暗色提亮的完整理由与实测比值，`--accent: #4DA6F0` 在 `globals.css:40`）、
      `globals.css:71-73`（`a { color: var(--accent) }`）。
  - **`--accent-solid`**：实心底（主按钮 background）+ 白字，**恒 `#0071BB`**（暗色也不变），
    白字对比 **5.148:1 ≥ 4.5**。
    - 依据：`src/app/globals.css:15,41`（浅、暗两处 `--accent-solid: #0071BB`）、
      `globals.css:2,38`（`#0071BB` 对白字 5.148:1）、
      `globals.css:259-263`（`.btn-primary` background 用 `--accent-solid`、文字 `--accent-fg`）。
- **实心底不得用 `#0480BE`**：对白字仅 **4.342:1 < 4.5**，只能做图形 / ≥19px 粗体（品牌渐变、磁贴），
  不得做小字按钮底色。
  - 依据：`src/app/globals.css:4-5`（`#0480BE 对白字 4.342:1 ⇒ 不得做小字按钮底色`）。
  - 以上 5.148:1 / 4.342:1（及暗色各值）已按 WCAG 相对亮度公式独立复算，与注释一致。
- hover / active 另有 `--accent-hover: #005FA3`（对白字 6.633:1）。
  - 依据：`src/app/globals.css:17,42`、`globals.css:3,39`、`globals.css:265-269`（`.btn-primary:hover`）。

---

## 5. 首页布局与卡片结构

### 5.1 首页布局：卡片单列满宽、播放器在前、上下堆叠

- **卡片一律单列满宽**：媒体源卡片 `.card-list` 与播放器卡片 `.players-list` 都是一列 grid，每张卡占一整行；
  **作废**旧「双列」口径——`.card-list-sources` 的双列规则已删，`≥1024px` 只放大 `.card` 内边距。
  - 依据：`src/app/globals.css:325-329`（`.card-list` 注释「始终单列满宽：Kevin 2026-12-06 定」+ 单列 grid）、
    `globals.css:977-981`（`.players-list` 单列 grid）、`globals.css:1120-1125`（≥1024 只放大 `.card` padding；
    `globals.css` 内检索 `.card-list-sources` 选择器 **0 命中**，双列规则确已删除——类名仍挂在
    `src/components/SourcesTab.tsx:66` 的 className 上，只是已无对应样式规则）。
- **首页两容器上下堆叠、均满宽，播放器在前**：DOM 顺序为先 `<PlayersSection />`（支持 PPP 的播放器）、
  后 `<section id="sources">`（社区媒体源）；**作废**旧「≥1024px 左右并列」口径
  （`.home-cols` 的双列 media query 已删，恒为 `minmax(0, 1fr)` 单列）。
  - 依据：`src/app/page.tsx:88-93`（注释「两容器上下堆叠、均满宽：先播放器 → 再媒体源」，
    `<PlayersSection />` @91、`<section id="sources">` @93）、
    `src/app/globals.css:964-972`（`.home-cols` 注释 + `grid-template-columns: minmax(0, 1fr)` @969）、
    `src/components/PlayersSection.tsx:24-25`（组件注释同口径）。
- **两个区块标题行右上角各有 `add` 图标入口**（44×44 触控，语义「提交」）：
  「支持 PPP 的播放器」→ `/submit?type=player`、「社区媒体源」→ `/submit`。
  - 依据：`src/components/PlayersSection.tsx:33-47`（`section-head` + `Link icon-btn` + `<Icon name="add" size={20}>` @45）、
    `src/app/page.tsx:94-106`（同结构，`<Icon name="add" size={20}>` @104）、
    样式 `src/app/globals.css:944-962`（`.section-head` + `.section-head .icon-btn` 复用 `.icon-btn` 触控与描边）。

### 5.2 卡片布局：头部右上加热按钮、核心行、底部弱化行

- **卡片从上到下四段**：头部行（名称 + 必要时「仅限成人」徽标，**右上角**是「增加当量」加热按钮）→
  描述行 → 核心行（导入地址全文 + 复制 + 「导入到播放器」+ 管理员 `edit`）→
  底部弱化行（`发布者 · 相对时间` + 原始地址 + 复制）；**底部行之后卡片内不再有任何按钮**。
  - 依据：`src/components/SourcesTab.tsx:31-43`（组件注释即此结构）、
    `SourcesTab.tsx:72-123`（`.card` 内依次 `card-head` @74、`card-desc` @90、`card-core` @94、`card-foot` @113）。
- **加热按钮绝对定位在卡片右上角，`.card-head` 让出 `padding-right:88px`**：
  头部高度只由标题行决定，不被 44px 按钮撑高；标题与徽标一律不被压住（数字越大按钮越宽，留 88 覆盖 5 位数）。
  - 依据：`src/app/globals.css:338-339`（`.card` `position:relative` 作锚点）、
    `globals.css:347-357`（`.card-head`：`position:relative` @348、`flex-wrap:wrap` @352、
    `padding-right:88px` @356，让位注释 @354-355）、
    `globals.css:360-366`（`.card-head-actions` `position:absolute; top:0; right:0`）、
    `globals.css:358-359`（注释「加热按钮绝对定位…头部高度只由标题行决定」）。
- **未登录态 `.card-head:has(.auth-bar) { padding-right: 0 }`**：点加热时组件换成
  「连接钱包」引导条（比图标按钮宽），动作区回到普通流、头部自然变高，引导条绝不浮到标题上；
  此时右上角不再有绝对定位元素，撤掉 88px 让位把整行宽度还给提示条（否则 390 下提示条被压到 248px 断行）。
  - 依据：`src/app/globals.css:370-378`（`.card-head-actions:has(.auth-bar)` 回普通流 + 右对齐换行）、
    `globals.css:379-383`（`.card-head:has(.auth-bar)` `padding-right:0` 及理由注释）、
    `src/components/StakeButton.tsx:124-135`（未登录渲染 `<span class="auth-bar">` + 加热按钮同排并列）。
- **核心行 `.card-core`**：`display:flex` + `flex-wrap:wrap` + `align-items:stretch`（等高对齐，详见 §2.2）。
  - 依据：`src/app/globals.css:475-487`。
- **底部弱化行 `.card-foot`**：`PublisherMeta` + `OriginalUrlRow` 两段等高（都 44px 触控行）、
  顶部虚线已删（分隔靠留白），本行专用次要色 `--muted` 覆盖（≥4.6:1）。
  - 依据：`src/app/globals.css:569-590`（`.card-foot` 注释 + `--muted` 覆盖 @575-580 + `padding-top:0` @589）、
    `globals.css:596-611`（`.card-foot .card-publisher` / `.card-foot .original-url` 等高与换行）、
    `src/components/SourcesTab.tsx:111-122`（挂载，注释「此行之后卡片内不再有按钮」）。

### 5.3 「增加当量」加热按钮 = 图标 + 当量数字

- **按钮结构 = 火焰图标（`local_fire_department` 20px）+ 当量数字**（不再是纯图标按钮）：
  类名 `.heat-btn` / `.heat-count`，与播放器投票 `.vote-btn` / `.vote-count` 同构但自成一类
  （自适应宽、44 高、不换行、数字 `tabular-nums`；**卡上只写数值不写单位**，单位留在弹窗里）。
  - 依据：`src/components/StakeButton.tsx:108-122`（按钮块：`aria-label`/`title` @113-114、
    `data-testid="source-heat-btn"` @115、`<Icon name="local_fire_department" size={20}>` @117、
    `<span class="heat-count">` @118-120）、
    `src/app/globals.css:384-422`（`.heat-btn` 结构注释 @384-387、本体 @388-406、
    `.heat-btn .ms-icon` @407-410、`.heat-count` @411-414（`tabular-nums` @413）、
    `:hover` @415-418、`:focus-visible` @419-422）。
- **数字取该源 `trust_weight`**：`tnt` prop 由服务端 `Number(s.trust_weight ?? 0)` 传入。
  - 依据：`src/components/SourcesTab.tsx:86`（`tnt={Number(s.trust_weight ?? 0)}`）、
    `src/components/StakeButton.tsx:33-34`（prop 注释 = `sources.trust_weight`）。
- **`formatTnt()`：整数不带小数（`12`、`0`），小数最多两位（`12.5`、`12.55`），卡上不写单位**。
  - 依据：`src/components/StakeButton.tsx:8-15`（`formatTnt` 实现与注释）、
    `StakeButton.tsx:105-106`（`tntText = formatTnt(tntOverride ?? tnt)`）。
- 尺寸与无障碍：`min-width:44px`、`width:auto`、`height:44px`（数字到 5 位也不溢出）；
  **`aria-label` / `title` = 「增加当量（当前 N FUEL）」**。
  - 依据：`src/app/globals.css:388-406`（`min-width:44px` @394、`width:auto` @395、`height:44px` @396）、
    `src/components/StakeButton.tsx:107,113-114`（`heatLabel` 模板）。
- **质押成功后先用响应里的 `trustWeight` 就地更新，再 `router.refresh()`**：
  不依赖 refresh 的重渲染时序，避免「余额已扣而数字未动」的空窗；失败路径不写覆盖值。
  - 依据：`src/components/StakeButton.tsx:43-44`（`tntOverride` state 注释）、
    `StakeButton.tsx:80-97`（响应类型含 `trustWeight` @83、`setTntOverride(json.trustWeight)` @95、
    `router.refresh()` @97 及注释 @94）。
- 未登录：引导条旁**仍保留按钮与数字**（同排并列，放不下整体换行）。
  - 依据：`src/components/StakeButton.tsx:124-135`。
- 弹窗标题 `增加当量 ·「{sourceName}」`，单位与完整口径只在弹窗里出现。
  - 依据：`src/components/StakeButton.tsx:143-152`（弹窗文案，含 `FUEL` 与「加热后随时可冷却」）。

### 5.4 管理员编辑入口（服务端判定）

- **位置**：源卡核心行【导入到播放器】**右侧**的 `edit` 图标（20px，44×44 触控，语义是链接）。
  - 依据：`src/components/SourcesTab.tsx:94-110`（`.card-core` 内 `ImportPlayerButton` @96 之后即
    `{admin && <a className="admin-edit" …>}` @99-109）、
    `src/app/globals.css:516-543`（`.card-core .admin-edit` 样式与注释：视觉同 `.icon-btn`、语义是链接）。
- **服务端 `isAdmin()` 判定，非管理员 SSR HTML 与 RSC payload 里不存在该元素**（不是 CSS 隐藏）：
  - 依据：`src/components/SourcesTab.tsx:50-52`（注释点名此口径 + `const admin = isAdmin(address)`）、
    `src/lib/session.ts:78-81`（`isAdmin()`；`isAdminConfigured()` 在 `73-76`，未配置时 `/admin` 404）、
    `src/app/admin/page.tsx:36-38`（页面级 `notFound()` 兜底）。
- **链接 `/admin?edit=<id>`，管理面板自动展开该源编辑器并滚到视口中间**。
  - 依据：`src/components/SourcesTab.tsx:102`（`href={`/admin?edit=${s.id}`}`，
    `aria-label`/`title` @103-104、`data-testid="source-admin-edit"` @105）、
    `src/components/AdminPanel.tsx:62`（`useSearchParams().get("edit")`）、
    `src/components/AdminPanel.tsx:243-247`（`defaultOpen={editId === s.id}`）、
    `src/components/SourceEditor.tsx:73-90`（深链展开 + `scrollIntoView({block:"center"})` 一次性滚动）、
    `src/components/AdminSourcesSection.tsx:34,117`（`defaultOpen` 下传）。
- 触控与焦点：`width:44px` + `min-height:44px`（高度随核心行 stretch）、`:hover` / `:focus-visible` 提亮。
  - 依据：`src/app/globals.css:519-543`。

### 5.5 卡片元信息行：发布者 + 相对时间

- 卡片底部**元信息行**，文案 `发布者 <掩码地址> · <相对时间>`；弱化小字（12px + 次要色、可折行），
  视觉必须弱于卡片主按钮；媒体源卡片与播放器卡片共用同一组件。
  - 依据：`src/components/PublisherMeta.tsx`（口径注释 @3-12、组件本体 @13-32、渲染 @25-30）、
    样式 `src/app/globals.css` `.card-publisher`（@613-621，注释 @613-614）；
    底部行内的等高与字号覆盖 `.card-foot .card-publisher`（@596-605，`font-size:11px` @604）。
  - 挂载点：媒体源 `src/components/SourcesTab.tsx:115-119`（`fallback="匿名提交"` @118）、
    播放器 `src/components/PlayersSection.tsx:113-117`（`fallback="团队录入"` @116）。
- **地址展示与回退**（一律不编造地址）：
  - 有真实地址 → `shortAddress()`@`src/lib/format.ts`（@18）掩码成 `0x1234…abcd`，`title` 给完整地址便于核对；
  - 无地址（`null` / `undefined` / 空串）→ 走 fallback：媒体源写「**匿名提交**」、播放器写「**团队录入**」，
    此时**不渲染 `title`**；
  - **全零地址 `0x000…000`**（seed 库真值，非 `NULL`）同样归入「未提供」⇒ 走同一 fallback，
    不给用户看 `发布者 0x0000…0000`；判定走 `isZeroAddress()`@`src/lib/format.ts`（@32），
    调用点 `src/components/PublisherMeta.tsx:25`。
- **相对时间口径**（`fmtAgo()`@`src/lib/format.ts`（@94），数字保持阿拉伯数字）：
  <1 分「刚刚」、<1 时「N 分之前」、<1 天「N 时 M 分之前」、<1 年「N 天 M 时之前」、
  ≥1 年「N 年 M 天之前」；`M = 0` 时省略后半段（如「N 时之前」）；未来时间与解析失败一律「刚刚」
  （档位实现见 `fmtAgoParts()`@`src/lib/format.ts:69-86`，注释 @61-68、@88-93）。
- **相对时间必须在 server component 里算**：`fmtAgo(at)` 在 `PublisherMeta` 渲染期直接产出文本
  （该组件无 `"use client"`，两侧挂载方 `SourcesTab` / `PlayersSection` 均为 server component）；
  **不得**把相对时间交给客户端组件或定时器刷新——SSR 与客户端时间不一致会造成 hydration mismatch。

---

## 6. 文案口径：一句话注解 vs PPP 名词全称（Kevin 2026-12-07）

- **两套口径，不得混用**：
  - **面向用户的一句话注解（tagline）**：「**一个安全方便的开放媒体源协议**」——
    用于 **title / OG 标题** 与一切面向用户的注解位置。
    - 依据（已实现）：`src/app/layout.tsx:11`（`title.default`）、`src/app/layout.tsx:25`
      （`openGraph.title`）、`src/app/page.tsx:12`（首页 `title.absolute`，绕开 `%s · PPP` 模板）。
  - **「Pluggable Payload Protocol / 可插拔载荷协议」是 PPP 三字母的名词含义**，
    **只在技术向位置出现**（规范、术语表、about 技术段、页脚指向 `/spec` 处）。
    - 依据（已实现）：`src/app/layout.tsx` 头部 `.brand-full`（`PPP (Pluggable Payload Protocol)`，
      ≤480px 收起；页脚 2026-12-08 起已删去 `PPP · Pluggable Payload Protocol ·` 前缀，避免与头部重复）、
      `src/app/about/page.tsx:21`（技术定义段）、`content/PPP.spec.md:1,3,41`（规范标题 / 定位声明 / 术语表）、
      `public/site.webmanifest:4`、`src/app/quick/page.tsx`（速查页技术正文）。
  - 口径出处：commit `0d37978`（message 记录 Kevin 原话：句子用「一个安全方便的开放媒体源协议」，
    名词含义只在技术向位置使用）。
- **现状记录（非 tagline 位置，暂按描述句处理）**：`src/app/layout.tsx:14`（`metadata.description`）与
  `layout.tsx:26`（`openGraph.description`）目前仍是名词全称句式
  （「PPP（Pluggable Payload Protocol / 可插拔载荷协议）对外站点：…」），
  首页 hero 副文案 `src/app/page.tsx:57-61` 是**定义段**（技术向，用名词全称，止于「由用户自主装载至播放器中」）。
  若 Kevin 后续把「描述句」也划入 tagline 口径，改 `layout.tsx:14,26` 即可 —— **观察项，本文不代改码**。
- 协议内容（地址语法、字母表、错误码）仍归 `content/PPP.spec.md`，见 §7。

---

## 7. 本文如何维护

- **改 UI 口径先改本文，再改码**：口径变更（图标、导入地址行 / 加热按钮 / 管理员编辑入口 /
  媒体源原始地址行、颜色、首页布局 / 卡片结构 / 卡片元信息行、文案口径）
  先在这里落规则与依据，代码随后跟上；改完码回填 `path:line`（或选择器 / 函数名引用；或把「待实现」标记去掉）。
- **每条规则必须能在仓内找到实现依据**（`path:line`、选择器 / 函数名或文件名）；找不到的要么删掉，要么显式标「待实现」——
  本文不允许出现凭空规定。行号会随代码漂移，引用前先核对（本轮 2026-12-07 已全量重校一次）。
- **本文不替代协议规范**：地址语法、字母表、哈希、错误码等协议内容归 `content/PPP.spec.md`
  （真源在 `co-drink/ppp` 仓，改法见 `README.md`「规范正文的真源与副本」一节）；
  本文只管「这个站点的前端长什么样、怎么写」。协议内容不要抄进来，UI 口径也不要写进协议规范。
- 与 `src/` 代码冲突时：先确认是代码过时还是本文过时，按上一条的优先级处理，不要绕过本文直接改码。

## 媒体源卡片：统计 / 燃料 / PIN / 点赞点踩（2026-12-09 定案）

卡片头部右侧一行三组，全部 44px 高、顶部对齐，自左向右：

| 组 | 容器 | 规格 |
|---|---|---|
| 统计徽标 | `.stats-badges` | 「总」+ 总量、「今」+ `+N`，13px 字形 + 11px 数字 |
| 添加燃料 | `.heat-btn` | FUEL 油桶图标 + **累计消耗**数字；已 PIN 时数字右侧 6px 实心圆点 |
| 点赞/点踩 | `.card-votes` | 两枚 `.vote-btn-sm` **上下排列**，各 22px，合计 44px；各含图标 + 计数 |

`.card-head:has(.card-votes){padding-right:196px}` —— 标题不得压到右侧三件套。

### 业务口径（八条）

1. 原「加热/增加当量」→ **添加燃料**，图标 = FUEL；
2. 每源一个燃料账户（`source_fuel`）：用户添加 = 从自己余额**划转**到该源账户，**不退**；
3. **任何登录用户**都可添加燃料；
4. **该源发布者本人或管理员**可 PIN / 改火力 / 取消 PIN；
5. 列表排序：有 PIN 的在前 → PIN 内按火力（FUEL/天）**降序** → 其余按 `trust_weight` 降序；
6. PIN 火力 = **FUEL/天**，整数、最小 1；
7. PIN 持续消耗源账户；`cost = rate × 经过时间`，不足则烧到 0；**烧空即自动解除 PIN**，之后充值不自动恢复；
8. 卡片按钮上的数字 = 该源**累计消耗**（`consumed`，只增不减）。

- 结算方式：**惰性结算**（读列表 / 写操作时按 `accrued_at` 补齐），不依赖 cron。
- 老「质押/冷却取回」通道**已退役**：历史质押额一次性转入源燃料账户（`DELETE FROM source_stakes`）。
- 点赞/点踩：三态互斥（再点同一项 = 取消），**不涉 FUEL 账本**；表 `source_votes`。
- 文案统一写 **PIN**（大写），不写 pin / Pin。

### 统计徽标：两格恒在，缺值写「?」（2026-12-09 Kevin）

- 每张卡片**恒出两格**：`总 <片总量>`、`今 +<今日新增>`；
- `items` / `dailyNew` 为 `null`（上游拿不到 / 该源未实现 stats）→ 那一格显示 **`?`**，弱化色，`title`/`aria-label` 写「未知」；
- **不写 0 充数**（0 = 确实没有，`?` = 不知道）；估算值加「约」；≥10000 折成「万」。

### PIN 扣费时间线（整天预扣，无半天颗粒度）

1. **PIN 的那一刻**立即扣第一天的量（`balance -= rate`、`consumed += rate`），并从此开始计时；
2. **每满 24 小时**再扣一次（扣的是**下一天**的量），如此循环；
3. 某一次扣款时余额不足 ⇒ 把余额烧到 0、**立即解除 PIN**，之后充值不会自动恢复；
4. 余额刚好够扣到 0 时 PIN 仍在，下一次扣款失败才解除；
5. 所有数值取整（FUEL 最小单位 1），没有 0.5 天 / 0.5 FUEL。

### 底部标签栏：透明悬浮坞（2026-12-09 Kevin 口径）

1. **容器完全透明**：`.bottom-tabs` 不许有任何背景色、毛玻璃、描边、阴影或伪元素底；只有 `.bottom-tab` 自身有底色。
   Tab 之间、Tab 两侧、Tab 与坞边缘之间的空隙**必须透出底层页面内容**。
2. **圆角一体**：坞 24px 圆角 + `overflow: clip`，内边距 5px ⇒ Tab 取 19px（= 24 − 5，同心圆角），
   外角弧线与坞轮廓平行，不出现圆角不匹配、露直角、断层或多余空隙。
   **不得**用「给整条栏铺背景色」来伪造圆角。
3. **几何**：坞左右各 12px、离底 12px（+ 安全区），宽屏上限 420px 居中；Tab 等分坞内宽度、高 44px（触控目标）。
4. **未选中项**也要有自己的不透明底色（`var(--card)` + 1px `var(--border)` 描边），
   否则夜间与页面底色只差 6 级会糊在一起，看起来像「一块蓝 + 一段裸字」。文字色仍走 muted，不改配色逻辑。
5. `body` 底部留白 80px，滚到底时最后一行停在坞上方。

### 底部标签栏 v4：蓝色 bar + 凸出的圆角 Tab（2026-12-09 Kevin 口径）

1. **bar**：满屏宽（`left:0/right:0`）、贴视口底、高 56px（+安全区），底色 `var(--accent-solid)`，四角不切圆角。
2. **Tab**：立在这条 bar 的上沿、向上凸出 44px（`align-items:flex-start` + `margin-top:-44px`），
   顶部圆角 14px，下角留在 bar 的上沿。
3. **凹角**：Tab 下角与 bar 上沿之间用 `::before` / `::after` 画 16×16 的「拱肩」——
   底色 `background: inherit`（跟着 Tab 自己的颜色），mask 挖掉一个以角为圆心的 16px 圆盘，
   留下圆盘外侧的凹曲线 ⇒ Tab 看起来是从 bar 上「长」出来的，不是贴在 bar 上。
4. **配色不动**：选中 Tab = `var(--accent-solid)`，与 bar 同色 ⇒ 连成一体（选中态由白字/白色图标 + 凸起形状表达）；
   未选中 Tab = `var(--card)` + 1px `var(--border)`。
5. `body` 底部留白 112px（bar 56 + 凸出 44），滚到底内容不被遮。

### 底部标签栏 v5：细蓝线 + 仅选中态粘连（2026-12-09 Kevin 口径）

1. **bar 高度** = 原 56px 的 1/20 = **2.8px**（变量 `--tabbar-h`），蓝色细线贴视口底；
2. **只有选中态粘连**：Tab 下角的两瓣拱肩（`::before` / `::after`）只画在 `[aria-current="page"]` 上；
   未选中 Tab 用 `content: none` 关掉，左右下角直角收口，只作为立在线上的一块独立圆角块；
3. Tab 仍向上凸出 44px，拱肩半径 16px，配色不变（选中 `--accent-solid`、未选中 `--card` + 1px `--border`）；
4. `body` 底部留白 56px（线 2.8 + Tab 44 + 余量）。

### 「我的」页（2026-12-10 改名 + 重排）

- 路径 `/wallet` → **`/my`**（`next.config.mjs` 里 308 永久跳转；顶栏入口文案「我的」）；
- 版面顺序：标题「我的」→ 三张余额卡 → **「充值」按钮** → 我的燃料投入 → 最近充值 → 邀请链接；
- **充值表单收进模态框**（`.modal-backdrop` / `.modal`）：收款地址 + tx hash + 提交，正文不再常驻表单；
- 「我的燃料投入」「最近充值」各自是 `.card` 分区；最近充值默认 5 条，超出给「展开全部（N）」；
- 空状态给入口链接「去媒体源」。

## 卡片分享模态框与暗色海报（2026-12-26 定案）

本节记录卡片分享的入口行为、分享文案、分享模态框与海报口径。归属标注见本节末「归属标注」小节：
**「Kevin 拍板 · 2026-12-26」** = 风格选择（暗色海报）与「点击同时复制并开模态框」；
**「Zang 裁定 · 一句话可改」** = 二维码编码目标与上限退回、客户端 Canvas 渲染、按钮组构成。
未落盘的实现一律标 **「待实现」**，不给行号。

### 入口：分享按钮一点做两件事（Kevin 拍板 · 2026-12-26）

- 入口是卡片上**既有**的分享按钮 `ShareButton`（`data-testid="source-share"`）。
  依据：`ShareButton()`@`src/components/ShareButton.tsx`（`data-testid="source-share"` 已在该文件）。
- 点一下**同时做两件事**，顺序固定：
  1. **先把分享文案复制进剪贴板并弹既有 toast**——复制必须在**用户手势内先发起**（不得先开模态再补复制）；
  2. **再打开分享模态框**。
  - 依据：复制 + toast 链路已有——`copyText()`@`src/lib/clipboard.ts`、`useToast()`@`src/components/Toast.tsx`（现由 `onShare()`@`src/components/ShareButton.tsx` 调用）；
    「点击同时复制并开模态框」与「先复制后开模态」的顺序为 **Kevin 拍板 · 2026-12-26**，开模态部分 ~~**待实现**~~ **已实现**（原标「待实现」，实现已落盘）——
    `SharePosterModal()`@`src/components/SharePosterModal.tsx`；入口 `ShareButton()`@`src/components/ShareButton.tsx`（`onClick()` 先复制、后 `setOpen(true)` 开模态）。

### 分享文案（逐字，不得出现第二种措辞）

文案只有这一种写法（`{源名}` = 源名、`{短链}` = 短链）：

```
「{源名}」用 PPP 播放器一个链接就能装进去：{短链}
免注册，导入前先校验来源；换播放器也不用重来。
```

- 两行之间是**换行**（`\n`），中间不得加空行、标点或其它修饰；**不得出现第二种措辞**。
- 依据：`shareText()`@`src/components/ShareButton.tsx`（旧名，**已被改名取代**，旧名保留留痕——现名 `shareTextFor()`）；
  现依据 `shareTextFor()` 与 `ShareButton()`@`src/components/ShareButton.tsx`（现已是该逐字文案）。

### 分享模态框（`share-modal`）

- 容器 `data-testid="share-modal"`，`aria-label` 逐字为「分享这个源」。
- 关闭方式三种，任一即可：**Esc / 点遮罩 / 关闭按钮**（关闭按钮 `data-testid="share-close"`）。
- 内部结构 = **海报图 + 三个按钮**：
  - 海报图：`data-testid="share-poster-img"`，`alt` 逐字为「源名的分享海报」（`{源名}` 取实际源名）；
  - 按钮组（构成属 **Zang 裁定 · 一句话可改**）：复制文案（`data-testid="share-copy-text"`）、
    保存图片（`data-testid="share-save-img"`）、复制图片（`data-testid="share-copy-img"`）。
- 依据：以上 testid / 结构 ~~**待实现**~~ **已实现**（原标「待实现」，实现已落盘）——`SharePosterModal()`@`src/components/SharePosterModal.tsx`；
  模态框样式挂既有 `.modal-backdrop` / `.modal`（`src/app/globals.css`，参照「我的」页充值模态框），
  另有 `share-` 前缀规则在 `src/app/globals.css` 文件末尾（只记选择器名，不给行号）：
  `.share-modal`、`.share-modal-head`、`.share-modal-head h3`、`.share-close`、`.share-close:hover`、`.share-poster-img`、`.share-poster-note`。

### 暗色海报（B 构型，1080 × 1350 PNG）

- Kevin 拍板选**暗色海报（B 构型）**（**Kevin 拍板 · 2026-12-26**）：只此一版，不再出浅色 / 其它构型。
- 逻辑尺寸 **1080 × 1350**，导出 **PNG**。
- **全部在浏览器端用 Canvas 2D 绘制**（**Zang 裁定 · 一句话可改**）：**服务端不出图、不调任何在线出图服务**。
  - 依据：~~**待实现**~~ **已实现**（原标「待实现」，实现已落盘）——海报渲染 `renderSharePoster()`@`src/lib/share-poster.ts`
    （**1080 × 1350**，浏览器端 Canvas 2D）；二维码绘制复用已装的 `qrcode`（`package.json`），但出图仍只发生在浏览器端。

### 海报必含元素（逐字，自上而下）

1. 顶部左：**「PPP · 可插拔载荷协议」**加站点 logo（`/ppp-icon.svg`，**加载失败跳过**、不画占位）；
   依据：logo 源件 `public/ppp-icon.svg`（单一真源，同 `src/app/layout.tsx` 的 `/ppp-icon.svg` 用法）。
2. 顶部右：**「love3p.com」**。
3. 标题 = **源名**（最多 **2 行**，超出**省略号**）。
4. **成人源**（`rate` 属成人档、`matureFromRate` 为真）画**「仅限成人」**徽标；非成人源不画。
   依据：`matureFromRate()`@`src/lib/ppp-uri.ts`。
5. **一句话介绍**（`plainIntro` 结果，最多 **3 行**，为空**不画**）。
   依据：`plainIntro()`@`src/lib/plain.ts`。
6. **统计行**（有值才画，「N 条内容」与「每日 +M」用**「 · 」**连接，都无则**不画**）。
7. **白底圆角二维码方块**（见下节二维码口径）。
8. 二维码下方**小字**（文案见下节，随二维码分支变化）。
9. **短链文本**（`shortUrl` **去掉协议头**）。
10. 底部一行逐字：**「一个链接，把媒体源装进播放器」**。

### 二维码编码目标（Zang 裁定 · 一句话可改）

- **（旧口径 · 已被取代，原句保留留痕，不再执行）** **编码导入地址 `importUri`**；**仅当 `importUri` 长度超过 `QR_MAX_CHARS`（800，源 `src/app/[id]/qr-limit.ts`）时**，
  退回编码短链 `shortUrl`。
  **已被 v-next（512 显示态，Kevin 拍板 · 2026-12-26）取代。**
- **新口径（v-next · 512 显示态，Kevin 拍板 · 2026-12-26）**：分享海报二维码一律编码**「512 显示态」**：
  - 先调 `compactImportUri()`（`src/lib/ppp-uri.ts`，阈值常量 `SHARE_URI_MAX` = **512**）**从尾部逐条删 `m=` 备用域名**，
    直到整串**不大于 512**；
  - **永不删 `src` / `sha256` / `id` 三段**；**不做字符串硬截断，不重新编码**；
  - 理由：参数顺序固定为 `src` → `m` → `sha256` → `id`，`m` 按声明顺序即优先级，且 `m` 不进 `addressIdentity`
    （规范 v1.1 第②条：加删 `m` 不改导入身份、不产生第二条源记录、不分裂缓存）。
  - **仅当压缩后仍大于 `QR_MAX_CHARS`（800）才退回编码短链**（这是最后的扫码可用性硬线）。
  - **若删光 `m` 仍大于 512**：仍用无镜像版（核心三件套完整），**不回退短链**（**Zang 裁定 · 一句话可改**）。
- **（旧口径 · 已被取代，原句保留留痕，不再执行）** 二维码下方小字两分支，逐字：
  - 正常分支（编码 `importUri`）：**「扫码导入到 PPP 播放器」**；
  - 退回短链分支（编码 `shortUrl`）：**「扫码打开，点「在播放器中打开」」**。
  **已被 v-next 四分支口径取代**（分支拆分见下）。
- **新口径：二维码下方小字四分支**，逐字：
  - `full`：**「扫码导入到 PPP 播放器」**；
  - `compact` 且 `droppedMirrors` **大于 0**：**「扫码导入到 PPP 播放器（已省略 N 个备用域名）」**（N = 实际删除条数）；
  - `compact` 且 `droppedMirrors` **为 0**：同上一种写法（**无省略后缀**），即 **「扫码导入到 PPP 播放器」**；
  - `short`：**「扫码打开，点「在播放器中打开」」**。
- **不静默**：省略了多少条备用域名**必须在图上告知用户**。
- 上限与退回依据：`QR_MAX_CHARS`（= 800）与 `shouldRenderQr()`@`src/app/[id]/qr-limit.ts`（上限定值的既有理由注释同文件）。
- 实现依据（二维码目标项原为「待实现」，现**已实现**、原标保留留痕）：
  三态 `posterQrTarget()`@`src/lib/share-poster.ts`（`full` / `compact` / `short`）；
  压缩 `compactImportUri()` 与 `SHARE_URI_MAX`@`src/lib/ppp-uri.ts`；阈值 `QR_MAX_CHARS`@`src/app/[id]/qr-limit.ts`。
- **实测记录**：已实测线上 6 条 active 源 `importUri` 最长 **372 字符**，均在 800 以内
  （取样时刻 2026-12-26，来源 `https://love3p.com/api/sources.json`，**6 条均 `droppedMirrors` 为 0**）——即现状下二维码走正常分支。
  - 合成用例一：**559 字符、带 3 条 `m`** → 丢 2 条得 **469 字符**，且 `src` / `sha256` / `id` 三段仍在；
  - 合成用例二：**624 字符、无 `m`** → **原样返回、不抛错**。

### 海报纵向布局（底部不重叠，2026-12-26 实测定值）

- 画布 **1080 × 1350**（下文 H = 1350）。
- 二维码白底方块：**边长 400**，`boxY = H − 616`（方块底 = **1134**）。
- 二维码下方提示行：最多 **2 行**，**行高 40**；**末行 y = H − 150**，两行时**首行 y = H − 190**。
- **短链行 y = H − 102**。
- **标语行 y = H − 60**。
- **实测无重叠、无裁切**（底部各行互不压字、不被画布裁掉）。
- 模态框约束：海报图 **`max-height: 56vh`**；模态 **`max-height: 88vh`、可滚动**——避免竖图把按钮顶出视口。
- 依据：版面数值在 `renderSharePoster()`@`src/lib/share-poster.ts`；
  模态样式 `.share-poster-img`（`max-height: 56vh`）与 `.share-modal`（`max-height: 88vh`、`overflow-y: auto`）@`src/app/globals.css` 文件末尾。

### 明文硬线不变（沿用 §2.4）

- 导入地址以 **hex 进浏览器**（`hexEncode()` / `hexDecode()`@`src/lib/plain.ts`），**SSR HTML 与 RSC payload 不得含 `ppp://` 明文**——
  分享海报 / 模态框这条线**不豁免**：海报是客户端 Canvas 产物，`importUri` 只以 hex 形态进组件 props。
- 依据：同 §2.4（`hexEncode` / `hexDecode`@`src/lib/plain.ts`）。

### 失败面（不得进死胡同）

- **海报生成失败**：模态框显示逐字文案**「海报生成失败，可直接复制文案分享」**，
  **禁用**「保存图片」与「复制图片」两个按钮，**复制文案仍可用**——分享动作始终有一条活路。
- **复制图片**在不支持的环境（如部分浏览器 / 非安全上下文）：toast 逐字**「复制图片失败，请长按图片保存」**。
- **保存图片文件名**：`ppp-share-` + `sourceId` + `.png`。
- 依据：失败面 ~~**待实现**~~ **已实现**（原标「待实现」，实现已落盘）——`SharePosterModal()`@`src/components/SharePosterModal.tsx`
  （`error` 态文案与两按钮 `disabled`、文件名 `ppp-share-${sourceId}.png`、复制图片失败 toast 均在该文件）；toast 走 `notify()`@`src/components/Toast.tsx`（error 态）。

### 归属标注

| 条目 | 归属 |
|---|---|
| 风格选择（暗色海报 B 构型） | **Kevin 拍板 · 2026-12-26** |
| 点击同时复制并开模态框（复制先发起） | **Kevin 拍板 · 2026-12-26** |
| 二维码编码目标与上限退回（`importUri` / 800 / 短链退回；其中「编码目标」一条已被 v-next（512 显示态）取代，原句留痕） | **Zang 裁定 · 一句话可改** |
| 客户端 Canvas 2D 渲染（服务端不出图） | **Zang 裁定 · 一句话可改** |
| 模态框按钮组构成（复制文案 / 保存图片 / 复制图片） | **Zang 裁定 · 一句话可改** |
| 512 显示态（丢尾部 `m`、保留核心） | **Kevin 拍板 · 2026-12-26** |
| 无 `m` 可删时保核心、>800 才退短链 | **Zang 裁定 · 一句话可改** |
