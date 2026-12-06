# 前端 UI 规范（ppp_site）

> **定位**：本仓自己的 UI 口径（图标体系、卡片导入地址行 / 原始地址行、颜色）。
> 协议规范是 `content/PPP.spec.md`（`co-drink/ppp` 仓 `docs/PPP.spec.md` 的构建副本），
> **本文不替代协议规范、也不复制其内容**；两者各管一摊。
>
> **体例**：每条规则后标注仓内依据（`path:line`）。标 **「待实现」** 的条目是已定口径但仓内尚无对应代码，改码时补齐。

---

## 1. 图标体系：Google Material Symbols（自托管内联）

### 1.1 用哪套、怎么渲染

- 图标统一用 **Google Material Symbols · Outlined**，24px 网格（源文件 `<name>_24px.svg`），
  官方 viewBox **`0 -960 960 960`**（960 网格，y 从 -960 起）。
  - 依据：`src/lib/material-symbols.ts:8`（来源写明 24px 网格）、`src/lib/material-symbols.ts:15`
    （`MATERIAL_SYMBOL_VIEW_BOX = "0 -960 960 960"`）、`src/components/Icon.tsx:30`（`viewBox={MATERIAL_SYMBOL_VIEW_BOX}`）。
- path 数据**集中存放**在 `src/lib/material-symbols.ts`（`MATERIAL_SYMBOLS` 表，逐条带来源注释），
  由 **`src/components/Icon.tsx`** 统一渲染为内联 `<svg><path/></svg>`。
  - 依据：`src/lib/material-symbols.ts:17-38`（表 + 逐条来源注释，8 条）、`src/components/Icon.tsx:1,27,40`。
- 图标颜色 **`fill="currentColor"`**，跟随所在文字颜色，不写死色值。
  - 依据：`src/components/Icon.tsx:33`。
- 按钮内的图标块级化（`display:block`），避免行内基线偏移。
  - 依据：`src/app/globals.css:460-462`（`.ms-icon { display: block }`，注释 `globals.css:458-459`）。

### 1.2 为什么自托管（不引 Google Fonts CDN / 图标字体）

- **自托管内联 path，禁止引外链字体或 CDN**。两条理由：大陆网络不可达 Google Fonts；
  首屏多一个阻塞请求。
  - 依据：`src/components/Icon.tsx:6-8`（「全部内联渲染，不引任何外链字体 / CDN」）、
    `src/lib/material-symbols.ts:7-8`（来源只写 GitHub 仓地址，仅作出处注释，不引资源）、
    `src/app/globals.css:458-459`（「无外链字体/CDN」）。
  - 实测：全仓检索 `@font-face` / `fonts.googleapis` / `fonts.gstatic` / `material-icons` /
    `.woff` / `.woff2` / `.ttf`（`src/`、`public/`、`scripts/`、`next.config.mjs`、`package.json`）—— **0 命中**。

### 1.3 path 的来源与许可（红线）

- path **必须**取自官方仓 `https://github.com/google/material-design-icons` 的
  `symbols/web/<name>/materialsymbolsoutlined/<name>_24px.svg`（Outlined 变体，24px）。
  - 依据：`src/lib/material-symbols.ts:7-8`；现存 8 个图标
    （`expand_more` / `expand_less` / `content_copy` / `check` / `link` / `explosion` / `ac_unit` / `download`）
    的逐条来源注释（`material-symbols.ts:18,20,22,25,27,29,32,35`）即指向该路径（清单见 §1.7）。
  - **已实测**：8 条 path 与官方仓同名 SVG 的 `<path d>` **逐字节一致**
    （2026-12-06 复测，含本批新增的 `explosion` / `ac_unit` / `download`）。
- 许可 **Apache-2.0**（官方仓 license，SPDX `Apache-2.0`；`material-symbols.ts:6` 的 LICENSE 链接可访问）；
  **文件头必须保留来源与许可注释**，不得删。
  - 依据：`src/lib/material-symbols.ts:2-11`（「来源与许可」块）。
- **禁止自行绘制 / 改写 path 数值**（含缩放、镜像、简化）。
  - 依据：`src/lib/material-symbols.ts:10-11`（「新增图标必须从上述仓库同名 SVG 取 `<path d>` 原值粘贴，
    禁止自绘、禁止改写数值」）。

### 1.4 尺寸

- **默认 20px**（`<Icon>` 不传 `size` 即 20，宽高相等）。
  - 依据：`src/components/Icon.tsx:16,21-22`。
- **密集行（卡片内操作行）的按钮图标 18–20px**：现状导入行两枚取 **20**、原始地址行复制取 **18**、
  卡片「增加当量」取 **20**、播放器卡片「下载」取 **18**、投票两枚取 **20**。
  - 依据：`src/components/ImportUriRow.tsx:83,94`（`size={20}`）、
    `src/components/OriginalUrlRow.tsx:67`（`size={18}`）、`src/components/StakeButton.tsx:108`（`size={20}`）、
    `src/components/PlayersSection.tsx:61`（`size={18}`）、`src/components/PlayerVoteButtons.tsx:85,102`（`size={20}`）。
  - 现状特例记录：行首**装饰性**地址图标取 **16**（`src/components/ImportUriRow.tsx:65`，
    样式 `src/app/globals.css:503-508`）——非按钮、低于 18–20 区间，新增时按钮图标按 18–20 取值。
- **主按钮内图标 20–24px**：**待实现** —— 主按钮「导入到播放器」当前无图标
  （`src/components/ImportPlayerButton.tsx:71-78` 为纯文字 `btn btn-primary`），接入图标时按此区间取值。

### 1.5 无障碍

- **纯图标按钮必须有 `aria-label` + `title`**，值为**中文动作语**（如「展开查看完整地址」「复制导入链接」）。
  - 依据（已实现）：`src/components/ImportUriRow.tsx:78-80`（展开/收起按钮：`aria-expanded` + `aria-label` + `title`）、
    `src/components/ImportUriRow.tsx:90-91`（复制按钮：`aria-label` + `title`）、
    `src/components/StakeButton.tsx:104-105`（卡片「增加当量」：`aria-label`/`title` = 「增加当量」，`data-testid` 在 `106`）、
    `src/components/OriginalUrlRow.tsx:63-64`（原始地址行复制：「复制原始地址」）、
    `src/components/PlayerVoteButtons.tsx:80-81,97-98`（播放器投票「加热」/「冷却」，另有 `aria-pressed` 在 `79,96`）。
  - 存量待补：移动端 ☰ 按钮目前只有 `aria-label`、无 `title`（`src/components/MobileNav.tsx:18-27`）—— 待实现补齐。
- 图标本身：传 `title` → `role="img"` + `<title>`；**不传 `title` 即装饰性**，
  渲染 `aria-hidden="true"`（语义由外层按钮的 `aria-label` 承担）。
  - 依据：`src/components/Icon.tsx:11-12,34-35,39`；实际调用均不传 `title`
    （`src/components/ImportUriRow.tsx:65,83,94`、`src/components/StakeButton.tsx:108`、
    `src/components/OriginalUrlRow.tsx:67` → 装饰性、不进读屏树）。
  - 装饰性字形同理：`src/components/MobileNav.tsx:26`（`<span aria-hidden="true">` 包 ☰/✕）。
- 点击目标 **≥ 44×44px**。
  - 依据：`src/app/globals.css:520-521`（`.import-uri-btn` 固定 `width/height: 44px`，注释 `globals.css:515-516`）、
    `globals.css:564-577`（`.icon-btn` 固定 `width/height: 44px` 在 `569-570`，卡片「增加当量」与原始地址行复制共用）、
    `globals.css:1688-1703`（`.vote-btn` 固定 `width/height: 44px` 在 `1693-1694`，图标 + 计数，注释 `globals.css:1652-1653`）、
    `globals.css:170-171`（`.nav-toggle` 44×44）、`globals.css:241`（`.btn` `min-height:44px /* 触控目标 ≥44 */`）、
    `globals.css:433`（`.copy-chip` `min-height:44px`）、`globals.css:126`（`.brand` `min-height:44px`）。

### 1.6 例外：文案里的 emoji 不换图标（已收窄到内页，过渡态）

- **媒体源卡片上已无 emoji**：卡片上的图标化操作**零可见文字**——「增加当量」按钮就是
  Material Symbols `explosion` 一枚图标（相邻的原始地址行复制也是纯图标）。
  - 依据：`src/components/StakeButton.tsx:100-109`（`icon-btn` 按钮：`aria-label`/`title` = 「增加当量」
    在 `104-105`、`data-testid="source-heat-btn"` 在 `106`、`<Icon name="explosion" size={20}>` 在 `108`，
    **无任何可见文案**）、`src/components/SourcesTab.tsx:76-80`（卡片操作行只有原始地址行 + 增加当量按钮）。
  - 旧口径作废（本批位移）：原依据里的按钮文案 `🔥 加热`（旧 `StakeButton.tsx:98`）与弹窗标题
    `🔥 加热「{sourceName}」`（旧 `StakeButton.tsx:104`）已不存在，现文案为
    `StakeButton.tsx:104-105` 的「增加当量」与 `StakeButton.tsx:114` 的 `增加当量 ·「{sourceName}」`。
- emoji 例外**只保留在内页文案**里：`/wallet` 的 `❄️ 冷却` 按钮（**过渡态**——反向操作口径未定，先不动）、
  `/submit` 的成功提示 `✅ 已上线…` / `⚠️ 已上线，但未能…`（文案本体，非 UI 图标）。
  - 依据：`src/components/WalletPanel.tsx:297`（`❄️ 冷却` 按钮文案）、`src/components/SubmitForm.tsx:126,129`、
    `src/components/PlayerSubmitForm.tsx:126`——全仓 `src/` 检索 `🔥` **0 命中**、`❄️` **仅
    `WalletPanel.tsx:297` 一处**；`WalletPanel` 只在 `/wallet` 使用（`src/app/wallet/page.tsx:3,36`）。
  - 内页引导语已随卡片口径同步去 emoji：`src/components/WalletPanel.tsx:268` 现为
    `去源卡片点蘑菇云图标（增加当量）`（旧文案「去源卡片点『🔥 加热』」已不存在）。
- 「减少当量」**不在卡片上**，属内页（`/wallet`），Kevin 尚未构思 ⇒ 内页现有 `❄️ 冷却` 按钮
  **保持原样**（本批未改）；将来换图标时按 §1.7 清单取 `ac_unit`（加热对 `explosion`）。

### 1.7 图标清单（现存 8 条 path）

- 8 条 path 全部集中在 `MATERIAL_SYMBOLS` 表（`src/lib/material-symbols.ts:17-38`），逐条带官方源文件注释：

| 名字 | 用途 | 来源 path 注释位置 |
| --- | --- | --- |
| `expand_more` | 导入链接行展开按钮图标（收起态） | `src/lib/material-symbols.ts:18` |
| `expand_less` | 导入链接行收起按钮图标（展开态） | `src/lib/material-symbols.ts:20` |
| `content_copy` | 复制按钮默认图标（导入链接行、原始地址行） | `src/lib/material-symbols.ts:22` |
| `check` | 复制成功后的临时图标（两行复制按钮） | `src/lib/material-symbols.ts:25` |
| `link` | 导入链接行首装饰地址图标（16px） | `src/lib/material-symbols.ts:27` |
| `explosion` | 源卡片「增加当量」按钮（纯图标，`aria-label`/`title`「增加当量」）；播放器投票「加热」 | `src/lib/material-symbols.ts:29` |
| `ac_unit` | 播放器卡片三态投票的「冷却」图标（`aria-label`/`title`「冷却」） | `src/lib/material-symbols.ts:32` |
| `download` | 播放器卡片「下载」按钮图标（文字 + 图标，18px） | `src/lib/material-symbols.ts:35` |

- 调用点：`expand_more` / `expand_less` / `check` / `content_copy` / `link` →
  `src/components/ImportUriRow.tsx:83,94,65`；`check` / `content_copy` → `src/components/OriginalUrlRow.tsx:67`；
  `explosion` → `src/components/StakeButton.tsx:108`（源卡片）与 `src/components/PlayerVoteButtons.tsx:85`
  （播放器投票「加热」）；`ac_unit` → `src/components/PlayerVoteButtons.tsx:102`（「冷却」）；
  `download` → `src/components/PlayersSection.tsx:61`。
- 播放器卡片三态投票（加热 `explosion` / 冷却 `ac_unit` / 未选择）+ 计数展示（`vote-count` 在 `86,103`）+
  自身选择高亮（`data-mine` 在 `78,95` + `aria-pressed` 在 `79,96`）：
  `src/components/PlayerVoteButtons.tsx:72-105`
  （挂载 `src/components/PlayersSection.tsx:78-84`，样式 `src/app/globals.css:1677-1737`）。
- **红线不变（§1.3）**：path 只能从官方仓同名 SVG 取 `<path d>` 原值粘贴，
  **禁止自绘、禁止改写数值**。

---

## 2. 卡片里的导入地址行（`ImportUriRow`）

组件：`src/components/ImportUriRow.tsx`；样式：`src/app/globals.css:464-561`（`.import-uri*`）。

### 2.1 收起态：直接显示地址本身，单行省略

- 收起态**直接显示地址本身**（形如 `ppp://w?src=https%3A%2F%2Fcdn.jsdelivr.net%2Fgh%2F…`），
  **单行省略**（`white-space:nowrap` + `overflow:hidden` + `text-overflow:ellipsis`），不换行、不滚动。
  - 依据：`src/components/ImportUriRow.tsx:70-71`（收起态渲染 `{plain || "\u00a0"}`，
    注释「收起态：地址本身单行省略…不显示『导入链接』文案」）、
    `src/app/globals.css:487-490`（三件套 + 注释「收起态：单行省略」）。
- 解码完成前用 ` ` 占位保持行高（`min-height:1.5em`），占位 → 地址切换**不抖动**。
  - 依据：`src/components/ImportUriRow.tsx:71`、`src/app/globals.css:484-485`。
- 地址行视觉**弱于主按钮**：小字（13px）+ 次要色 + 极浅虚线分隔，主按钮「导入到播放器」仍是卡片唯一主按钮。
  - 依据：`src/app/globals.css:464-471`（虚线 `border-top` + 注释「视觉弱于主按钮」）、
    `globals.css:482-486`（13px、`var(--muted)`）、`src/components/ImportUriRow.tsx:23`（组件注释同口径）。

### 2.2 展开态：完整地址（等宽、可折行、可选中）+ 复制

- 展开后显示**完整地址**：等宽字体、**11–12px**（现状 12px）、次要色、
  `word-break: break-all`（长 URL 任意位置折行）、**可选中**（`user-select:text`）。
  - 依据：`src/app/globals.css:492-502`（`.import-uri-text-full`：等宽栈、`font-size:12px`、
    `word-break:break-all`、`overflow-wrap:anywhere`、`user-select:text`、`-webkit-user-select:text`；
    注释 `globals.css:492`「等宽 11–12px、自动折行、可选中」）。
  - 展开态只是切 class，地址明文早已由 `useEffect` 解码写入 state（见 §2.4）。
    - 依据：`src/components/ImportUriRow.tsx:66-72`（`expanded ? "...text-full" : "...text"`）、
      `src/components/ImportUriRow.tsx:48-51`（`toggle` 只切状态）。
- 展开态提供**复制**操作（收起态不显示复制按钮）。
  - 依据：`src/components/ImportUriRow.tsx:85-96`（`{expanded && <button …>复制</button>}`）。
- 行首图标在收起/展开两态都可见，标示「这是一条地址」。
  - 依据：`src/components/ImportUriRow.tsx:64-65`（`<Icon name="link" size={16}>` + 注释）。

### 2.3 复制：走 `copyText()`，成败都必须可见反馈

- 复制一律走 **`src/lib/clipboard.ts` 的 `copyText()`**：优先 `navigator.clipboard.writeText`，
  失败 / 非安全上下文回退 `document.execCommand('copy')` + 临时 textarea；返回布尔值，**绝不静默**。
  - 依据：`src/lib/clipboard.ts:6-16`（`copyText` 主路径 + 回退）、`clipboard.ts:18-45`（`legacyCopy`，
    `execCommand` 在 `clipboard.ts:38`）、`clipboard.ts:1-5` 注释（「绝不静默」）。
  - 调用点：`src/components/ImportUriRow.tsx:55`、`src/components/CopyButton.tsx:36`、
    `src/components/ImportPlayerButton.tsx:52`。
- 成功 / 失败都给**可见反馈**：`role="status"` + `aria-live="polite"`，文案「已复制」/「复制失败」；
  反馈行 **min-height 预留**，文案出现 / 消失**不抖动布局**；复制成功后图标临时换成 `check`。
  - 依据：`src/components/ImportUriRow.tsx:100-108`（`role="status"` `aria-live="polite"` + 三态文案，
    属性在 `102-103`）、`src/components/ImportUriRow.tsx:53-59`（`onCopy`：`copyText` → `setState` → 定时复位）、
    `src/components/ImportUriRow.tsx:94`（`state === "ok" ? "check" : "content_copy"`）、
    `src/app/globals.css:536-542`（`.import-uri-status` `min-height:1.5em` + 注释「出现/消失不抖动」）。
  - 反馈色对浅、深卡片底均 ≥4.5:1（实测注释）：`src/app/globals.css:543-561`。
  - 同口径先例：`src/components/SubmitForm.tsx:182-186`（`role="status"` + `aria-live="polite"` +
    注释「预留最小高度，出现/消失不抖动布局」）、`src/components/ImportPlayerButton.tsx:79`（`role="status"` 提示行）。

### 2.4 SSR HTML / RSC payload 不得含 `ppp://` 明文

- **首页（普通用户向）的 SSR HTML 与 RSC flight payload 不得出现 `ppp://` 明文**，
  连客户端组件的 **props 属性值**也不行（RSC 会把 props 原样序列化进 HTML）。
  服务端只传 **hex**：`src/lib/plain.ts` 的 `hexEncode()`；客户端在 **`useEffect` 里 `hexDecode()` 后再渲染**
  （只在浏览器跑，SSR 首屏渲染空占位，render 期与 `useState` 初始值都拿不到明文）。
  - 口径与原因：`src/lib/plain.ts:4-7`（注释点名此口径与 Kevin 2026-12-06 定的时间）、
    `src/lib/plain.ts:15-19`（`hexEncode`）、`plain.ts:21-28`（`hexDecode`）。
  - 解码时机（**已实现**）：`src/components/ImportUriRow.tsx:13-15,32-33,37-40`
    （注释「明文在 **useEffect 里解码写进 state**…useState 初始值都拿不到明文」+ `useEffect(() => setPlain(hexDecode(code)), [code])`）。
  - 服务端只发 hex：`src/components/SourcesTab.tsx:72,75,78`（主按钮 / 导入行 / 原始地址行
    三个 `hexEncode(...)` 调用）、`src/components/WalletPanel.tsx:222`（`CopyButton code={hexEncode(treasury)}`）。
  - 客户端才还原明文：`src/components/ImportUriRow.tsx:39`、`src/components/CopyButton.tsx:36`、
    `src/components/ImportPlayerButton.tsx:48`。
  - **实测**：首页组件图（`app/page.tsx`、`app/layout.tsx` 及首页全部子组件）去注释后检索 `ppp://` —— **0 命中**；
    现网首页 HTML 实测 `ppp://` **0 命中**，`data-copy` 属性值均为 hex。
- **例外（协议说明文案）**：`/about`、`/spec`、`/quick` 及 `/submit` 的提示语里，`ppp://` 是协议说明文案本体，照常明文出现。
  - 依据：`src/app/about/page.tsx:45-58`（`buildImportUri(...)` 直接渲染深链示例）、
    `src/app/quick/page.tsx:198-199`（地址写法示例）、`src/components/SubmitForm.tsx:203`
    （`（已自动把 ppp:// 深链还原为 https）`，客户端条件渲染）；
    `/spec` 渲染 `content/PPP.spec.md` 正文（`README.md:16`）。
  - 本条只约束「首页把地址当数据传」的场景，不约束协议说明页的文案。

### 2.5 行内按钮的无障碍

- 展开/收起按钮带 `aria-expanded` + 中文 `aria-label` + `title`。
  - 依据：`src/components/ImportUriRow.tsx:78-80`。
- 两个按钮点击目标固定 44×44px（border-box，含 1px 边框），图标居中、无文字。
  - 依据：`src/app/globals.css:514-528`（`.import-uri-btn`，`width/height:44px` 在 `520-521`，
    注释 `globals.css:515-516`）。
- 按钮内图标 `color: inherit`，跟随按钮文字色（hover 变 `--fg`）。
  - 依据：`src/app/globals.css:529-531,532-535`。

---

## 3. 卡片里的原始地址行（`OriginalUrlRow`）

组件：`src/components/OriginalUrlRow.tsx`；样式：`src/app/globals.css:590-663`（`.original-url*`）
+ 共用纯图标按钮 `src/app/globals.css:563-589`（`.icon-btn`）；挂载点：`src/components/SourcesTab.tsx:76-79`
（卡片操作行，原始地址行在「增加当量」按钮之前）。

### 3.1 结构：标签【原始地址】+ 截断展示 + 纯图标复制（无展开/收起）

- 行结构 = 标签**【原始地址】** + 地址（**截断展示**）+ 右侧**纯图标**复制按钮；
  **没有展开 / 收起**，不向用户展示完整地址（要看完整地址走上面的导入链接行）。
  - 依据：`src/components/OriginalUrlRow.tsx:13-14`（组件注释「单行省略的地址 + 右侧纯图标复制按钮 /
    **没有展开/收起**，不向用户展示完整地址」）、`src/components/OriginalUrlRow.tsx:52-68`
    （标签 `54`、省略地址 `55-58`、图标按钮 `59-68`，**无 toggle**）。
- 地址**单行省略**（`white-space:nowrap` + `overflow:hidden` + `text-overflow:ellipsis`），
  且 `max-width:40ch` 压制长地址 ⇒ 一律真截断、不占满整行；等宽 **11px**、次要色。
  - 依据：`src/app/globals.css:612-625`（`.original-url-text`，注释「永远没有展开态」「一律真截断」、
    `max-width:40ch` 在 `617`、三件套在 `622-624`、`font-size:11px` 在 `619`）。
- 视觉**弱于上面的导入链接行**：标签 11.5px 次要色；本行复制按钮**无边框无背景**
  （hover 只提亮图标色）。
  - 依据：`src/components/OriginalUrlRow.tsx:15`（组件注释同口径）、
    `src/app/globals.css:605-611`（`.original-url-label`）、`globals.css:626-630`
    （`.original-url .icon-btn` 边框透明）。
- 解码完成前用 ` ` 占位保持行高，占位 → 地址切换不抖动。
  - 依据：`src/components/OriginalUrlRow.tsx:18`（注释）、`src/components/OriginalUrlRow.tsx:56-57`
    （`{plain || "\\u00a0"}`）。
- **与导入链接行的区别（内容不同）**：这一行是该源的 **https 订阅地址**（`s.url` 本身），
  **不是 `ppp://` 导入链接**——导入链接行是 `buildSourceImportUri(s.url, s.sha256, rate)` 派生的
  `ppp://` 深链（可展开看完整）。
  - 依据：`src/components/SourcesTab.tsx:78`（`<OriginalUrlRow code={hexEncode(s.url)} />`）、
    `src/components/SourcesTab.tsx:58,75`（`importUri` 由 `buildSourceImportUri(...)` 派生 →
    `ImportUriRow`，展开/收起见 §2.2）。

### 3.2 复制：走 `copyText()`，成败都必须可见反馈

- 复制一律走 `src/lib/clipboard.ts` 的 `copyText()`（§2.3 同口径，绝不静默）。
  - 依据：`src/components/OriginalUrlRow.tsx:43-49`（`onCopy`：`copyText` → `setState` →
    定时复位 `1500/2400ms`）。
- 成功 / 失败都给**可见反馈**：`role="status"` + `aria-live="polite"`，文案「已复制」/「复制失败」；
  反馈行 **min-height 预留（1.4em）**，出现 / 消失不抖动；复制成功后图标临时换成 `check`。
  - 依据：`src/components/OriginalUrlRow.tsx:70-79`（状态行 + 三态文案，`role`/`aria-live` 在 `73-74`）、
    `src/components/OriginalUrlRow.tsx:67`（`state === "ok" ? "check" : "content_copy"`）、
    `src/app/globals.css:631-637`（`.original-url-status` `min-height:1.4em` + 注释「不抖动」）。
- 状态色与导入链接行同口径（同一卡片底，实测比值见 `.import-uri-status` 注释）：
  `src/app/globals.css:638-654`。
- 纯图标按钮：`aria-label` + `title` = 「复制原始地址」，点击目标 44×44。
  - 依据：`src/components/OriginalUrlRow.tsx:63-64`、`src/app/globals.css:564-577`
    （`.icon-btn` 固定 `width/height:44px` 在 `569-570`）。

### 3.3 SSR HTML / RSC payload 不得含明文（与 §2.4 同口径）

- 服务端只下发 **hex**：`hexEncode(s.url)`；明文只在 **`useEffect` 里 `hexDecode()` 后写入 state**
  （SSR 首屏为空占位，render 期与 `useState` 初始值都拿不到明文）。
  - 依据：`src/components/SourcesTab.tsx:78`（`hexEncode(s.url)`）、
    `src/components/OriginalUrlRow.tsx:28-29,33-35`（`useState("")` +
    `useEffect(() => setPlain(hexDecode(code)), [code])`）、
    `src/lib/plain.ts:4-7`（口径原因：RSC 把 props 原样序列化进 HTML；源地址常含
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

## 5. 本文如何维护

- **改 UI 口径先改本文，再改码**：口径变更（图标、导入地址行 / 原始地址行、颜色）先在这里落规则与依据，
  代码随后跟上；改完码回填 `path:line`（或把「待实现」标记去掉）。
- **每条规则必须能在仓内找到实现依据**（`path:line` 或文件名）；找不到的要么删掉，要么显式标「待实现」——
  本文不允许出现凭空规定。行号会随代码漂移，引用前先核对。
- **本文不替代协议规范**：地址语法、字母表、哈希、错误码等协议内容归 `content/PPP.spec.md`
  （真源在 `co-drink/ppp` 仓，改法见 `README.md`「规范正文的真源与副本」一节）；
  本文只管「这个站点的前端长什么样、怎么写」。协议内容不要抄进来，UI 口径也不要写进协议规范。
- 与 `src/` 代码冲突时：先确认是代码过时还是本文过时，按上一条的优先级处理，不要绕过本文直接改码。
