# PPP 规范 v0.8.2：可解析 ppp:// 地址与成人标记（成人导入 ppp://x?src=…、成人条目 ppp://x/<peer>/<item>）、发行方内容哈希与只读源清单（抓取失败与哈希不符分离、不匹配默认阻断 + 显式确认可覆盖）、镜像回退与播放器侧归一化视图与两级内容源

| 项目 | 内容 |
| --- | --- |
| 规范版本 | `0.8.2`（见附 B；字段口径 `0.8`，见 §0.2） |
| 状态 | 冻结候选（M0），待 Kevin 签署 |
| 日期 | 2026-12-05 |
| 作者 | Jing（规范） |
| 方向依据 | `docs/ppp-hpp-compat-review.md`（Zang，2026-12-03），其 §五 骨架与 Kevin 的 7 条裁决不得推翻 |
| 事实基线 | HPP 1.0 参考实现 `huanguo-source.js`（31,043 B，757 行）、`sim.test.mjs`（410 行，含宿主 mock）、`manifest.json`、`README.md`，均来自 `brady2037/hghub-plugin@main` |
| 配套机读文件 | `docs/schemas/ppp-manifest.schema.json`、`docs/schemas/ppp-static.schema.json`、`docs/schemas/validate.mjs` |
| 修订记录 | **v0.8.2**（2026-12-05，Kevin 批准：导入目标主机禁单标签，防「条目地址误写成导入」被误报成下载失败）：**① `ppp://i/<host>/<path>` 剥出的主机为单标签（不含 `.`）→ `INVALID_URI`**——https 目标的主机必然带点（域名或 IPv4）或为 IPv6 字面量（已单独拒），单标签只可能是把 `ppp://<peerId>/<itemId>` 误写成 `ppp://i/<peerId>/<itemId>`；反例 `ppp://i/example/a.json` → `INVALID_URI`。**② 校验是纯语法，不以已知 peerId 名单判定**——不内置「现役条目 peerId」黑名单、不判「后缀是不是公共顶级域」，同形状必须同结果：`ppp://i/bilibili.vod/BV1` → 解析为 `https://bilibili.vod/BV1`（与 `ppp://i/a.vod/BV1` 同判），**不再**在解析期拒绝；条目地址误写成 `ppp://i/…` 抓不到内容时由 `UPSTREAM_ERROR` 归因（404 时附「若这是条目地址，请改用 ppp://<peerId>/<itemId>，不要加 ppp://i/」提示）——解析层不得依赖客户端已安装什么。**③ 同口径到成人导入 `ppp://x?src=…` 的每个 `src`**：主机单标签 → **`BAD_PARAM`**（这是**参数值非法**，不是路径语法；`ppp://a?src=` 同样拒绝，按既有路由语法口径仍 `INVALID_URI`）。**④ 既有拒绝一律不变**：`localhost`、字面 IP（含 IPv6 / 整数 / 十六进制）、回环 / 内网 / 链路本地 / `.local` 等仍按 §7.5 既有策略报 `INVALID_URI`，**不重复**判、不改文案；条目标题与 §3.8 其它规则不动。**⑤ 不新增错误码（仍十四个）、字段口径仍 `0.8`（修订号仅属文档层面）。** **v0.8.1**（2026-12-05，Zang 最终口径：成人导入改 `ppp://x?src=…`，删除 `ppp://x/i/…` 与 `ppp://x/a?…`）：**① `x` 是成人专用命名空间，靠「有无 path」区分职责**——**成人导入** `ppp://x?src=<url>[&src=…][&sha256=…][&label=…]`（authority 恰为 `x`、**无 path（或仅 `/`）**、只有 query；校验规则与 `ppp://a?…` **完全一致**：1–5 个 src、https-only、`sha256` 64hex、`label` ≤100 字符）；**成人条目** `ppp://x/<peerId>/<itemId>[#<episodeId>][?<params>]`（有 path，剥一层 `x/` 后按条目地址解析，结果带 `mature: true`）。**② 删除 `ppp://x/i/<host>/<path>[?query]` 与 `ppp://x/a?src=…`**（v0.8 引入、无历史数据、不做兼容）：遇到一律 `BAD_PARAM`（复用既有码，**不新增错误码**）。**③ 否决「成人导入写成 `ppp://x/<host>/<path>`」**：它与成人条目 `ppp://x/<peerId>/<itemId>` 结构完全相同、无法区分（反例 `ppp://x/bilibili.vod/BV1` vs `ppp://x/cdn.jsdelivr.net/gh/…`），而「host 含点即导入」已否决（§3.8 已否决列表）——故成人靠**有无 path** 区分。**④ `ppp://a?…` 与 `ppp://i/…` 完全不变**（非成人主形态，站点线上正在用）；错误码仍十四个、字段口径仍 `0.8`（修订号仅属文档层面）。**v0.8**（2026-12-05，Kevin 裁定：成人标记改用地址前缀 `ppp://x/`）：**① 新增最外层前缀 `x/`**（§3.1 产生式、§3.8 新增子节与三种形态）——条目 `ppp://x/<peerId>/<itemId>[#<episodeId>][?<params>]`、单源导入 `ppp://x/i/<host>/<path>[?query]`、批量导入 `ppp://x/a?src=…[&sha256=…][&label=…]`；**`x/` 只能作为地址最外层前缀**（authority 恰为 `x`），剥掉 `x/` 后必须是一条**完整合法地址**，剥后非法（空 / 非完整地址 / 嵌套 `ppp://x/x/…`）→ **`BAD_PARAM`**；**禁止嵌套、禁止把 `x` 当普通 peerId**（`x` 属单字母保留命名空间，§2.4 规则 4、PPP-A-12）。**② 语义：发行方自述，只能收紧不能放宽**——带 `x` 即按成人内容（`riskLevel='gray'`，§7.1）处理，**即使**对应文档 `peer.mature=false`（从严、以最严者为准）；**不带 `x` 不代表非成人**，实际判定仍以文档 `peer.mature` / `meta.mature` 为准（§7.1 口径不变）；带 `x` **不等于**用户已同意，成人开关未开 → **`PEER_DISABLED`**（复用既有码，不新增）；`x` 参与门禁判定、不参与缓存键与去重 / 合并键（§3.3 步骤 5）。**③ `mature` 查询参数不定义**——§3.2 增否定条款：`?mature=1` 属未知参数，必须忽略、不得据此判定成人内容；**若实现已写该参数则删除**（无历史数据，不做兼容层）。**④ §3.10 只读清单增可选字段 `sources[].mature`（缺省 `false`）**，`mature: true` 时 `importUri` **必须**为 `ppp://x/a?…`（**禁止** `mature=1` 查询参数）。**⑤ §4.2 `peer.mature`、§5.2 `meta.mature`、§2.3 `riskLevel` 保留不变并交叉引用新前缀**；§2.4 补一句「`x` 同时具有成人标记语义」；§7.1 增 `x` 前缀行与「自述只收紧」注。**稳定错误码仍为十四个（不新增：前缀格式非法 `BAD_PARAM`、门禁 `PEER_DISABLED`）；字段口径 `0.7` → `0.8`；§3.1–§3.7 只增补、不改既有语义**。**v0.7.1**（2026-12-05，LunaBox §五 接口请求 + Kevin/Zang 追加裁定）：**① 批量导入改短形式 `ppp://a?src=…`，`add` 与 `import` 一并废止**（Kevin 2026-12-05 裁定：生产未上线、无历史数据，**不做兼容层**）——§3.8 保留路由表最终为两条：`ppp://i/<host>/<path>[?query]`（无哈希单条）与 `ppp://a?src=…[&src=…][&sha256=…][&label=…]`（带哈希 / 多条 1–5），另加**一条废除记录**：`ppp://add?…`、`ppp://import?url=` **已废除，禁止生成也禁止接受**（旧文档 / 旧实现若仍生成属**不合规**；原因：2026-12-05 起批量导入统一为 `ppp://a?src=…`，且当前无已发布生产数据、不存在断链风险）；识别顺序与错误码口径**不变**（复用 §3.7 既有码，host 由 `add` 改为 `a`）。**② 单字母 peerId 全保留（防滥用）**——归一化后**长度为 1 的纯 ASCII 字母**（`a`–`z`，26 个）全部视为保留路由命名空间，用户 / 源仓**不得注册**，注册请求遇保留值 → 拒绝（§2.4 规则 4、§3.8、**新增 PPP-A-12** 并同步 §9.2）；理由：单字母是协议自己的短形式空间，谁先注谁占位会造成路由歧义与抢注（与 `i` / `a` 同类），必须一次性封死；**现役 peerId 无一是单字母**（`bilibili.vod`、`fanmingming-iptv`、`hghub.huangguo`），**无兼容性破坏**。**③ 否决「scheme-swap 导入」（补强）**——§3.8「已否决提议」列表补强、反例写死：peerId 允许含点，现役 `bilibili.vod`、`hghub.huangguo` 会被误判为导入，`ppp://bilibili.vod/BV1xx` 将变为抓 `https://bilibili.vod/BV1xx`，**条目导址与定点播放全废**；结论句：**导入只有 `ppp://i/` 与 `ppp://a?` 两条保留路由，其余 `ppp://` 一律是 peerId/itemId 寻址**。**④ 新增「`i` 与 `a` 的选择规则」**（§3.8 子节）——无哈希、单条 → `ppp://i/<host>/<path>`（更短、可读、无百分号编码）；带 `sha256` 或 `label`、或多条（1–5）→ `ppp://a?src=…`；`a` **不是旧形态**，它是带内容哈希的**主形态**（`sha256` 只能挂在 `a` 上，因 `i` 的 query 全属源地址），真正废弃且禁止新生成的只有 `ppp://add?…` 与 `ppp://import?url=`。**⑤ `v` 参数不新增**（§3.2）——版本一律以文档内 `ppp` / `pppVersion` 字段为准，`ppp://a?…&v=0.2` 属未知参数，按 §3.2 忽略并回显 `ignoredParams`，**不得**作为版本判据。**⑥ 新增可选字段 `homepage`**——L0 `peer.homepage`（§4.2）、L1 manifest 顶层 `homepage`（§2.2）、§3.10 清单可选透出；取值必须绝对 `https:` URL，仅用于导入预览展示来源，**不得**作为可信依据。**⑦ 消费端义务：导入预览必须显示来源域名**（§3.8 安全条款第 5 条）——L1 导入等于远程代码安装，来源域名是用户唯一判断依据，预览 **MUST** 展示域名（非仅显示源名称）。**稳定错误码仍为十四个；字段口径仍 `0.7`（修订号仅属文档层面）；§3.1–§3.7 解析语义不变，§3.8 仅按上述裁定改写保留路由与增补子节**。**v0.7**（2026-12-05，真机联调两问题修订，全部围绕 §3.9）：**① 抓取失败与哈希不符必须分开**——§3.9 新增**前置三检**子条款：客户端在计算哈希前必须依次确认 HTTP **2xx**、`content-type` 为 **JSON 类**（`application/json` / `application/manifest+json` / `text/json` 或带 `+json`）、**长度未超限**；任一不满足 → **`UPSTREAM_ERROR`**（带具体原因），**禁止**进入哈希比对、**禁止**报 `SHA256_MISMATCH`（否则断网 / 代理返回的错误页会被归因为「内容被篡改」）。**② 哈希不符处置改为「默认阻断 + 显式确认可覆盖」**（Zang 裁定）：默认不匹配 → 不自动安装、不落盘（v0.6 现状保留）；客户端 **MAY** 提供**显式确认覆盖**——必须展示「内容与发布时不一致」与两组哈希**前 12 位**对比、用户**逐条**确认后方可导入、覆盖事件 **MUST** 记日志（两组哈希、时间、URL）、覆盖后 **不得**再自动重试校验；**MUST NOT** 静默忽略不匹配、**MUST NOT** 把不匹配降为仅警告（上游正常更新与真正篡改在客户端无法区分，硬拒 + 可覆盖是唯一不把源变成砸瓦的出口，但覆盖必须用户主动、逐条、有痕迹）。**③ 发行侧硬约束**：发行方 **MUST** 对**不可变引用**（tag 或 commit SHA）计算并发布 `sha256`；对可变引用（分支名如 `@main`）发布哈希属**实现缺陷**——客户端 MUST 在错误提示中标注「发布引用可变，哈希可能已过期」，且不得将过期视为篡改证据；`sha256` 只保证「与发布时一致」，**不构成来源真实性 / 作者身份证明**（保留 v0.6 安全边界）。**§3.7 错误码表**：`UPSTREAM_ERROR` 行补「含内容类型 / 长度 / 2xx 校验失败（不得蹭入 `SHA256_MISMATCH`）」，`SHA256_MISMATCH` 行补「默认阻断，可显式确认覆盖」；**稳定错误码仍为十四个**（不增不减，§3.1–§3.8 语义不变，仅 §3.7 两行补注）。**v0.6**（2026-12-04，LunaBox 真机联调补充）：**新增 §3.9 发行方内容哈希**——哈希对象定义为源文档的**响应体原始字节**（明确**不是**对 JSON 重序列化结果做哈希）、校验方义务「先算哈希 → 再解析 → 再预览/安装」顺序不可颠倒、不匹配即终止该条（不发安装动作、不落盘）、多 `src` 逐条独立（一条不符不阻断其余）、**只 `add` 形式携带 `sha256`**（`ppp://i/` 的 query 全属源地址，禁止从中提取哈希）、安全条款（可声明哈希但不可代替签名，防传输篡改与意外变更、**不防恶意发行方**）；**新增 §3.10 只读源清单**（站点实现约定、非协议强制，字段名固定，`peerId` 可 `null`、`sha256` 为 `null` 不得当作校验通过、`importUri` 必须可直接消费、只读 + `Access-Control-Allow-Origin: *` + `Cache-Control: public, max-age=60`、禁止隐私信息）；**§3.7 稳定错误码由十三个增至十四个**——新增 **`SHA256_MISMATCH`**（哈希不符专用，不再复用 `UPSTREAM_CHANGED`），`sha256` 格式非法仍归 `BAD_PARAM`。**v0.5**（2026-12-04，Kevin 裁决回退）：**恢复 v0.3.1 全部 `ppp://` 语义**——§3.1 可解析地址语法（ABNF、百分号编码/只解码一次、peerId 小写化 / itemId 大小写保真、非法形式表）、§3.2 参数表（`qn`/`token`/`lang`/`ep`/`h.*` + 未知参数忽略并回显 `ignoredParams`）、§3.3 分档解析语义（L0 文档查找 / L1 `media.resolvePlayback`、只返回地址不代拉流、缓存键排除 `token`）并新增**镜像回退**、§3.6 对外 Resolver API（`resolve()` + `POST /api/resolve` + 防滥用七条）、§3.7 十三个稳定错误码、§3.8 保留路由（**v0.5 定稿为两条**：单源主形式 `ppp://i/<host>/<path>[?query]` + 批量兼容形式 `ppp://add?src=…&label=…&sha256=…`，`i` / `add` 为保留 peerId、识别顺序、导入不得自动激活、形态边界、整串 ≤ 4096 / https-only / 不带凭据 / 先预览再确认，并**明确否决**「host 含 `.` 即视为导入」「`i` 形式外挂元数据参数」「页面侧 HEAD 可达性检查当安全保证」三条外部提议）；§9.2 恢复 PPP-A-01 / PPP-A-10、删除 PPP-A-11。**保留** v0.4 唯一有价值的新增：§2.2 / §4.2 顶层可选 `mirrors`（≤4 条绝对 https 等价镜像）+ §3.3 镜像回退；新增 §3 章首「为什么 `ppp://` 不只等于 https」。v0.4 的精简条款**已回退**，见附 B.2。**v0.4**（2026-12-04，**已回退**，见附 B.2）：破坏性精简——`ppp://` 收敛为「同址 https 换 scheme」的单一导入形式，删除协议级参数、`peerId` 段、分档解析、Resolver API（改 `importUri`）、13 码精简为 7 码、删除 §3.8 与 `import` 保留 peerId、删除 PPP-A-01 / PPP-A-10 并新增 PPP-A-11，新增 `mirrors`。**该精简已被 Kevin 推翻并于 v0.5 回退**（原话：「我思考还是保留 https 源地址的 scheme 吧，包括 peerId 命名空间、条目片段、参数、保留路由吧。否则 ppp 这种新的协议，特点和优势在哪里呢？」）；`mirrors` 保留。**v0.3.1**（2026-12-04）：新增 §3.8 保留路由 `ppp://import?url=`（导入动作、安全条款、与 §3.1 `ppp-uri` 产生式的识别顺序），`import` 为保留 peerId，§3.7 补注复用既有错误码（不新增），§9.2 新增 PPP-A-10，见附 B。（该路由写法已于 v0.5 改为 path 形式 `ppp://i/<path>[?query]`，见附 B.2。）**v0.3**（2026-12-04）：`ppp://` 由标识符升级为可解析播放地址——§3.1 可解析地址语法、§3.2 参数表、§3.3 分档解析语义、§3.6 对外 Resolver API、§3.7 十三个稳定错误码；PPP-A-01 改为「必须为可解析地址」、新增 PPP-A-09（禁止未枚举错误码），见附 B。**v0.2.1**（2026-12-03）：按 Zang 裁决 R1–R8 定点修订，逐条与作废条款见附 B / 附 B.1；配套 backlog 见 `docs/PPP.backlog.md` |

本规范中所有关于 HPP 行为的断言均以基线源码为准；源码与本文冲突时以源码为事实、以本文为规范意图，并按 §0.4 提修订。

---

## 0 术语与版本策略

### 0.1 术语

| 术语 | 定义 |
| --- | --- |
| **Peer** | 一个可独立寻址的内容来源实例。由 `peerId` 唯一标识，承载一个清单条目或一份 L0 静态文档。 |
| **Source（源）** | Peer 的实现体：L0 为一份 JSON，L1 为一个 HPP 1.0 单文件 JS 模块。 |
| **Runtime** | 播放器内的加载、调度、归一化、缓存与安全策略执行者。是唯一允许直接接触 Source 的组件。 |
| **PPP View** | Runtime 产出的归一化视图：`Section / Item / Detail / Playlist / Episode / Stream / Page / Comment`。播放器 UI **只**消费 PPP View，不感知档位。 |
| **L0 / `ppp-static`** | 单份 JSON 静态档，零代码，任意静态托管可发布。 |
| **L1 / `hpp`** | HPP 1.0 JS 模块档，宿主注入 `hg`，全 7 能力。 |
| **能力（capability）** | HPP 的 7 个命名空间：`endpoints / home / feed / catalog / search / media / comments`。名称不得改写。 |
| **游标（cursor）** | 插件/静态档产生的不透明分页令牌。Runtime **禁止**解析、拼接、递增或校验其内容。 |
| **resolve** | 从「条目 + 分集」到「可播放地址列表」的过程，即 `media.resolvePlayback` 或其 L0 等价物。 |
| **Resolver** | 把 `ppp://` 可解析地址转换为归一化 `streams[]` 的接口（§3.6）与错误码（§3.7）。本文定义契约，参考实现尚未提供。 |
| **first-frame** | 播放器拿到地址后，解码器渲染出第一帧的时间点。 |
| **deadline** | 绝对时间戳（`Date.now()` 口径），由 Runtime 下发，插件据此计算剩余预算。 |
| **控制信号** | `CANCELLED` 与 `TIMEOUT` 两个错误码：表示调用被外力终止或预算耗尽，不是业务失败。 |
| **builtin（内置源）** | 随播放器发布、经代码评审的源，由 Runtime 在注册时标记 `builtin=true`；**不是清单字段**。经清单/URL/本地导入的源一律 `builtin=false`（用户源）。 |

### 0.2 版本号与兼容策略

- 本文版本写作 `0.8.2`（见附 B）；清单与静态档中的 `ppp` / `pppVersion` 字段口径跟随本文**次版本**（当前写作 `0.8`）——**第三位修订号仅属文档层面**，不进入字段与 Schema 口径（v0.7.1 即此例：文档 `0.7.1`、字段仍 `0.7`；v0.8.1 同例：文档 `0.8.1`、字段仍 `0.8`；v0.8.2 同例：文档 `0.8.2`、字段仍 `0.8`）。**`0.2`、`0.3`、`0.4`、`0.5`、`0.6`、`0.7`、`0.7.1`、`0.8` 及更早的文档必须继续按本版解析**（主版本仍为 `0`，次版本放宽）。
- 签署前（M0 冻结候选阶段）允许定点修订与**回退性修订**（v0.4 精简 → v0.5 回退即此例），记录见附 B；签署后仅按下列次/主版本策略演进。
- **次版本（0.x）**：只允许新增可选字段、新增能力之外的元数据、放宽校验；禁止删除字段、禁止收紧既有字段语义、禁止改变错误码分类。Runtime 遇到更高的次版本 **应当** 按本版本解析并保留未知字段。
- **主版本（x.0）**：允许破坏性变更；`ppp` 主版本不同的静态档 **必须** 被拒绝加载并给出明确提示。
- **0.5 不升主版本的理由（回退 + 向后兼容）**：① v0.5 是对 v0.4 精简的**回退**（Kevin 裁决），恢复的是 v0.3.1 既有语义，对 v0.3 及更早文档完全向后兼容——不带参数的 v0.2 形式 `ppp://<peerId>/<itemId>[#<episodeId>]` 是 §3.1 语法的子集，解析路径与成败结果不变；② 新增内容只有**可选**字段 `mirrors`（§2.2、§4.2）与 §3.3 镜像回退规则，不删除字段、不收紧既有字段语义；③ 错误码恢复 v0.3 的十三个码、只增不改分类（`UNKNOWN_PEER` / `ITEM_NOT_FOUND` / `EPISODE_NOT_FOUND` ⊂ `NOT_FOUND`，`INVALID_URI` / `BAD_PARAM` ⊂ `INVALID_ARGUMENT`），重试语义不变。故按次版本策略升 `0.5`，`ppp` / `pppVersion` 主版本仍为 `0`。
- **0.6 不升主版本的理由（新增项 + 向后兼容）**：① 新增 §3.9 发行方内容哈希与 §3.10 只读源清单均为**新增可选能力**——`sha256` 参数与其比对义务在 v0.5 的 §3.8 中已存在，v0.6 只是把「哈希对象 / 校验顺序 / 失败处置 / 安全边界」写成独立条款并补上站点清单约定，不删除字段、不收紧既有字段语义；② 错误码由十三个增至十四个是**新增枚举值**（`SHA256_MISMATCH`）：既有 13 码的触发条件与分类一律不变，只是把「哈希不符」从 `UPSTREAM_CHANGED` 中**细分**出来单列（与 v0.3 把 `NOT_FOUND` 细分为 `UNKNOWN_PEER` / `ITEM_NOT_FOUND` / `EPISODE_NOT_FOUND` 同型——细分不改变父类分类与熔断口径之外的既有语义），不属「改变错误码分类」；③ §3.10 明示为站点实现约定、非协议强制项，实现不提供该清单不构成违约。故按次版本策略升 `0.6`，`ppp` / `pppVersion` 主版本仍为 `0`。
- **0.7 不升主版本的理由（新增子条款 + 处置放宽 + 向后兼容）**：① §3.9 的三处修订（抓取失败与哈希不符分离的**前置三检**、哈希不符**默认阻断 + 显式确认可覆盖**、发行侧**必须钉不可变引用**）均为**新增子条款**与**处置放宽**——不匹配由「一律硬拒」放宽为「默认阻断 + 用户显式确认可覆盖」，属放宽而非收紧（§0.2 次版本口径明文允许「放宽校验」），不删除字段、不收紧既有字段语义；② 错误码**枚举不变，仍为十四个**：`UPSTREAM_ERROR` 与 `SHA256_MISMATCH` 只补触发条件与处置说明，分类、熔断口径不变（抓取失败归 `UPSTREAM_ERROR` 是 v0.6 既有语义的**澄清**，不是改分类）；③ §3.1–§3.8 语义不变，仅 §3.7 错误码表两行补注。故按次版本策略升 `0.7`，`ppp` / `pppVersion` 主版本仍为 `0`。
- **0.7.1 不升主版本的理由（新增路由与可选字段 + 定点收窄 + 向后兼容）**：① 批量导入由 `ppp://add?…` **改短**为 `ppp://a?…` 并**废止 `add` / `import`**（Kevin 2026-12-05 裁定：生产未上线、无历史数据，**不做兼容层**）——属**定点收窄**，但发生在 M0 冻结候选**签署前**（§0.2 允许签署前定点修订）、**无已发布生产数据**（不存在断链风险），且不改错误码枚举（仍十四个）、不改 `i` 路由与 §3.1–§3.7 的解析语义；② 单字母 peerId 全保留为**新增注册约束**，现役 peerId 无一是单字母，**无兼容性破坏**；③ `homepage` 为**新增可选字段**（§2.2、§4.2、§3.10），缺省与未知字段处理不变（§2.7），不删除、不收紧既有字段语义；④ §3.2「`v` 参数不新增」、§3.8 否决 scheme-swap 补强与「导入预览必须显示来源域名」均为**既有口径的澄清与补强**。故按次版本策略升 `0.7.1`（**修订号仅属文档层面，字段口径仍为 `0.7`**），`ppp` / `pppVersion` 主版本仍为 `0`。
- **0.8 不升主版本的理由（新增可选前缀标记 + 只收紧不放宽 + 向后兼容）**：① 成人标记 `ppp://x/` 是**新增可选**的地址形态——不带前缀的 `ppp://<peerId>/<itemId>[#<episodeId>][?params]` 与 `ppp://i/…` / `ppp://a?…` 的解析路径、成败结果**完全不变**（`0.2`–`0.7.1` 地址一律按本版解析），属次版本明文允许的「新增可选」；② 语义**只收紧不放宽**：带 `x` 只会把判定推向更严（按 `gray` 处理），**不放宽**任何既有门禁；不带 `x` **不改变** §7.1 既有判定口径（仍以文档 `peer.mature` / `meta.mature` 为准）；③ 错误码**枚举不变，仍为十四个**——前缀层结构非法归 `BAD_PARAM`、成人开关未开归 `PEER_DISABLED`，均复用既有码（§3.7 只补触发条件）；④ **`mature` 查询参数不定义**（§3.2 只增否定条款，不加参数；`?mature=1` 属未知参数，实现已写则删除，无历史数据不做兼容）；⑤ §3.1（产生式加可选前缀）、§3.3（步骤 0 / 步骤 5 注）、§3.7（触发条件补注）均为**增补**，既有语义不改。故按次版本策略升 `0.8`（**字段口径随之为 `0.8`**），`ppp` / `pppVersion` 主版本仍为 `0`。
- **0.8.1 不升主版本的理由（成人导入改形 + 删除 v0.8 两写法 + 只收紧不放宽 + 签署前定点修订）**：① 成人导入由 `ppp://x/i/…` / `ppp://x/a?…` 改为 `ppp://x?src=…`，并**删除** v0.8 的那两种写法——属**签署前定点收窄**（M0 冻结候选未签署，§0.2 允许定点修订）且**无已发布生产数据**（两种写法 v0.8 当日引入、未上线，不存在断链风险），故**不做兼容层**、遇之一律 `BAD_PARAM`；② `ppp://a?…` 与 `ppp://i/…` 的解析路径与成败结果**完全不变**（站点线上正在用），非成人形态不受影响；③ 语义**只收紧不放宽**（成人判定口径与 §7.1 不变），错误码**枚举不变，仍为十四个**（结构非法归 `BAD_PARAM`、门禁归 `PEER_DISABLED`，均为复用既有码）；④ 字段口径仍为 `0.8`（修订号仅属文档层面）。故按次版本策略升 `0.8.1`，`ppp` / `pppVersion` 主版本仍为 `0`。
- **0.8.2 不升主版本的理由（导入目标主机收紧 + 只收紧不放宽 + 签署前定点修订）**：① 新增的「单标签主机拒绝」（**纯语法，不以已知 peerId 名单判定**）落在 §3.8 **导入链路**既有的主机黑名单之内（§7.5 出口策略本就拒绝单标签主机），只是把它在**解析期**确定性报码并给出指向性文案——**不新增错误码（仍十四个）**、不改 §3.1–§3.7 的条目地址解析语义、不改 `ppp://a?src=` 的既有校验口径；② 语义**只收紧不放宽**：原本会被放行去抓取、最终报 `UPSTREAM_ERROR` 的写错地址改为解析期 `INVALID_URI`（成人导入 `ppp://x?src=` 同情形改判 `BAD_PARAM`——同一被拒输入的**参数值语义归位**，属 M0 签署前定点修订，枚举值不变），带点的正常域名（`ppp://i/cdn.jsdelivr.net/…`、`ppp://i/example.com/…`）成败结果**完全不变**；③ `localhost`、字面 IP、回环 / 内网 / `.local` 等既有拒绝与条目标题、§3.8 其它规则一律不动，无兼容性破坏（这些地址本就被拒绝，只是错误归因更准确）。故按次版本策略升 `0.8.2`，`ppp` / `pppVersion` 字段口径仍 `0.8`。
- HPP 侧版本以 `meta.protocol` 表示，当前仅 `1` 受支持：字段缺失 **视为 1** 并记 `warn`；字段存在且 ≠1 **必须** 拒绝加载（`UNSUPPORTED`）。
- 清单条目 `protocol` 只接受 `hpp` / `ppp` / `ppp-static`；未知值 **必须** 拒绝该条目，**禁止** 强归 `hpp`（PPP-M-16）。

### 0.3 与 v0.1.0-draft 的差异（废弃条款）

v0.1.0-draft 已被本版取代。以下条款 **废弃**，实现方不得再按草案编码：

| 草案条款 | 处置 | 原因 |
| --- | --- | --- |
| `interface PPPPeer { catalog?(ctx) }` 对象实现 | 废弃 | 真实 HPP 是 `export default hg => ({...})` 工厂 + 宿主注入，对象实现无法加载任何真实插件。 |
| `media(itemId)` 一步返回地址 | 废弃 | 真实链路为 `getDetail` → `playlists/episodes` → `resolvePlayback(mediaId, episodeId, codecs)` 两段式；一步式无法表达多分集与多编码。 |
| `dispatch()` 对所有 Peer 逐个重试（含 media） | 废弃 | `mediaId` 是 Peer 局部 ID；跨 Peer 重发会产生错播与脏数据。 |
| `poster: string` | 废弃 | 真实字段为 `cover:{url, transform}`，封面可能是 AES-CBC 密文。 |
| `Context{config,cache,fetch,log}` 自造上下文 | 废弃 | 宿主注入对象为 `hg{http,storage,codec,endpoint,PluginError}`，调用上下文为 `ctx{requestId,deadline,signal}`；草案对象让插件拿不到线路、错误码与取消信号。 |
| 外层 `withTimeout()` 包裹整次调用 | 废弃 | 插件内部按 `ctx.deadline` 自行降级（返回缓存/固定线路），外层硬包裹会丢掉降级能力。外层仅保留兜底硬超时。 |
| `page / hasNext / total` 三件套 | 废弃 | HPP 是不透明 `cursor` + `next`；`total` 仅作为可选透传。 |
| `capabilities{catalog,search,media}` | 废弃 | 能力为 7 个命名空间；草案丢失 home/feed/comments/endpoints。 |
| 无「线路（endpoint）」概念 | 废弃 | `endpoints.list` + `hg.endpoint.current` 是该源的核心可用性手段。 |
| `type:'channel'\|'movie'\|'series'\|'episode'` 硬枚举 | 废弃 | 真实 `type` 是开放短标签（如 `'short'`）。 |
| `stream.type:'hls'\|'mp4'…` | 废弃 | 真实字段为 `kind/format/codec/label` 四元组，且 `codecs` 偏好由调用方回传。 |
| `riskLevel` 无推导规则 | 修正 | 保留三值，但改为由 `meta.mature` 确定性推导，禁止手工降级。 |
| 清单格式未定义 | 修正 | 本版 §2 定义 PPP manifest，且必须是 HPP manifest 的超集。 |
| `throw new Error` | 废弃 | 使用 `hg.PluginError(code, message)`，码表见 §5.12。 |

另有三处语义缺陷在本版被修掉（评审 §四）：地址必须带 Peer 命名空间（§3）、双层缓存冲突（§6.4）、非功能指标口径拆分（§8）。

### 0.4 规范性用语

- **必须 / 禁止**：绝对要求。违反即不构成 PPP 实现。
- **应当 / 不应当**：强建议；偏离时必须在实现说明中记录理由与影响。
- **可以 / 无需**：可选。
- 条款编号 `PPP-<域>-<序号>` 用于验收引用；域为 `M`（manifest）、`A`（address）、`S`（static）、`H`（hpp）、`R`（runtime）、`X`（security）、`N`（non-functional）。

---

## 1 分层模型

### 1.1 三层结构

```
Manifest（发现层） → Peer（来源层） → PPP View（视图层） → 播放器 UI
```

1. **发现层**：一份 manifest 列出若干 Peer 描述；L0 也可以不经 manifest、直接以静态档 URL 导入。
2. **来源层**：Peer 提供 7 个能力中的若干子集；L0 只有 `catalog`（含内联 detail 与地址）与本地搜索。
3. **视图层**：Runtime 把任意 Peer 的输出归一化为 PPP View，并保证字段、错误、分页语义一致。

**播放器 UI 禁止**直接引用 Peer、档位或 HPP 概念；它只接收 PPP View。

### 1.2 PPP View 定义

PPP View 是 Runtime 的唯一对外数据契约。字段使用与 HPP 相同的名字（仅做归一化，不改名），以保证桥接零翻译歧义。

| View 类型 | 字段 | 说明 |
| --- | --- | --- |
| `Page<T>` | `items: T[]`, `next: string \| null`, `total?: number` | 所有列表能力的统一返回。`next === null` 表示结束。 |
| `Section` | `id`, `title`, `layout:'row'`, `items: Item[]`, `more?: boolean` | `more:true` 表示该分区可通过 `listSection` 继续翻页。 |
| `Item` | `id, title, type, cover?, description?, tags?, score?, episodeCount?, totalEpisodes?, status?, stats?, author?, entryEpisodeId?` | 卡片。字段定义见 §5.10。 |
| `Detail` | `Item & { playlists: Playlist[], interaction?, publishedAt?, year? }` | 详情。 |
| `Playlist` | `id, kind:'main', label, episodes: Episode[]` | 播放列表。 |
| `Episode` | `id, index, label, title?, durationSec?, episodeNumber?` | 分集。 |
| `Stream` | `url, kind:'media', format, codec, label` | 可播放地址。 |
| `Comment` | `id, author{name, avatar?}, text, likes?, liked?, replyCount?, pinned?, region?, replies?` | 只读评论。 |

`Item.id` 在 Peer 内 **必须** 唯一且稳定；跨 Peer 不保证唯一，因此对外地址必须带 `peerId`（§3）。

### 1.3 档位定义

| 档位 | 标识 | 载体 | 发布门槛 | 能力 | 安全定位 |
| --- | --- | --- | --- | --- | --- |
| **L0** | `ppp-static` | 单份 JSON（可 `next` 链式分页） | 任何人，任意静态托管 | `catalog` + 内联 detail/urls + 本地搜索 | 唯一安全档：无代码执行 |
| **L1** | `hpp` | HPP 1.0 单文件 JS 模块 | 有开发能力者 | 全 7 能力 | L2 级隔离（三级口径见 §7.4），能力收窄 + 独立 realm，非 VM 沙箱 |

两档并存，共用同一套 PPP View。**禁止**为 L1 引入 L0 不存在的 View 字段来表达档位差异；档位差异只在能力可用性上体现。

### 1.4 能力可用性矩阵

| 能力 | L0 | L1 |
| --- | --- | --- |
| `endpoints.list` | 不支持（单一 URL） | 支持 |
| `home.getSections` / `listSection` | 不支持（Runtime 以 `items` 合成单分区） | 支持 |
| `feed.list` | 不支持（Runtime 可映射到 catalog 第一页） | 支持 |
| `catalog.getCategories` / `list` | 支持（`categories` 可选） | 支持 |
| `search.search` | 本地子串匹配，须标注「本地搜索」 | 支持 |
| `media.getDetail` | 内联于 `item` | 支持 |
| `media.resolvePlayback` | 内联于 `episode.urls` | 支持 |
| `comments.list` | 不支持 | 支持 |

Runtime **必须** 把不支持的能力表达为 `UNSUPPORTED`，**禁止** 用空数组伪装成功。

### 1.5 发现与导入流程

1. 用户提供 manifest URL 或静态档 URL，也可提供 §3.8 的保留导入深链 `ppp://i/<host>/<path>[?query]` 或批量深链 `ppp://a?src=…`、**成人导入 `ppp://x?src=…`**（整串 ≤ 4096、https-only、不带凭据，见 §3.8 硬规定）。Runtime **必须** 拒绝 `file:`、`data:`、`javascript:` 等非 HTTP(S) 方案（本地文件导入走平台原生文件选择器，见 §2.6）。
2. Runtime 拉取文档，**必须** 以「最终 URL」（跟随重定向后的地址）作为相对路径基准；主地址拉取失败时按 §3.3 的**镜像回退**逐条重试（`mirrors`，§2.2）。
3. 按文档形状判定：含 `plugins` 数组 → manifest；含 `ppp` 与 `peer` → L0 静态档。两者同时出现 **必须** 判为非法。
4. 校验通过后进入预览：展示 `name`、每个 Peer 的 `id`/`name`/`version`、档位、`riskLevel`、来源 URL 与**来源域名**（域名必须单独可见，非仅源名称，§3.8 安全条款第 5 条，v0.7.1）与内容哈希（哈希口径见 §3.9：源文档**响应体原始字节**的 SHA-256；声明了 `sha256` 时必须**先**完成 §3.9 校验**再**进入本步预览）。
5. 用户显式确认后写入 Peer 注册表。L1 还需满足 §7.2 的二次确认。

---

## 2 Manifest 规范

机读定义：`docs/schemas/ppp-manifest.schema.json`（JSON Schema draft 2020-12）。Schema 与本章冲突时以本章为准，并 **必须** 同步修订 Schema。

### 2.1 超集原则

PPP manifest **必须** 是 HPP manifest 的超集：

- HPP 清单的 `{name, description, plugins:[{id,name,version,description,url}]}` **必须** 原样通过校验，一个字段都不改、一个字段都不加即可导入。
- 下列两个真实地址 **必须** 能被直接导入并给出等价预览（验收用例 1、2）：
  - `https://cdn.jsdelivr.net/gh/brady2037/hghub-plugin@main/manifest.json`
  - `https://raw.githubusercontent.com/brady2037/hghub-plugin/main/manifest.json`
- PPP 专有字段一律可选，缺省即为 HPP 语义。

### 2.2 顶层字段

| 字段 | 类型 | 必需 | 缺省 | 语义 |
| --- | --- | --- | --- | --- |
| `name` | string(1..100) | 是 | — | 清单展示名。 |
| `description` | string(≤2000) | 否 | `""` | 清单说明；可含人类可读提示（真实清单用它提示 Android 本地导入限制）。 |
| `pppVersion` | string | 否 | 视为 `0.1` | 清单遵循的 PPP 版本。**主版本必须为 `0`**，否则拒绝整份清单（PPP-M-10）。 |
| `plugins` | array(≥1) | 是 | — | Peer 描述列表。 |
| `mirrors` | string[](≤4) | 否 | `[]` | 同一份文档的**镜像地址**列表（同一内容的等价副本，如 jsDelivr 与 GitHub raw 互为镜像），供 §3.3 镜像回退使用。每条必须是**绝对 `https:` URL** 且指向与主地址等价的内容；`ppp:` / `http:` / `file:`、相对路径、非法 pct 序列、以及超过 4 条的部分 **必须忽略**并在日志中标注，**不阻断**主文档解析。 |
| `homepage` | string(绝对 `https:` URL) | 否 | — | 来源主页（v0.7.1 新增可选字段）：**仅**用于导入预览展示来源，**不得**作为可信依据、**不得**参与身份 / 风险判定；非 `https:`、相对地址或非法 URL **必须**忽略并记日志，**不阻断**解析（向前兼容，同 `mirrors` 口径）。 |
| 其他字段 | any | 否 | — | **必须** 忽略并原样保留（向前兼容）。 |

**镜像示例（同一源的多地址，一次导入）**——`mirrors` 是顶层字段：

```json
"mirrors": ["https://raw.githubusercontent.com/co-drink/ppp_bilibili/main/manifest.json"]
```

镜像放在**文档**而不是 URI：URI 保持「一地址一含义」，镜像列表属于文档内容，可随时增删而不改已分享的 URI（回退规则见 §3.3）。

### 2.3 Peer（`plugins[]` 元素）字段

| 字段 | 类型 | 必需 | 缺省 | 语义 |
| --- | --- | --- | --- | --- |
| `id` | string，`^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$` | 是 | — | 插件/来源 ID，须与 L1 模块 `meta.id` 一致；不一致时以模块 `meta.id` 为准并告警。 |
| `name` | string(1..80) | 是 | — | 展示名。 |
| `version` | string，`^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$` | 是 | — | 须与模块 `meta.version` 一致；不一致 **必须** 使该条**导入失败**（拒绝注册，**禁止** 以 `meta.version` 静默覆盖清单值，PPP-M-07）。 |
| `description` | string(≤1000) | 否 | `""` | 说明。 |
| `url` | string(1..2048) | 是 | — | Peer 实现地址：L1 为 `.js` 模块，L0 为 `.json` 静态档。按 §2.5 解析。 |
| `protocol` | `"hpp"` \| `"ppp"` \| `"ppp-static"` | 否 | `"hpp"` | 档位/协议族。缺省即 HPP —— 老清单无需改动。合法值仅 `hpp`/`ppp`/`ppp-static`；未知值必须拒绝该条目、禁止强归 `hpp`（PPP-M-16）；`ppp` 为 PPP 原生插件标识（本版识别并保留，无对应模块格式，加载时 `UNSUPPORTED`）。 |
| `peerId` | string，`^[a-z0-9][a-z0-9._-]{0,63}$` | 否 | 由 `id` 归一化得到 | 地址命名空间标识；归一化规则见 §3.3。 |
| `contentType` | string(1..32) | 否 | `"vod"` | 开放短标签（`vod`/`comic`/`live`…），仅用于 UI 分组提示。 |
| `riskLevel` | `"safe"` \| `"gray"` \| `"forbidden"` | 否 | 计算值 | 只能是「下调风险」的建议值；**禁止** 低于模块 `meta.mature` 推出的等级（§7.1）。**（v0.8）同理禁止低于地址最外层前缀 `x/`（§3.1、§3.8）与 `peer.mature` 推出的等级**——`x` 只收紧不放宽。 |
| `priority` | integer(0..100) | 否 | `50` | 调度优先级，越大越先；同值时按清单顺序。 |
| `enabled` | boolean | 否 | 按 `builtin` 判定（§2.4） | 用户是否启用；缺省 `builtin:true` ⇒ `true`、`builtin:false`（用户源）⇒ `false`（PPP-M-17）。 |
| `timeout` | object | 否 | `{}` | `{detail?:ms, media?:ms}`，取值 1000..60000；覆盖 Runtime 默认预算（§6.5）。 |
| `viewTtlSec` | integer(0..86400) | 否 | — | 可选兼容扩展（v0.2.1 正式采纳；HPP 宿主忽略未知字段）：允许 Runtime 缓存该 Peer 归一化视图的最长秒数；Runtime 实际 TTL **必须** ≤ 本值且 ≤ 自身默认（§6.4）；`0` 表示不缓存。 |
| 其他字段 | any | 否 | — | **必须** 忽略并保留。 |

### 2.4 缺省规则汇总

1. `protocol` 缺省 = `hpp`；`ppp-static` 必须显式声明；合法值仅 `hpp`/`ppp`/`ppp-static`，未知值必须拒绝该条目、禁止强归 `hpp`（PPP-M-16）。
2. `enabled` 缺省按 `builtin` 判定：`builtin:true`（内置源）⇒ `true`；`builtin:false`（用户源，清单/URL/本地导入）⇒ `false`，且首次启用必须经过显式确认（§7.2）。首次启用确认与成人二次确认是两个独立状态，**禁止** 合并为一个布尔（PPP-M-17、PPP-X-04）。用户手动设置优先于一切缺省。（原「缺省 = `true`」的无条件表述作废，见附 B.1 / R2）
3. `riskLevel` 缺省由 §7.1 计算；清单值只能更严格。
4. `peerId` 缺省 = `id` 小写化并把不在 `[a-z0-9._-]` 的字符替换为 `-`；结果非法则 **必须** 拒绝该条目。**保留 peerId（v0.7.1 扩为单字母全保留）**：① 归一化后为**单个 ASCII 字母**（长度 1、`a`–`z`，大小写归一后 26 个，含 `i`、`a`）**一律保留**——注册请求遇保留值 **必须** 拒绝；② 已废除的批量路由名 `add` 同样**禁止注册**（形式废除、名字保留，防抢注与旧链接歧义，§3.8）。**禁止** 任何清单条目、静态档 `peer.id` 或用户手动注册占用上述名字。**理由**：单字母是协议自己的短形式空间（`i`、`a` 即其成员），谁先注谁占位会造成路由歧义与抢注（与 `i` / `a` 同类），必须一次性封死；**现役 peerId 无一是单字母**（`bilibili.vod`、`fanmingming-iptv`、`hghub.huangguo`），**无兼容性破坏**（PPP-A-12）。**（v0.8 补、v0.8.1 收口）`x` 同时具有成人标记语义**——单字母保留命名空间归协议自用，`x` 即**成人命名空间**（§3.1 `x-flag` / `ppp-x-import`、§3.8「成人标记」）：`x` 仍**禁止**注册为普通 peerId，`ppp://x?src=…`（成人导入）与 `ppp://x/…`（成人条目）一律**先识别成人形态再解析**，**禁止**当普通条目地址查注册表。（历史：v0.5 定稿时为「`i` 与 `add` 保留、原 `import` 保留字改为 `i`、新增批量口 `add`」；v0.7.1 起批量口改为 `a`、`add` 废止、单字母全保留，见 §3.8。）
5. `timeout` 缺失时用 Runtime 默认值，不继承清单级配置（本版无清单级 timeout）。

### 2.5 相对 URL 解析

- `url` **必须** 按「manifest 的最终 URL」解析：若 manifest 经 302 跳转，基准是跳转后的 URL，而非用户粘贴的 URL。
- 解析使用标准 URL join 语义；结果 **必须** 为绝对 HTTPS URL。
- 明文 HTTP 默认禁止；`allowHttp` 是**开发模式开关**（默认关闭），语义为「放行任意明文 `http`」，**不做主机白名单**；开启时 **必须** 在 UI 上标注「非加密来源」；`https → http` 降级在任何情况下禁止，**即使 `allowHttp` 已打开**（§7.5）。回环/内网/链路本地/单标签主机由**独立开关** `allowPrivateHosts` 控制，与 `allowHttp` **正交**：开发场景访问 `http://localhost` 等需**同时**打开两者；第三方源 **禁止** 同时打开两者（§7.5）。
- 解析结果与原清单不同源时 **可以** 允许（CDN 分发常见），但 **必须** 在预览中显示真实主机名。
- `url` 指向的文档 **必须** 再次校验：L1 模块 `meta.id`/`meta.version` 与清单一致，`meta.version` 不一致 **必须** 该条**导入失败**（禁止静默覆盖，PPP-M-07）；L0 文档 `peer.id` 归一化后与 `peerId` 一致。

### 2.6 本地清单与 Android 限制

- Android 文件选择器 **不能** 读取本地 `manifest.json` 同目录的相对路径插件文件（上游 README 明确记载）。因此 Android 本地导入 **必须** 要求用户直接选择 `.js`（L1）或 `.json` 静态档（L0），**禁止** 引导用户选择本地 manifest。
- 桌面端本地 manifest **可以** 使用相对路径，基准为 `file://` 所在目录；此时 `url` 允许 `file:`，但 Runtime **必须** 在预览中标注「本地未签名来源」，并按 L1 规则二次确认。
- 远程 manifest **禁止** 指向 `file:` URL。

### 2.7 校验与错误

| 情形 | 处理 |
| --- | --- |
| 文档非 JSON / 超过 256 KB | 拒绝，`INVALID_ARGUMENT` |
| `plugins` 为空 | 拒绝，`INVALID_ARGUMENT` |
| 单个条目字段非法（含 `protocol` 未知值——必须拒绝该条，禁止强归 `hpp`） | **必须** 跳过该条目并在预览中列出原因，其余条目不受影响（PPP-M-16） |
| 同 `peerId` 重复（同一清单内） | **必须** 拒绝后者并告警 |
| `pppVersion` 主版本 ≠ `0` | 拒绝整份清单（PPP-M-10） |
| L1 模块 `meta.version` 与清单条目 `version` 不一致 | 该条**导入失败**，禁止以 `meta.version` 覆盖（PPP-M-07） |
| 未知字段 | 接受并保留，不报错 |

---

## 3 地址规范

> **为什么 `ppp://` 不只等于 https**（Kevin 裁决，v0.5）：
> ① **协议级寻址 / 可移植**——地址携带 `peerId` 命名空间与协议语义，是 PPP 的一等公民，不绑定任何托管方与 CDN，源搬家不改已分享的地址；
> ② **条目与分集可深链**——`ppp://<peerId>/<itemId>[#<episodeId>]` 一条地址直达具体条目与具体分集，裸 https 表达不了；③ **参数可携带鉴权与清晰度**——`token` / `qn` / `lang` / `ep` / `h.*` 让地址自带播放意图，并有明确的保密、忽略与回显规则；
> ④ **保留导入路由可一键装源**——`ppp://i/<host>/<path>[?query]`（单源）与 `ppp://a?src=…`（批量 / 带哈希）把「导入这个源」做成可分享、可点击的深链（§3.8）。
> 把 `ppp://` 精简成「https 换 scheme」（v0.4）这四点会全部消失、协议只剩一个前缀——故 v0.5 回退；**这是本协议的差异化价值，以后不得再被「精简」掉**。

`ppp://` 是 PPP 的**可解析播放地址**：它既是可以直接分享、肉眼可读的标识符（§3.1 的 URN 形式），也是 Resolver（§3.6）的输入——给定一个 `ppp://` 地址，实现必须按本章语法解析出标识与参数（§3.1、§3.2），再按分档语义（§3.3）把它转换为播放器可直接消费的标准媒体源 `streams[]`，对外失败必须给出 §3.7 的稳定错误码。唯一例外是 §3.8 的**保留路由** `ppp://i/<host>/<path>[?query]` 与批量形式 `ppp://a?src=…`：它们表达**导入动作**而非播放地址，须在语法识别阶段先行拦截，不进入 §3.1–§3.3 的解析链路。

> **实现状态声明（诚实口径）**：§3.6 的进程内 API 与 HTTP API、§3.7 的错误码表是本文定义的**契约**。截至 v0.3，参考实现**尚未**提供 `resolve()` 与 `POST /api/resolve`，`media.resolvePlayback` 桥接目前也只传 `{mediaId, episodeId, codecs}`（不含 `qn`/`token`/`lang`）。实现缺失不构成 v0.2.0-preview 违约（§9.4），跟踪见 `docs/PPP.backlog.md`。

### 3.1 可解析地址语法

```abnf
ppp-uri      = "ppp://" [ x-flag ] peer-id "/" item-id [ "#" episode-id ] [ "?" query ]
x-flag       = "x" "/"               ; 成人条目前缀：authority 恰为 "x" 且带 path，只能出现在最外层（v0.8）
ppp-x-import = "ppp://x" [ "/" ] "?" x-q    ; 成人导入（v0.8.1）：authority 恰为 "x"、无 path（或仅 "/"）、只有 query
x-q          = a-q                   ; 校验与 §3.8 的 ppp-a 完全一致（1–5 个 src、https、sha256 64hex、label）
peer-id      = 1*( ALPHA / DIGIT / "." / "_" / "-" )
item-id      = 1*( pchar )        ; pchar 见 RFC 3986，禁止未编码的 "/" "?" "#"
episode-id   = 1*( pchar )        ; fragment 内禁止未编码 "#" 与 "?"
query        = param *( "&" param )
param        = pname [ "=" pvalue ]
pname        = 1*( ALPHA / DIGIT / "-" / "." / "_" )
pvalue       = *( pchar / "/" / "?" )   ; RFC 3986 query-value
```

> **成人标记 `x`（v0.8 新增 `x/` 前缀；v0.8.1 成人导入改 `ppp://x?src=…`；Kevin 2026-12-05 裁定）**：`x` 是**成人专用命名空间**（authority 恰为 `x`）——**成人条目**在 `ppp://` 之后加**最外层前缀 `x/`**（`ppp://x/<peerId>/<itemId>[#<episodeId>][?<params>]`，`x/` 之后才是本产生式的 `peer-id` / `item-id`）；**成人导入** **无 path（或仅 `/`）**、**只有 query**（`ppp://x?src=…`，产生式见下 `ppp-x-import`，校验同 §3.8 `ppp-a`）。
> - **规则一句话（v0.8.1 收口）**：`x` 是**成人专用命名空间**，靠**有无 path** 区分职责——**无 path（或仅 `/`）+ 只有 query → 成人导入** `ppp://x?src=…`（见下一条）；**有 path → 成人条目**，剥掉最外层 `x/` 后必须是一条**完整合法条目地址**（本节 `ppp-uri`）；**剥后非法 → `BAD_PARAM`**（空 `ppp://x/`、剥后非完整地址、嵌套 `ppp://x/x/…`；复用既有码，**不新增错误码**）。
> - **成人导入（v0.8.1 新增形态）**：`ppp://x?src=<url>[&src=…][&sha256=…][&label=…]`——authority 恰为 `x`、**无 path（或仅 `/`）**、**只有 query**；**校验规则与 `ppp://a?…` 完全一致**（§3.8：1–5 个 src、https-only、`sha256` 64hex、`label` ≤100 字符，错误码同 `a` 形式）。`ppp://x`（无 query 无 path）→ `BAD_PARAM`（缺 `src`）。
> - **已删除的两种 v0.8 写法（v0.8.1，一律 `BAD_PARAM`）**：`ppp://x/i/<host>/<path>[?query]` 与 `ppp://x/a?src=…`——无历史数据、**不做兼容**，遇到即 `BAD_PARAM`（复用既有码，不新增）。
> - **禁止嵌套**（`ppp://x/x/…` **必须** 拒绝，**禁止**静默去重成 `ppp://x/…`）；**禁止把 `x` 当普通 peerId**——`x` 属单字母保留命名空间（§2.4 规则 4、§3.5、PPP-A-12），永不注册，按普通条目地址解析必为 `UNKNOWN_PEER`，属误判。
> - **大小写**：authority 按 §3.3 步骤 0 小写化后恰为 `x` 即命中（`PPP://X/…` ≡ `ppp://x/…`），其后 path / query **大小写保真**、禁止折叠。
> - **语义：发行方自述，只能收紧不能放宽**——带 `x` 即按成人内容（`riskLevel='gray'`，§7.1）处理，**即使**对应文档 `peer.mature=false` / `meta.mature=false`（从严、以最严者为准）；**不带 `x` 不代表非成人**，实际判定仍以文档 `peer.mature` / `meta.mature` 为准（§7.1 口径不变）；带 `x` **不等于**用户已同意，成人开关未开 → **`PEER_DISABLED`**。完整条款见 §3.8「成人标记」与 §7.1。
> - **成人标记不写成查询参数**：`?mature=1` **未定义**（§3.2 否定条款）；`ppp://i/…` 的 `?query` 全属源地址、`ppp://a?…` 与成人导入 `ppp://x?src=…` 的 query 属协议参数但**不含** `mature`——成人标记**只**由地址形态表达（**成人导入用 `ppp://x?src=…`、成人条目用 `ppp://x/<peer>/<item>`**，§3.8）。

> **保留路由前置识别（§3.8；v0.8.1 起最外层先判 authority 是否为 `x`：无 path（或仅 `/`）→ 成人导入（走 `a` 形式同套校验）；有 path → 剥一层 `x/` 后按条目地址解析，禁止二次剥，§3.8）**：`ppp://i/<path>` **可以**匹配上述 `ppp-uri` 产生式（`peer-id = "i"`、`item-id` = 第一段 path），二义真实存在。实现 **必须** 在**语法识别阶段先拦截保留路由**、再匹配 `ppp-uri`；顺序颠倒会把合法的导入深链当普通条目地址查注册表 → `i` 永不注册 → `UNKNOWN_PEER`。`i`、`a` 与全部单字母 peerId 是保留命名空间，永不注册（§2.4 规则 4、§3.5、§3.8、PPP-A-12）；`ppp://a?…` 没有 `"/" item-id`、不匹配 `ppp-uri`，与 `add` 同型（§3.8）。**只有 `peerId === "i"` / `"a"` 是保留导入口**——**否决**「host 含 `.` 即视为导入」的外部提议（peerId 字符集本身允许点号，现役源 `bilibili.vod`、`hghub.huangguo` 即为反例，详见 §3.8）。

**百分号编码规则**

- **path 段**（`item-id` / `episode-id`）：`pchar` 内的字符（`A-Za-z0-9-._~!$&'()*+,;=:@`）**必须原样保留、禁止编码**；不属于 `pchar` 的字符（空格、`/`、`?`、`#`、非 ASCII 等）必须按 **UTF-8 字节**百分号编码。
- **query**：按 RFC 3986 `query = *( pchar / "/" / "?" )`；空格必须写作 `%20`，**禁止** 用 `+`；`&` 与 `=` 是分隔符，出现在值内时必须编码。
- **解码次数**：`item-id`、`episode-id`、`pvalue` 均**只解码一次**，禁止二次解码（PPP-A-03）；非法 pct 序列（`%zz`、截断的 `%4`）→ `INVALID_URI`。

**大小写**

| 部位 | 规则 |
| --- | --- |
| `peer-id` | 匹配注册表前 **必须** 小写化（§3.3 步骤 0 归一化）。 |
| `item-id` / `episode-id` | **大小写敏感**，禁止 `toLowerCase`、禁止大小写折叠——BV 号（`BV1xx411c7mD`）、sha、含大小写的分集 id 必须原样保真。 |
| 参数名 `pname` | **大小写敏感**（`qn` ≠ `QN`）；大小写变体属未知参数，按 §3.2 忽略并列入 `ignoredParams`。 |

**非法形式（全部 → `INVALID_URI`，禁止静默容错、禁止自动修复）**

| 形式 | 例 |
| --- | --- |
| 非 `ppp:` scheme、缺 `peer-id` | `https://a/b`、`ppp:/p/1`、`ppp://` |
| 空 `peer-id`（authority 缺省） | `ppp:///1` |
| 末尾斜杠（`item-id` 为空） | `ppp://my-shorts/` |
| 空段 / path 多于一段 | `ppp://my-shorts//1`、`ppp://my-shorts/1/extra` |
| 重复 `#` | `ppp://my-shorts/1#2#3` |
| 空 fragment（末尾只有 `#`） | `ppp://my-shorts/1#` |
| `#fragment` 与 `?ep=` 同时出现 | `ppp://my-shorts/1#2?ep=3` |
| 非法 pct 序列 / 未编码空格与控制字符 | `ppp://my-shorts/%zz`、`ppp://my-shorts/a b` |
| 空参数名（裸 `?`、`?=`、`&&`） | `ppp://my-shorts/1?`、`ppp://my-shorts/1?a=1&&b=2` |

**向后兼容**：不带 query 的 v0.2 形式 `ppp://<peerId>/<itemId>[#<episodeId>]` 是本语法的**子集**，解析路径与成败结果与 v0.2 完全一致；唯一差异是非法输入的错误码由 `INVALID_ARGUMENT` / `NOT_FOUND` 细分为 §3.7 的专用码（父类分类与重试语义不变，见 §3.7 末注）。

示例：

```
ppp://hghub.huangguo/42                       ; 条目（v0.2 兼容形式）
ppp://hghub.huangguo/42#1                     ; 第 1 集（fragment）
ppp://my-shorts/w1#3                          ; L0 静态档分集
ppp://hghub.huangguo/BV1xx411c7mD?qn=720      ; 带参数：清晰度提示（itemId 大小写敏感）
ppp://my-shorts/w1?ep=3&lang=zh-CN            ; ep 的 query 形式（与 # 二选一）
ppp://hghub.huangguo/42?token=%2Azz%2A        ; token 必须百分号编码，且不写日志
ppp://my-shorts/w1?h.referer=https%3A%2F%2Fexample.com  ; 白名单上游请求头
ppp://x/my-shorts/w1#3                        ; 成人条目：剥掉 x/ 后为完整条目地址（v0.8）
ppp://x/hghub.huangguo/42?qn=720              ; 带成人标记的条目地址（x 只在最外层，参数仍属内层地址）
ppp://x?src=https%3A%2F%2Fexample.com%2Fmanifest.json  ; 成人导入：无 path、只有 query，校验同 ppp://a?…（v0.8.1）
```

### 3.2 参数表与解析规则

**参数表（全部可选；缺省行为与 v0.2 一致）**

| 参数 | 含义 | 取值与约束 | 缺省 |
| --- | --- | --- | --- |
| `qn` | 清晰度提示 | 仅 `360` / `480` / `720` / `1080` / `auto`；其他值 → `BAD_PARAM`（不得静默忽略） | `auto` |
| `token` | 透传给 peer 的鉴权串 | 百分号编码；**禁止写入任何日志、诊断、指标与错误 `detail`**；**禁止参与缓存键、去重键与 single-flight 合并键**；任何回显必须以 `<redacted>` 替换 | 无 |
| `lang` | 音轨语言 | BCP-47（如 `zh-CN`、`en`）；格式非法 → `BAD_PARAM` | 上游缺省 |
| `ep` | 分集 id 的 query 形式 | 与 `#fragment` **二选一**：同时出现 → `INVALID_URI`；值按 path 段同规则解码一次、大小写敏感 | 无（缺失时按规则 4 回退） |
| `h.<name>` | 额外上游请求头 | 值必须百分号编码；**仅白名单**：`h.referer`、`h.origin`、`h.user-agent`；`h.cookie`、`h.authorization`、`h.host` 等**不开放**（与 §5.13 受限头一致）；非白名单头名 → `BAD_PARAM` | 无 |

**未知参数**（不属上表、且不以 `h.` 开头）：**必须忽略且不得报错**（便于厂商扩展），但必须原名列入返回体 `ignoredParams`（§3.6，可观测）；实现 **禁止** 依赖未知参数，**禁止** 因未知参数改变解析结果。

**版本参数 `v` 不新增（v0.7.1）**：本规范**不**新增版本参数 `v`——地址本身没有版本概念，版本一律以文档内的 `ppp` / `pppVersion` 字段为准（§2.2、§4.2、§3.10）。因此 `ppp://a?src=…&v=0.2` 中的 `v` **属未知参数**：按上段**必须忽略、不得报错**，原名列入 `ignoredParams`，**不得**作为版本判据，**禁止**据此改变解析、导入或拒绝行为。

**成人标记不使用查询参数 `mature`（v0.8 裁定，否定条款）**：本规范 **不**定义 `mature` 参数——成人内容标记统一由 **`x` 成人命名空间的地址形态**表达（成人条目 `ppp://x/<peer>/<item>`、成人导入 `ppp://x?src=…`；§3.1 产生式、§3.8「成人标记」）。因此 `ppp://<peerId>/<itemId>?mature=1`、`ppp://a?src=…&mature=1`、`ppp://x?src=…&mature=1` 中的 `mature` **属未知参数**：按上段**必须忽略、不得报错**、原名列入 `ignoredParams`，且 **MUST NOT** 据此判定成人内容、**MUST NOT** 改变任何门禁 / `riskLevel` 判定；**若实现已提供该参数，删除**（v0.8 定稿即此口径，无历史数据、不做兼容层，同 §3.8 `add` 废止记录）。成人标记**只能**来自 `x/` 前缀与文档 `peer.mature`（§4.2）/ `meta.mature`（§5.2），判定口径见 §7.1。

**解析规则**（v0.2 编号沿用，1–6 不重排）：

1. `peerId` 取 authority，**必须** 小写化（§3.3 步骤 0）后匹配注册表；未注册 → `UNKNOWN_PEER`（v0.2 曾记 `NOT_FOUND`；0.3 起为专用码，同为不可重试）。
2. `itemId` 取第一个 `/` 之后的 path 段，百分号解码一次；**禁止** 二次解码；**大小写敏感**（§3.1）。
3. `episodeId` 取 fragment（有 `#` 时）；无 fragment 时取 `ep` 参数；两者皆无 → 按规则 4 回退。空 fragment（末尾只有 `#`）→ `INVALID_URI`（v0.2 曾记 `INVALID_ARGUMENT`；同为不可重试的调用方错误）。
4. 无 `episodeId` 时：优先用 `item.entryEpisodeId`，其次用 `detail.playlists[0].episodes[0].id`；条目本身不存在 → `ITEM_NOT_FOUND`，条目存在但取不到分集 → `EPISODE_NOT_FOUND`（v0.2 统一记 `NOT_FOUND`）。
5. `itemId` / `episodeId` **必须** 原样传给插件（`media.getDetail({id})` / `resolvePlayback({mediaId,episodeId})`），**禁止** 做数字归一化、补零、去前导零等加工。
6. 未知 query 参数 **必须** 忽略（见上表）；实现 **禁止** 依赖它们。

### 3.3 解析语义（分档）

**步骤 0：peerId 字符集与注册表匹配（沿用 v0.2）**

- 合法字符：`a-z 0-9 . _ -`，首字符必须为 `a-z0-9`，长度 1..64。
- 归一化：`id.toLowerCase()`，非合法字符替换为 `-`，连续 `-` 折叠，去掉首尾 `-`；结果为空或超长则拒绝该条目。
- 例：`hghub.huangguo` → `hghub.huangguo`；`My Source/1` → `my-source-1`。
- 归一化 **只发生一次**，在注册时完成并持久化；运行期 **禁止** 重新归一化，否则会改变已发布地址。
- 解析期三态（确定性，禁止静默降级）：不在注册表 → `UNKNOWN_PEER`；在注册表但文档/模块未就绪或熔断打开 → `PEER_NOT_LOADED`；`enabled=false` / `riskLevel=forbidden` / 成人开关未开 → `PEER_DISABLED`。**（v0.8 补：`ppp://x/…` 剥前缀后按同一三态判定；带 `x` 成人标记而用户成人开关未开 → 同为 `PEER_DISABLED`，§3.8。）**

**步骤 1：输出形状 `streams[]`（本文定义契约）**

Resolver 的输出统一归一化为下表形状；解析**只返回地址**（见步骤 4）：

| 字段 | 类型 | 必需 | 语义 |
| --- | --- | --- | --- |
| `url` | string | 是 | 可直接交给播放器的绝对地址；`http` 仅在 `allowHttp` 打开时可用（§7.5），否则该条丢弃。 |
| `format` | `hls` \| `mp4` \| `dash` \| `rtmp` \| `flv` | 是 | 开放短标签；本版必须识别上列五种，未知值原样保留并排在候选末尾。 |
| `protocol` | `https` \| `http` | 条件 | `url` 为 HTTP(S) 承载时必须给出（由 scheme 推导）；`rtmp:` 等非 HTTP 承载 **可以** 省略，由 `format` 表达。 |
| `headers` | object<string,string> | 否 | 播放该地址必须附带的请求头（L0 `urls[].headers`、白名单 `h.*` 参数或插件给出）。 |
| `quality` | string | 否 | `qn` 提示命中的实际清晰度（如 `"720"`）；`auto` 或未命中时省略。 |
| `label` | string | 否 | 线路/编码标签（同 §1.2 `Stream.label`）。 |
| `isDefault` | boolean | 否 | 推荐首选；缺省仅 `streams[0]` 为 `true`，其余 `false`。 |

> 该 `streams[]` 是 **Resolver 对外契约**，与 §1.2 视图层 `Stream`（`url/kind/format/codec/label`）是两个对象：前者供外部调用方（薄客户端、分享卡片）消费，后者供播放器 UI 消费；字段禁止互相覆盖或合并。

**步骤 2：L0 静态档**

1. 按步骤 0 定位 Peer 的已加载文档；在**已拉取的文档**中按 `peerId + itemId` 查找条目（`itemId` 大小写敏感精确匹配）。**禁止** 为解析单独发起目录抓取（解析是读操作，目录刷新只由显式刷新触发）；未命中 → `ITEM_NOT_FOUND`。
2. `episodeId` 按 §3.2 规则 3/4 在 `playlists[].episodes[].id` 中**大小写敏感**匹配（`#fragment` 优先于 `ep`，两者互斥）；未命中 → `EPISODE_NOT_FOUND`。
3. 取该分集 `urls[]`，按 §4.7 `media.resolvePlayback` 的排序语义（`codecs` 偏好 + `qn` 提示）排序后归一化为步骤 1 的形状；`http` 条目在 `allowHttp` 未打开时 **必须** 丢弃，违反 §7.5 出口策略的条目 **必须** 丢弃；全部丢弃 → `NO_STREAMS`。
4. L0 解析 **禁止** 发起任何网络请求（§4.7）。

**步骤 3：L1 插件档**

1. 步骤 0 的三态校验同样适用。
2. 分集定位：`media.getDetail({id: itemId})`（可命中 §6.4 的 detail 视图缓存，≤300s）→ 在 `playlists[].episodes[]` 中精确匹配；条目不存在 → `ITEM_NOT_FOUND`；分集不存在 → `EPISODE_NOT_FOUND`。
3. 解析：调 `media.resolvePlayback({mediaId: itemId, episodeId, codecs?})`。**v0.3 扩展入参**：Resolver 把 `qn`（清晰度提示，可折算为 `codecs` 偏好提示，但**不得**替换调用方显式 `codecs`）、`token`、`lang` 附加传入（本文定义契约）。HPP 1.0 基线插件只认 `{mediaId, episodeId, codecs}`，Runtime **必须** 允许插件忽略扩展字段、**禁止** 因忽略而报错；**尚未实现**：参考实现的桥接目前只传 `{mediaId, episodeId, codecs}`（`packages/hpp-bridge/src/peer.ts`），扩展透传列入 `docs/PPP.backlog.md`。
4. 结果校验：返回体结构不符或 `streams` 为空数组 → `UPSTREAM_CHANGED`（§5.9、§6.7）；结构合法但经出口策略 / `allowHttp` 过滤后为空 → `NO_STREAMS`；插件抛错按 §5.12 分类映射到 §3.7（`AUTH_REQUIRED`、`RATE_LIMITED`、`TIMEOUT`、`UPSTREAM_ERROR`…）。

**步骤 4：只返回地址，不代拉媒体流（硬约束）**

Resolver **必须** 只返回 `streams[]` 地址；**禁止** 在进程内、服务端或任何代理中为解析结果代拉、缓存或中转媒体字节。理由：

1. **指标口径**（§8.1）：DNS/TLS/CDN 握手属 first-frame 口径、由播放器侧完成；服务端中转会吞掉这段并使口径失真。
2. **时效与凭据**：媒体地址常带时效签名与防盗链，中转既会使其失效，又迫使 PPP 存储、转发凭据（§7.6 禁止）。
3. **滥用面**：字节中继等于把 `ppp://` 解析做成开放代理，放大 SSRF 与带宽滥用（§3.6.3）。
4. **端到端**：源站与 CDN 应看到真实播放客户端，便于源侧风控与统计。

播放器拿到 `streams[]` 后自行发起播放请求，该请求必须遵守 §7.5 出口策略与 `headers` 附带要求；播放请求如何承载（直连或播放器既有代理）由播放器决定，**不得** 由 Resolver 承担。

**步骤 5：缓存与去重**

- 解析结果 **禁止** 落 Runtime 视图缓存（§6.4）；允许 ≤30s 的同 `(peerId, itemId, episodeId, qn, lang)` 去重与进行中请求合并，**去重/合并键必须排除 `token` 与 `h.*` 的值**。
- 标识与地址不得被改写：`itemId` / `episodeId` 原样保真；`uri` 回显时 `token` 必须 `<redacted>`。
- **（v0.8 补）成人标记 `x`（§3.1）不进该去重 / 合并键**——与 `qn` / `lang` 同口径：前缀不改变内容身份，**不参与**缓存键与去重 / 合并键；但**参与门禁判定**（§3.2 否定条款、§7.1）：门禁**必须**在命中缓存与合并**之前**判定，**禁止**因缓存 / 合并而放宽。

**镜像回退（同一源的多地址；v0.4 引入、v0.5 保留）**

- 镜像列表来自文档顶层 `mirrors`（§2.2；L0 静态档同样支持，§4.2），**不进 URI**——URI 保持「一地址一含义」，镜像列表属于文档内容，可随时增删而不改已分享的 URI。
- **触发**：按 `ppp://` 地址（含 §3.8 保留路由解码出的源地址）拉取文档失败（网络错误 / 超时 / HTTP 5xx / 内容非法）→ 按 `mirrors` 声明顺序逐条重试，**第一个成功即采用**，并记录实际使用的来源 URL（预览与注册表登记的来源地址，§6.1 步骤 8）。
- `mirrors` 取自该源**最近一次成功获取的文档**（首次导入时主地址是唯一可用地址，尚无镜像可回退）。
- **同等约束**：每个镜像地址都 **必须** 过 §7.5 出口策略（https-only、主机黑名单、拒绝 userinfo），**禁止** `https → http` 降级；非法镜像条目（§2.2）忽略并在日志中标注，**不阻断**主文档解析。
- **全部失败**（主地址与全部镜像均失败，或无镜像且主地址失败）→ `UPSTREAM_ERROR`，错误 `detail` 按地址**逐条列出**失败原因（不含 query / `token`，§3.6.3 第 4、7 条）。
- **边界**：镜像回退只作用于**文档拉取**（导入、加载与显式刷新），**不**作用于媒体流——解析仍是读操作（步骤 2 第 1 条禁止为解析单独抓取目录），媒体字节永不代拉（步骤 4）。

### 3.4 冲突与重装

| 情形 | 处理 |
| --- | --- |
| 同 `peerId`、同 `url`、版本更高 | 允许更新；保留用户设置（启用状态、线路选择） |
| 同 `peerId`、同 `url`、版本相同 | 允许覆盖（调试场景），**必须** 清空该 Peer 的视图缓存 |
| 同 `peerId`、不同 `url` | **必须** 拒绝，除非用户显式选择「替换来源」；替换后清空该 Peer 的全部缓存与存储命名空间 |
| 地址指向的 `peerId` 与注册表不一致 | 拒绝加载，`UPSTREAM_CHANGED` |
| 两条清单提供同 `peerId` | 先注册者生效，后注册者进入「冲突待裁决」状态，不自动覆盖 |

### 3.5 绑定规则（硬约束）

- `itemId` 与 `episodeId` 是 **Peer 局部 ID**。解析播放地址时，Runtime **禁止** 把 `mediaId` 发给另一个 Peer。
- 跨 Peer 重试 **仅允许** 出现在无状态查询能力：`home`、`feed`、`catalog`、`search`。
- `media.getDetail`、`media.resolvePlayback`、`comments.list` **必须** 绑定发起时的 `peerId`；Peer 不可用时直接失败，**禁止** 换源。
- 分享地址 **必须** 使用 §3.1 的可解析地址（最少为 URN 形式）；**禁止** 只分享裸 `itemId`。
- 分享**源**（manifest / L0 静态档）**必须** 使用 §3.8 的保留深链 `ppp://i/<host>/<path>[?query]`（批量 / 带哈希分享可用 `ppp://a?src=…`）；**禁止** 只给裸 https 订阅地址（PPP-A-10）。
- **单字母 peerId 全保留（v0.7.1，PPP-A-12）**：**禁止** 注册任何长度为 1 的纯 ASCII 字母 `peerId`（`a`–`z`，26 个）与已废除路由名 `add` 的任何 Peer；`ppp://i/…`、`ppp://a?…` 因此永远不查注册表（§2.4 规则 4、§3.8）。

### 3.6 对外解析接口（Resolver API）

> **本章是本文定义的契约**：进程内 `resolve()` 与 HTTP `POST /api/resolve` 截至 v0.3 **尚未在参考实现中提供**（§3 顶部声明、§9.4、`docs/PPP.backlog.md`）；实现方一旦提供，必须满足本章全部条款。解析只做「地址 → 地址」的转换（§3.3 步骤 4），不代拉媒体流。

**进程内 API 签名**

```ts
resolve(input: string | { uri: string; overrides?: ResolveParams },
        options?: ResolveOptions) => Promise<ResolveResult>

type ResolveParams = {
  qn?: string; token?: string; lang?: string; ep?: string;
  h?: Record<string, string>;      // 白名单上游头（§3.2）
}

interface ResolveOptions {
  allowHttp?: boolean;    // 缺省 false（§3.6.3 第 3 条）
  timeoutMs?: number;     // 缺省 5000
  signal?: AbortSignal;
  bypassDedup?: boolean;  // 缺省 false；为 true 时跳过 ≤30s 去重，token 仍禁止入键
}
```

- `input` 为字符串时等价于 `{ uri: input }`；`overrides` **优先级高于** URI query（显式调用意图覆盖地址内参数），合并结果按 §3.2 校验。
- `input` 非 `ppp://`（含 `http(s)://`、`file:`、`data:` 等）→ `INVALID_URI`（防开放代理，见 §3.6.3 第 1 条）。

**返回体 `ResolveResult` 字段表**

| 字段 | 类型 | 必需 | 语义 |
| --- | --- | --- | --- |
| `ok` | boolean | 是 | `true` 成功；`false` 时必须带 `error`。 |
| `uri` | string | 失败时否 | 归一化后的地址（path/query 规范化、未知参数保留原序）；`token` 值 **必须** 替换为 `<redacted>`。 |
| `peerId` / `itemId` | string | 失败时否 | 解析出的标识（`itemId` 保持原大小写）。 |
| `episodeId` | string | 否 | 实际命中的分集；按 §3.2 规则 4 回退时同样给出。 |
| `level` | `"L0"` \| `"L1"` | 成功时是 | 命中档位（§3.3）。 |
| `streams` | `ResolvedStream[]` | 是 | 成功为归一化地址数组（§3.3 步骤 1 形状）；失败必须为 `[]`。 |
| `ignoredParams` | string[] | 是 | 被忽略的未知参数名（可观测），无则 `[]`。 |
| `appliedParams` | object | 是 | 已应用参数（`qn` / `lang` / `ep` / `h.*`），**不含 `token` 明文**。 |
| `resolvedAt` | number | 是 | `Date.now()` 时间戳。 |
| `expiresInSec` | number | 否 | 上游声明的地址时效；未声明省略。 |
| `error` | `{code, message, detail?}` | 失败时是 | `code` 必须取自 §3.7 枚举（PPP-A-09）。 |

**进程内调用语义**

- 失败 **必须** 以 `resolve` 返回 `{ok:false, error:{...}}`，**禁止** 抛业务异常；唯一例外：`options.signal` 已中止 → reject `CANCELLED`。
- 单次调用必须受 `timeoutMs` 与 `signal` 约束；超时 → `TIMEOUT`。
- 批量解析 **应当** 提供并发上限（建议与 §6.6 一致：全局 12）。

**HTTP API（可选实现，供薄客户端）**

```
POST /api/resolve
Content-Type: application/json

{ "uri": "ppp://hghub.huangguo/42#1?qn=720",
  "overrides": { "token": "<客户端持有的鉴权串>" },
  "options": { "allowHttp": false } }
```

- 成功：`200` + `ResolveResult`（`ok: true`）。
- 失败：非 2xx + 固定错误体 `{error, code, message, detail?}`：

```json
{ "error": true, "code": "INVALID_URI", "message": "地址语法非法", "detail": "…" }
```

| 状态码 | `code`（§3.7 枚举） |
| --- | --- |
| `400` | `INVALID_URI`、`BAD_PARAM` |
| `401` | `AUTH_REQUIRED` |
| `403` | `PEER_DISABLED` |
| `404` | `UNKNOWN_PEER`、`ITEM_NOT_FOUND`、`EPISODE_NOT_FOUND` |
| `409` | `PEER_NOT_LOADED` |
| `429` | `RATE_LIMITED`（**必须** 附 `Retry-After`） |
| `502` | `UPSTREAM_ERROR`、`UPSTREAM_CHANGED`、`NO_STREAMS` |
| `504` | `TIMEOUT` |

- `error` 恒为 `true`；`message` 人类可读，`detail` 可选且机器可读；两者 **禁止** 含 `token`、内部 URL、请求头与堆栈。
- HTTP 实现 **必须** 与进程内 API 返回同一 `ResolveResult` 与同一错误码枚举，**禁止** 另立一套码；`CANCELLED` 不作为 HTTP 状态码出现（客户端断开即取消）。

**§3.6.3 防滥用与安全（硬性条款）**

1. **输入白名单**：只接受 `ppp://` 输入；其他 scheme（含 `http(s)://`）→ `INVALID_URI`。Resolver **禁止** 接受任意 URL 并代为请求——`ppp://` 解析 **禁止** 做成开放代理（SSRF）；返回的是**地址数据**，不是代理管道。
2. **出口策略**：Resolver 自身发起的一切出站请求（拉文档、调插件）**必须** 遵守 §7.5：回环/私网/链路本地/单标签主机、非规范字面量 IP 一律拒绝，`allowPrivateHosts` 默认关闭，重定向后对最终 URL 重校验。
3. **`allowHttp` 默认 `false`**：缺省只返回 `https` 地址；`http` 条目在未打开时必须丢弃（丢尽 → `NO_STREAMS`）；**禁止** `https → http` 降级（任何情况，§7.5）。
4. **`token` 保密**：**禁止** 写入日志、诊断、指标、trace 与错误 `detail`；**禁止** 进入缓存键、去重键、single-flight 键与 `ignoredParams`；回显必须 `<redacted>`。
5. **限流**：HTTP 实现 **必须** 按客户端（IP 或会话）限流，建议默认 60 次/分钟，超出 → `429` + `RATE_LIMITED` + `Retry-After`；进程内实现 **应当** 提供同等可配置限流。上游侧另受 §7.5 单 Peer 120 次/分钟约束。
6. **不代拉媒体流**：见 §3.3 步骤 4；响应体只含地址与元数据，不含媒体字节。
7. **不泄露内部状态**：错误 `detail` 禁止回显内部 URL、注册表内容、堆栈与上游响应体原文。

### 3.7 解析错误码表（稳定、可枚举）

解析器（§3.6）的失败 **必须** 只返回下表枚举内的码（PPP-A-09）：**禁止** 返回未枚举码，**禁止** 以 `INTERNAL` / `UNKNOWN` 冒充。本表是**解析器侧**错误码；与 §5.12 的关系：`UNKNOWN_PEER` / `ITEM_NOT_FOUND` / `EPISODE_NOT_FOUND` 是 `NOT_FOUND`（业务结果）的细分，`INVALID_URI` / `BAD_PARAM` 是 `INVALID_ARGUMENT`（调用方错误）的细分——父类分类与熔断口径不变，重试语义**以本表为准**。

| `code` | 含义 | 触发条件 | 客户端重试语义 |
| --- | --- | --- | --- |
| `INVALID_URI` | 地址语法非法 | 非 `ppp:` scheme / 缺 peer / 空段 / 末尾斜杠 / 重复 `#` / 空 fragment / `#` 与 `ep` 同现 / 非法 pct / 空参数名（§3.1）；§3.8 保留路由 `ppp://i/…` 空 path / 出现 fragment / 解码后非合法绝对 https 主机 / 整串 > 4096；**（v0.8.2）导入目标主机为单标签（不含 `.`）**（`ppp://i/example/a.json`；`ppp://a?src=` 同情形；**纯语法，不以已知 peerId 名单判定**）；`ppp://a?…` 出现 fragment / 整串 > 4096；已废除的 `ppp://add?…`（无 path，§3.8 废除记录） | **不可重试**；修正地址后重新发起；不计熔断 |
| `UNKNOWN_PEER` | `peerId` 未注册 | 归一化后不在注册表 | **不可自动重试**；由用户刷新源列表后重新触发；不计熔断 |
| `PEER_DISABLED` | Peer 被停用 | `enabled=false`、`riskLevel=forbidden` 或成人开关未开；§3.8 `ppp://i/…` 深链目标 `riskLevel=forbidden`；**v0.8.1**：成人地址——成人导入 `ppp://x?src=…` 或成人条目 `ppp://x/<peerId>/<itemId>`——而用户成人开关未开（§3.8、§7.1） | **不可重试**；需用户显式启用；不计熔断 |
| `PEER_NOT_LOADED` | Peer 未就绪 | 已注册但文档/模块未加载、加载失败或熔断打开 | **可重试**：指数退避 1s → 2s → 5s，最多 3 次；仍失败则停止并提示稍后重试 |
| `ITEM_NOT_FOUND` | 条目不存在 | L0 文档 / L1 `getDetail` 中无该 `itemId`（大小写敏感） | **不可自动重试**；提示刷新目录（地址可能已下架） |
| `EPISODE_NOT_FOUND` | 分集不存在 | `episodeId` 不在 `playlists[].episodes[]`，且按 §3.2 规则 4 回退失败 | **不可自动重试**；提示刷新详情后重新解析 |
| `BAD_PARAM` | 已知参数取值非法 / 输入类型错误 | `qn` 不在枚举、`lang` 非 BCP-47、`h.*` 非白名单、参数值解码失败；§3.8 `ppp://a` 形态参数非法（缺 `src` / `src` > 5 / `src` 非 https / 非法 pct / 凭据类参数 / `label`·`sha256` 格式不符——`sha256` 非 64 位 hex、空值、矛盾重复值，§3.9）——**成人导入 `ppp://x?src=…` 复用同一套**（v0.8.1：校验与 `a` 完全一致）**（v0.8.2 例外一条）**：成人导入 `src` 主机为单标签（不含 `.`）→ `BAD_PARAM`（**参数值非法**，不是路径语法；`ppp://a?src=` 同情形仍 `INVALID_URI`）；**v0.8.1 成人地址结构非法**——`ppp://x`（无 query 无 path，缺 `src`）、`ppp://x/` 空、**已删除的 `ppp://x/i/…` 与 `ppp://x/a?…`**、剥前缀后非完整条目地址、嵌套 `ppp://x/x/…`（§3.1、§3.8；`?mature=1` 属未知参数，按 §3.2 忽略、不报错）；把 §3.8 保留路由当解析输入喂给 `resolve()`（导入动作不是解析输入） | **不可重试**；修正参数后重新发起；不计熔断 |
| `NO_STREAMS` | 无可用流 | 结构合法但经出口策略 / `allowHttp` / 格式过滤后为空 | **可重试 1 次**（退避 1s）；再失败不重试。因出口策略 / `allowHttp` 过滤而空 **不计熔断**，因上游为空则计入 |
| `UPSTREAM_ERROR` | 上游失败 | 插件抛错、HTTP 5xx、熔断打开；文档拉取时主地址与全部镜像均回退失败（§3.3 镜像回退）；**源文档抓取的前置三检失败**——非 2xx、`content-type` 非 JSON 类、长度超限（§3.9）。**含内容类型 / 长度 / 2xx 校验失败（不得蹭入 `SHA256_MISMATCH`）** | **可重试 ≤1 次**（退避 1s → 2s）；计入熔断 |
| `UPSTREAM_CHANGED` | 上游结构变化 | 返回体不可解析、字段结构不符、无法识别的地址格式（§3.9 的 `sha256` 哈希不符**不属**本码，见 `SHA256_MISMATCH`） | **同一调用内不可重试**；刷新文档后重新解析；计入熔断 |
| `SHA256_MISMATCH` | 发行方声明哈希与内容不符 | §3.9：声明的 `sha256`（`ppp://a?…` 参数或 §3.10 清单条目字段）与源文档**响应体原始字节**算出的 SHA-256 不一致；**不是** JSON 重序列化结果的哈希。**仅限**前置三检（§3.9）**通过后**的哈希比对不一致——抓取失败（非 2xx / 非 JSON 类 `content-type` / 超长）归 `UPSTREAM_ERROR`，**禁止蹭入本码** | **同一调用内不可重试**（同一地址重取结果相同）；**默认阻断**——不解析、不预览、不安装、不落盘，待发行方重新发布（更新 `sha256`）或用户按 §3.9 **显式确认覆盖**（逐条确认、记日志）后导入；覆盖后不再自动重试校验；**不计熔断**（确定性校验结果，非上游服务故障） |
| `RATE_LIMITED` | 限流 | 本地 120 次/分钟上限（§7.5）、Resolver 限流或上游 HTTP 429 | **可重试但必须退避**：按 `Retry-After`（HTTP）或本地冷却等待；**禁止** 立即重试；不计上游熔断 |
| `AUTH_REQUIRED` | 需要鉴权 | 上游 401/403、`token` 缺失或失效 | **不可自动重试**；重新获取 token / 登录后由用户重试；不计熔断 |
| `TIMEOUT` | 预算耗尽 | 超过 `timeoutMs` / `ctx.deadline` | **可重试 ≤1 次**（退避 1s）；仍超时不再重试；计入熔断 |

> **保留路由复用本表（§3.8）**：`ppp://i/…` 形态非法（空 path / `ppp://i/`、出现 `#fragment`、解码后非合法绝对 https 主机、非法 pct、整串 > 4096、**主机单标签（v0.8.2）**）→ `INVALID_URI`；成人导入 `ppp://x?src=` 的 `src` 主机单标签 → `BAD_PARAM`（v0.8.2，参数值非法）；`ppp://a?…` 参数非法（缺 `src` / `src` > 5 / 非 https / 非法 pct / 凭据类参数 / `label`·`sha256` 格式不符——非 64 位 hex / 空值 / 矛盾重复值，§3.9）→ `BAD_PARAM`；`sha256` 与内容不匹配 → **`SHA256_MISMATCH`**（v0.6 起，Zang 仲裁：不再复用 `UPSTREAM_CHANGED`、也不引入未枚举的 `HASH_MISMATCH` 别名，§3.9）；目标 `riskLevel=forbidden` → `PEER_DISABLED`；把保留路由当解析输入 → `BAD_PARAM`。**本表自 v0.6 起为十四个稳定码，v0.7 / v0.7.1 / v0.8 / v0.8.1 沿用（不增不减）**（v0.3–v0.5 为十三个），**不因保留路由与 `x` 前缀增删**（PPP-A-09 适用）。`SHA256_MISMATCH` 只出现在**导入链路**（§3.9），不会作为 Resolver（§3.6）的返回码——Resolver 不拉取源文档、不校验 `sha256`，故 §3.6 的 HTTP 状态码表无需为它分配状态。

> **与 v0.2 的对应（向后兼容注）**：v0.2 §3.2 中的 `NOT_FOUND`（未注册 / 取不到分集）在 0.3 细分为 `UNKNOWN_PEER` / `ITEM_NOT_FOUND` / `EPISODE_NOT_FOUND`，`INVALID_ARGUMENT`（空 fragment 等）细分为 `INVALID_URI` / `BAD_PARAM`；父类（业务结果 / 调用方错误）、熔断口径与「不可重试」语义均不变。仅识别 v0.2 码表的客户端可按父类映射处理；解析器侧必须返回本表的码。`UPSTREAM_ERROR` / `UPSTREAM_CHANGED` / `RATE_LIMITED` / `AUTH_REQUIRED` / `TIMEOUT` 与 §5.12 同名同义。

### 3.8 保留路由（`ppp://i` 与 `ppp://a`）

**定位**：站点对外分享的是**源**（manifest 或 L0 静态档），而 §3.1 的 `ppp-uri` 产生式**必须**带 `item-id`，无法表达「导入整个源」。故本版保留两条**导入路由**（v0.5 定稿为 `i` / `add`；**v0.7.1 改为 `i` / `a`**，`add` 废止——Kevin 2026-12-05 裁定，生产未上线、无历史数据，不做兼容层）：

| 形态 | 用途 | 形式 |
| --- | --- | --- |
| `ppp://i/<host>/<path>[?query]` | **导入单个源**（无哈希单条，主形式） | path 形式：`ppp://i/` 之后全部内容只解码一次、前拼 `https://` 即源地址 |
| `ppp://a?src=<encoded>[&src=<encoded>…][&sha256=<hex>][&label=<text>]` | **批量导入与带哈希分享**（主形式；v0.7.1 起由 `add` 改短） | query 形式：重复 `src` 参数 1–5 个，另可带 `sha256`、`label` |
| `ppp://x/<peerId>/<itemId>[#<episodeId>][?<params>]` | **成人条目地址**（v0.8 新增） | 最外层前缀：剥 `x/` 后为完整条目地址（§3.1），`x/` 之后的参数仍属内层地址 |
| `ppp://x?src=<encoded>[&src=<encoded>…][&sha256=<hex>][&label=<text>]` | **成人导入**（v0.8.1 新增，取代 v0.8 的 `x/i` 与 `x/a`） | authority 恰为 `x`、**无 path（或仅 `/`）**、只有 query；校验与 `a` 形式**完全一致** |

`i` 与 `a` **两条都表达导入动作**，不是播放地址；`i`、`a`（全部单字母）都是**保留 peerId**，**永不**注册为普通 Peer。**（v0.8.1）`x` 是成人专用命名空间，靠「有无 path」区分职责**：无 path（或仅 `/`）→ 成人导入 `ppp://x?src=…`（走 `a` 形式同套校验）；有 path → 成人条目 `ppp://x/<peerId>/<itemId>`（剥一层后按 §3.1 解析）。**`ppp://x/i/…` 与 `ppp://x/a?…` 已于 v0.8.1 删除**（见下「废除记录」），**不是**可识别形态（见下文「成人标记」与「识别顺序」）。

> **废除记录（v0.7.1 定稿；Kevin 2026-12-05 裁定：生产未上线、无历史数据，不做兼容层）**：
> - `ppp://add?src=…`——**已废除**：自 2026-12-05 起批量导入统一为 `ppp://a?src=…`。客户端 **不得** 支持（不识别、不生成），**旧文档 / 旧实现若仍生成属不合规**；原因：无已发布生产数据、不存在断链风险，故**不做兼容别名**。`add` 作为**名字**仍禁止注册（§2.4 规则 4），但**不再具备路由语义**。
> - `ppp://import?url=<百分号编码后的绝对 https URL>`（v0.3.1 旧写法，`import` 保留 peerId + 必填 `url` 参数 + 整体百分号编码）——自 v0.5 起废弃（见附 B.2），**v0.7.1 起同样禁止支持**。
> - **`?mature=1` / `&mature=1` 查询参数（v0.8 裁定：不定义）**——成人标记改由 `x` 成人命名空间的地址形态表达（成人条目 `ppp://x/<peer>/<item>`、成人导入 `ppp://x?src=…`；§3.1、下文「成人标记」）；该参数**从未定义、禁止实现、禁止生成**，`mature` 在地址 query 中**属未知参数**（按 §3.2 忽略并列入 `ignoredParams`，**不得**据此判定成人内容）；**若实现已写该参数，删除**（无历史数据，不做兼容层，同 `add` 废止口径）。
> - **`ppp://x/i/<host>/<path>[?query]` 与 `ppp://x/a?src=…`（v0.8 引入，v0.8.1 删除）**——**已废除**：成人导入自 2026-12-05 起一律写作 `ppp://x?src=…`（authority 恰为 `x`、无 path、只有 query）。两种旧写法**禁止生成、也禁止接受**，遇到一律 `BAD_PARAM`（复用既有码，**不新增错误码**）；原因：v0.8 当日引入、**无已发布生产数据**（不存在断链风险），同 `add` 废止口径，**不做兼容层**。
> 实现**只**按本节的 `i` / `a` 两种导入形式与 `x` 成人形态识别，**禁止**再支持上述旧形式（`ppp://add?…`、`ppp://import?url=` 两条废除路由、`ppp://x/i/…` 与 `ppp://x/a?…` 两种成人旧写法、`mature` 查询参数）。

**`i` 与 `a` 的选择规则（v0.7.1 新增）**

| 场景 | 用哪条 | 理由 |
| --- | --- | --- |
| 单条源、无内容哈希、无展示名 | `ppp://i/<host>/<path>[?query]` | 更短、可读、无百分号编码（`?query` 全属源地址） |
| 带 `sha256` 或 `label`，或多条（1–5 条） | `ppp://a?src=…[&src=…][&sha256=…][&label=…]` | 协议元数据只能挂 query 形式 |
| **还需标注成人内容**（v0.8.1） | **成人导入一律改用** `ppp://x?src=…[&src=…][&sha256=…][&label=…]`（authority 恰为 `x`、无 path、只有 query）；成人**条目**地址用 `ppp://x/<peer>/<item>` | 成人标记是**地址级**元数据，不走 query；**不再**在外层套 `x/`（`ppp://x/i/…`、`ppp://x/a?…` 已于 v0.8.1 删除，一律 `BAD_PARAM`）；`i` / `a` 的选择规则本身不变（`mature` 查询参数不定义，§3.2） |

- **`a` 不是旧形态、更不是兼容形态**：它是带内容哈希的**主形态**——`sha256` **只能**挂在 `a` 形式与成人导入 `ppp://x?src=…` 上（`i` 的 `?query` 全属源地址、禁止外挂协议参数，见上文 `i` 形式规则 4 与 §3.9「只有 `a` 形式与成人导入携带 `sha256`」）。真正**废弃且禁止新生成**的只有 `ppp://add?…`、`ppp://import?url=` 与成人旧写法 `ppp://x/i/…`、`ppp://x/a?…`（见上「废除记录」）。
- **短形式对称**：`i` 与 `a` 同为**单字母保留路由**，与「单字母 peerId 全保留」规则（§2.4 规则 4、PPP-A-12）互为表里——单字母空间整体归协议，谁也不能注册占位。
- **客户端识别义务**：`i` 与 `a` 两种形式**都必须**识别；`add` / `import` **必须**拒绝（见上「废除记录」）。分享方按上表选择即可，**新生成只用 `i` / `a`**。

**成人标记：`x` 成人命名空间（v0.8 新增 `ppp://x/…`；v0.8.1 成人导入改 `ppp://x?src=…`、删除 `x/i` 与 `x/a`；Kevin 2026-12-05 裁定：不用 `mature` 查询参数）**

**定位**：媒体源是否成人内容要能写在 `ppp://` 地址里，让**不拉文档的播放器也能识别**（效果等同 HPP 的 `mature:true`）。定稿**不用查询参数**（`?mature=1` 不定义，见上「废除记录」与 §3.2），改用**成人专用命名空间 `x`**——`x` 正是 §2.4 规则 4 单字母保留命名空间的成员，天然归协议自用、无人可注册占位。**（v0.8.1）`x` 靠「有无 path」区分职责**：无 path（或仅 `/`）+ 只有 query → 成人导入 `ppp://x?src=…`；有 path → 成人条目 `ppp://x/<peer>/<item>`。

**两种形态（v0.8.1 定稿；`ppp://x/i/…` 与 `ppp://x/a?…` 已删除）**

| 形态 | 用途 | 形式 |
| --- | --- | --- |
| `ppp://x/<peerId>/<itemId>[#<episodeId>][?<params>]` | 成人条目地址 | 剥 `x/` 后为完整条目地址（§3.1）；`x/` 之后的 `#` / `?params` 仍属内层地址 |
| `ppp://x?src=…[&src=…][&sha256=…][&label=…]` | 成人导入（单条 / 多条 / 带哈希） | authority 恰为 `x`、无 path（或仅 `/`）、只有 query；校验与 `ppp://a?…` **完全一致**（v0.8.1），query 只含 `src` / `sha256` / `label`（**无** `mature`） |
| ~~`ppp://x/i/<host>/<path>[?query]`~~、~~`ppp://x/a?src=…`~~ | **已删除（v0.8.1）** | 一律 `BAD_PARAM`；无历史数据、不做兼容（见上「废除记录」） |

**规则**

1. **唯一载体是地址形态，且 `x` 只能在最外层**：authority 恰为 `x` 时**有无 path 决定职责**——**无 path（或仅 `/`）+ 只有 query → 成人导入** `ppp://x?src=…`（校验与 `a` 形式完全一致：缺 `src` → `BAD_PARAM`、fragment / 整串 > 4096 → `INVALID_URI`）；**有 path → 成人条目**，**剥掉 `x/` 后必须是一条完整合法条目地址**。**结构非法 → `BAD_PARAM`**：`ppp://x`（无 query 无 path）、`ppp://x/`（空）、剥后非完整条目地址（如 `ppp://x/42` 只有一段）、**已删除的 `ppp://x/i/…` 与 `ppp://x/a?…`**、**嵌套 `ppp://x/x/…`**（**必须**拒绝，**禁止**静默去重成 `ppp://x/…`）。复用 §3.7 既有码，**不新增错误码**。
2. **禁止把 `x` 当普通 peerId**：`x` 属单字母保留命名空间（§2.4 规则 4、§3.5、PPP-A-12），永不注册；`ppp://x/…` **禁止**当普通条目地址查注册表（否则必为 `UNKNOWN_PEER`，属误判）。
3. **语义：发行方自述，只能收紧不能放宽（核心条款）**：
   - 带 `x` ⇒ 客户端 **MUST** 按成人内容处理（`riskLevel='gray'`，§7.1），**即使**对应文档 `peer.mature=false` / `meta.mature=false`——**从严、以最严者为准**（地址标记、文档字段、清单 `riskLevel` 三者取最严）。
   - **不带 `x` MUST NOT 用于判定「非成人」**：实际判定仍以文档 `peer.mature`（§4.2）/ `meta.mature`（§5.2）为准，§7.1 口径**不变**。
   - 带 `x` **MUST NOT 充当成人开关的替代**：它是**发行方自述，不是用户授权**——用户成人开关未开 → **`PEER_DISABLED`**（复用 §3.7 既有码，不新增）；**禁止**因带 `x` 跳过 §7.2 成人二次确认。
   - 分享地址带 `x` 时，客户端 **MUST** 在打开 / 导入预览前**提示成人内容**；**默认不开成人开关的客户端应当直接拒绝**（`PEER_DISABLED`），不得静默打开。
4. **门禁参与、缓存不参与**：`x` 前缀**参与门禁判定**（第 3 条），**不参与**缓存键与去重 / 合并键（与 `qn` / `lang` 同口径，§3.3 步骤 5）；门禁**必须**在命中缓存与合并**之前**判定。
5. **query 与 `mature` 参数**：`ppp://i/…` 的 `?query` 全属源地址（不解析、不回显），`ppp://a?…` 与成人导入 `ppp://x?src=…` 的 query 属协议参数但**不含** `mature`——成人标记**只**由 `x` 命名空间的地址形态表达；`?mature=1` **未定义**（§3.2 否定条款，实现已写则删除）。
6. **安全边界（与 `sha256` 同型，§3.9）**：`x` 前缀是**自述**，**能收紧、不能当作可信依据**——客户端 **MUST NOT** 因为「不带 `x`」就跳过文档校验或默认安全，也 **MUST NOT** 因为带 `x` 就跳过 §2.7 / §3.9 的形状校验与哈希校验；`x` **不构成**内容真实性 / 来源证明。
7. **导入链路硬规定同样适用**：成人导入 `ppp://x?src=…` 同受上文「导入链路硬规定」约束（**整串 ≤ 4096**、https-only、拒绝 userinfo 与字面 IP、不带凭据、先预览再确认）；**（v0.8.2）**其 `src` 主机为单标签（不含 `.`）→ **`BAD_PARAM`**（**参数值非法**，不是路径语法；`ppp://a?src=` 同情形仍 `INVALID_URI`）；成人条目 `ppp://x/<peer>/<item>` 是播放寻址、不进导入链路。预览**必须**展示成人标记与来源域名（安全条款第 5 条）。
8. **大小写**：authority 按 §3.3 步骤 0 小写化后恰为 `x` 即命中（`PPP://X/…` ≡ `ppp://x/…`）；`x/` 之后的 path / query **大小写保真**，禁止折叠（`itemId` 大小写敏感，§3.1）。

**保留 peerId（v0.7.1：单字母全保留）**

- **长度为 1 的纯 ASCII 字母 peerId 全部保留**（归一化后 `a`–`z` 共 26 个，含 `i`、`a`）：任何清单条目、静态档 `peer.id`、本地导入与用户手动注册 **禁止** 得到单字母 `peerId`；**注册请求遇保留值 → 拒绝**（§2.4 规则 4、§6.1 步骤 4「`peerId` 合法且不冲突」、§3.5，**PPP-A-12**）。**理由**：单字母是协议自己的短形式空间（`i`、`a` 即其成员），谁先注谁占位会造成路由歧义与抢注（与 `i` / `a` 同类），必须一次性封死。
- **现役 peerId 无一是单字母**（`bilibili.vod`、`fanmingming-iptv`、`hghub.huangguo`），**无兼容性破坏**——本规则一次性封死抢注面，不与任何已发布源冲突。
- 已废除的路由名 `add` 同样**禁止注册**（名字保留、形式废除，防抢注与旧链接歧义，§2.4 规则 4）。历史脉络：v0.3.1 保留字 `import` → v0.5 改为 `i` 并新增批量口 `add` → **v0.7.1 批量口改为 `a`、`add` 废止、单字母全保留**。
- 因此 `i` / `a` **永不**注册为普通 Peer：命中这两个 authority 的地址一律走本节的导入语义，**禁止**当普通条目地址查注册表（否则必为 `UNKNOWN_PEER`，属误判）。

**`ppp://i/<host>/<path>[?query]`（单源导入，无哈希单条，主形式）**

**语法**

```abnf
ppp-i        = "ppp://i" path-rest [ "?" query ]  ; path-rest 首段为 host，其余为 path（可空）；无 fragment 位
path-rest    = 1*( "/" segment )                  ; 至少 host 一段
segment      = *( pchar / pct-encoded )           ; RFC 3986；禁止未编码空格、非 ASCII 与 "#""?"
query        = *( pchar / "/" / "?" )             ; RFC 3986；属源地址本身，协议层原样透传
```

**构建与解析规则**

1. **取值**：取出 `ppp://i/` 之后的**全部内容**（path + 可选 `?query`，**不允许 fragment**），按 RFC 3986 规则**只解码一次**（PPP-A-03 同口径，**禁止二次解码**），前面拼 `https://` 即为源地址：`"https://" + 解码后的 rest`。
2. **编码（相对旧写法的优势）**：path 形式**不需要**对 `:`、`/`、`@`、`?`、`=`、`&` 做整体百分号编码——它们是源地址的天然分隔符，原样保留即可；只有 path 中的非法字符（空格、非 ASCII 等）必须按 **UTF-8 字节**百分号编码。pct 序列必须合法（`%` + 两位十六进制），`%zz`、截断 `%4`、二次解码 → `INVALID_URI`。
3. **校验**（任一不满足 → `INVALID_URI`，不可重试、不计熔断，**禁止静默容错、禁止自动修复**）：
   - `i` 后没有 path 段：`ppp://i`、`ppp://i/`、`ppp://i//x`（空段）；
   - 出现 fragment 位：`ppp://i/a#b`、末尾裸 `#`——本路由没有 fragment 位；
   - 整串长度 > 4096（§3.8「导入链路硬规定」第 1 条）；
   - 解码后不是合法的绝对 `https:` 地址：非法 pct 序列 / 不能被标准 URL 解析器解析为绝对地址 / authority 含 `userinfo`（`user:pass@`）；
   - 解码后的主机命中黑名单：**字面 IP 主机**（含十进制 / 十六进制等非规范字面量）、回环、内网 / 链路本地、单标签主机、`.local` / `.internal` / `.home.arpa`——**必须在拉取前拦截**（字面 IP 一条较 §7.5 更严：导入深链一律不接受）。
   - **（v0.8.2 导入目标主机禁单标签，纯语法）**剥出的主机**为单标签（不含 `.`）** → **`INVALID_URI`**，**必须在解析期报码、不发起任何请求、禁止静默容错**。**不以已知 peerId 名单判定**：**不**内置「现役条目 peerId」黑名单、**不**判「后缀是不是公共顶级域」——同形状必须同结果，带点主机一律解析为对应 https 地址交既有出口策略（`ppp://i/a.vod/BV1` → `https://a.vod/BV1`、`ppp://i/bilibili.vod/BV1` → `https://bilibili.vod/BV1`），解析层不得依赖客户端已安装什么。**反例**：`ppp://i/example/a.json`（单标签）→ `INVALID_URI`。**错误归因**：把条目地址误写成 `ppp://i/…` 而抓取 404 时，`UPSTREAM_ERROR` 的 `detail` **必须**附「若这是条目地址，请改用 ppp://<peerId>/<itemId>，不要加 ppp://i/」（帮助性提示，不改错误码），**禁止**只报「网络 / 上游问题」了事（https 目标的主机必然带点，域名或 IPv4；IPv6 字面量已单独拒，故单标签只可能是把条目地址误写成导入）。**不重复既有拒绝**：`localhost`、字面 IP、回环 / 内网 / `.local` 等仍由既有黑名单按原码、原文案拒绝；带点的正常域名不受影响（`ppp://i/cdn.jsdelivr.net/gh/a@main/m.json` → 合法单源导入）。
4. **`?query` 全部属于源地址，本形式不带任何协议参数**：协议层**不解析、不校验、不回显**（源地址可能自带签名）；`ppp://i/example.com/a/b.json?raw=1` 中的 `raw=1` 是源地址自带的 query，**不是**协议参数，不进 `ignoredParams`、不进日志与错误 `detail`（§3.6.3 第 4、7 条）。展示名、内容哈希、批量列表等元数据**不得**挂在 `i` 形式上——见下方「明确否决（参数外挂）」。
5. **大小写**：authority 按 §3.3 步骤 0 小写化后匹配——`PPP://I/…` ≡ `ppp://i/…`；path 与 query **大小写保真**，禁止 `toLowerCase`、禁止大小写折叠。
6. **出口与形态**：本路由**恒产出 `https:` 源地址**，没有 `http:` 分支（明文源导入走 §1.5 直接给 URL 的路径，受 §7.5 `allowHttp` 管辖）；按解码后的地址拉取时 **必须** 遵守 §7.5 出口策略与 **禁止 `https → http` 降级**，拉取后按 §1.5 以**最终 URL** 为相对路径基准并判定文档形状；主地址失败按 §3.3 的**镜像回退**逐条重试（`mirrors`，§2.2）。

**`ppp://a?src=…`（批量导入 / 带哈希分享，主形式；v0.7.1 起由 `add` 改短，`add` 已废止）**

**语法**

```abnf
ppp-a        = "ppp://a" "?" a-q                ; 无 path、无 fragment 位（v0.7.1 改短；原 "ppp://add" 已废除）
a-q          = src-param *( "&" a-param )
src-param    = "src" "=" pvalue                 ; 解码一次后必须是绝对 https: 地址
a-param      = src-param / sha-param / label-param / pname [ "=" pvalue ]
label-param  = "label" "=" pvalue               ; 解码一次；展示名，≤100 字符
sha-param    = "sha256" "=" 64HEX               ; 内容哈希，大小写不敏感
pname        = 1*( ALPHA / DIGIT / "-" / "." / "_" )   ; 见 §3.1
```

**规则**

1. **`src` 数量 1–5**：缺 `src`、`src` 值为空 → `BAD_PARAM`；超过 5 个 → `BAD_PARAM`（**必须**整条拒绝，**禁止**截断到 5 条静默丢弃）。
2. **每个 `src` 只解码一次**（PPP-A-03，禁止二次解码），解码后**必须**是绝对 `https:` 地址：`http:` / `file:` / `data:` / `javascript:` / `ppp:` 等 → `BAD_PARAM`；非法 pct 序列、解码失败 → `BAD_PARAM`。`src` 值内的 `&`、`=`、`#` **必须**百分号编码（否则被 query 分隔符截断或被当成 fragment）；`:`、`/`、`@` 按 RFC 3986 query 允许字符可原样，**推荐**整体百分号编码。
3. **`label`**（可选）：解码一次，>100 字符 → `BAD_PARAM`；**仅**用于预览展示，**不参与**注册表身份与 `peerId` 判定，**禁止**写入日志与错误 `detail` 之外的持久化位置。
4. **`sha256`**（可选）：`^[0-9a-fA-F]{64}$`，格式不符（非 64 位 hex / 空值 / 矛盾重复值）→ `BAD_PARAM`。携带时客户端**必须**按 **§3.9** 对拉取到的文档**响应体原始字节**计算 SHA-256 并逐字节比对，且**必须先算哈希、再解析、再预览/安装**（顺序不可颠倒）；**不匹配 → `SHA256_MISMATCH`**（v0.6 新增稳定码，Zang 仲裁；v0.5 的「复用 `UPSTREAM_CHANGED` + `detail.reason = "hashMismatch"`」口径**已废止**），`detail` 给出期望 / 实际哈希的前 16 位十六进制。哈希对象、多 `src` 逐条独立、以及「只 `a` 形式携带 `sha256`、禁止从 `ppp://i/` 的 query 提取」均见 §3.9。
5. **未知参数**：不属 `src` / `label` / `sha256` 者一律忽略，并原名列入返回体 `ignoredParams`（与 §3.2 同口径）；实现**禁止**依赖未知参数。**含 `v`**——版本以文档内 `ppp` / `pppVersion` 字段为准（§3.2），`v` **不得**作为版本判据。
6. **结构校验**：出现 fragment 位（`ppp://a?…#x`、末尾裸 `#`）→ `INVALID_URI`；整串长度 > 4096 → `INVALID_URI`；`ppp://a/<path>`（带 path）**不属**本路由 → 按 §3.1 解析，因 `a` 保留未注册 → `UNKNOWN_PEER`（实现**应当**附带提示「批量路由无 path」）；已废除的 `ppp://add?…`（无 path）→ 按 §3.1 解析 → `INVALID_URI`，`ppp://add/<path>` → `UNKNOWN_PEER`（`add` 保留未注册）。
7. **每个 `src` 解析后的源地址**适用与 `i` 形式**完全相同**的主机校验（第 3 条黑名单、userinfo 拒绝、§7.5 出口策略、禁止 `https → http` 降级）与**镜像回退**（§3.3）。**（v0.8.2）**其中「单标签主机」一条按调用方语境报码：`ppp://a?src=` 按既有路由语法口径报 `INVALID_URI`；成人导入 `ppp://x?src=` 的 `src` 是**参数值**，同情形报 **`BAD_PARAM`**（复用既有码，不新增错误码）。
8. **批量 = 逐源独立**：每个 `src` 都**必须**单独走 §1.5 预览与用户确认；单源失败（含哈希不匹配）以该源的 §3.7 错误码报告，**不回滚**已确认的其他源；返回体按源逐条给出 `{src, ok, error?}`，整体 `ok` 仅当全部成功。**禁止**因批量而跳过预览、**禁止**静默安装。

**明确否决（外部提议）：「host 含 `.` 即视为导入（scheme 互换 / scheme-swap 导入）」（v0.5 已否决，v0.7.1 补强）**

> **否决，不得采纳。** v0.5 已否决「host 含点即导入」，v0.7.1 **补强**并把反例写死：PPP 的 peerId 字符集 `^[a-z0-9][a-z0-9._-]{0,63}$` **本身就允许点号**，现役 `bilibili.vod`、`hghub.huangguo` **就是反例**——若采纳「`ppp://<host>/<path>` 且 host 含点 → 视作 https 导入」，这两条现役源会被误判为导入：`ppp://bilibili.vod/BV1xx` 将变为抓 `https://bilibili.vod/BV1xx`，**条目导址与定点播放全废**（条目寻址直接失效，深链到具体条目 / 分集的定点播放一并作废）。
>
> **结论：导入只有 `ppp://i/` 与 `ppp://a?` 两条保留路由（`add`、`import` 已废除），其余 `ppp://` 一律是 peerId/itemId 寻址。** 规范口径：**只有 `peerId === "i"` / `"a"` 是保留导入口**（全部单字母同为保留命名空间，PPP-A-12）；其余一律按 `ppp://<peerId>/<itemId>[#<episodeId>][?params]` 解析（§3.1–§3.3）。

**明确否决（外部提议）：把 `name` / `kind` / `sha256` 等元数据参数放进 `i` 形式**

> **否决，不得采纳。** `ppp://i/…` **不携带任何协议参数**：`?query` 全部属于源地址本身（见上文 `i` 形式规则 4），挂协议参数会把源地址自带 query 与协议参数混在一起、无法区分。需要展示名、内容哈希、批量列表等元数据时，一律使用 `ppp://a?src=…&sha256=…&label=…`。**（v0.8 补、v0.8.1 收口）成人标记同理不走 query**：`?mature=1` **不定义**（§3.2 否定条款），成人内容一律用 `x` 成人命名空间的地址形态表达（成人条目 `ppp://x/<peer>/<item>`、成人导入 `ppp://x?src=…`，上文「成人标记」）——**否决**「把 `mature` 放进 `i` / `a` 的 query」的旧方案。

**明确否决（v0.8.1）：成人导入写成 `ppp://x/<host>/<path>`（「有 path 的成人导入」）**

> **否决，不得采纳。** `ppp://x/<host>/<path>` 与成人条目 `ppp://x/<peerId>/<itemId>` **结构完全相同**（同为 authority `x` + 两段 path），**无法区分**「这是导入」还是「这是条目」：`ppp://x/bilibili.vod/BV1`（条目）与 `ppp://x/cdn.jsdelivr.net/gh/…`（导入）形状一致，只能靠「host 含点即导入」推断——而该推断**已否决**（peerId 字符集允许点号，现役 `bilibili.vod`、`hghub.huangguo` 即反例，见上「host 含 `.` 即视为导入」）。
>
> **结论：成人靠「有无 path」区分职责**——**无 path（或仅 `/`）+ 只有 query → 成人导入 `ppp://x?src=…`**（校验与 `ppp://a?…` 完全一致）；**有 path → 成人条目 `ppp://x/<peer>/<item>`**。「有 path 的成人导入」既不需要、也不允许存在（v0.8 的 `ppp://x/i/…` 即此类，v0.8.1 已删除、一律 `BAD_PARAM`）。

**导入链路硬规定（两条路由通用）**

1. **整串长度 ≤ 4096**：`ppp://…` 全串（含 scheme，**成人地址含 `x/` 前缀与 `ppp://x?` 形式**）超过 4096 字符 → `INVALID_URI`，**不发起任何请求**。
2. **scheme 与主机白名单**：拒绝 `http:` / `file:` / `data:` / `javascript:` 等非 `https:` 方案；拒绝 `userinfo`（`user:pass@`）；拒绝**字面 IP 主机**（含非规范字面量）、回环、内网 / 链路本地、单标签主机、`.local` / `.internal` / `.home.arpa`——**必须在拉取前拦截**。**（v0.8.2）**单标签主机一律**在解析期**确定性报码（`i` 形式 / `a?src=` → `INVALID_URI`、成人导入 `x?src=` → `BAD_PARAM`），**禁止**放行后才抓取；**不以已知 peerId 名单判定**——带点主机（含 `bilibili.vod` 这类含点 peerId）一律放行给既有出口策略。条目地址误写成 `ppp://i/…` 而抓取 404 时，`UPSTREAM_ERROR` 的 `detail` **必须**附「若这是条目地址，请改用 ppp://<peerId>/<itemId>，不要加 ppp://i/」——错误归因不得只剩「网络 / 上游问题」。
3. **不携带任何 token / cookie / 凭据**：导入深链会进入浏览器历史、日志与分享记录，**禁止**携带凭据。参数名命中闭合黑名单 `token` / `cookie` / `authorization` / `auth` / `session` / `password` / `secret`（大小写不敏感）→ 拒绝该深链（`BAD_PARAM`）；分享方**必须**提供不含凭据的地址；协议层**禁止**把深链中的任何 query 写入日志、指标与错误 `detail`（§3.6.3 第 4、7 条）。
4. **先预览再确认**：客户端**必须**先展示预览（名称、协议 / 档位、风险等级、来源 URL 与内容哈希）再允许确认，**禁止静默安装**；L1 插件**必须**额外提示「**将从此域名下载并执行脚本**」，缺该提示不得提供「确认导入」；预览**必须**单独展示**来源域名**（v0.7.1，见下文安全条款第 5 条）。

**不采纳（外部提议）：以页面侧可达性检查代替客户端校验**

> 页面**可以**对目标 URL 做一次可达性检查（`HEAD`），但**不得**把检查结果当作安全保证或放行依据——检查通过**不替代**任何校验；客户端仍**必须**自行执行 §7.5 出口策略校验并实际抓取文档。

**与 §3.1 的关系（识别顺序，消除二义）**

- `ppp://i/<path>` **可以**匹配 §3.1 的 `ppp-uri` 产生式（`peer-id = "i"`、`item-id` = 第一段 path），二义是真实存在的：若先按 §3.1 匹配，会把它当普通条目地址查注册表 → `i` 永不注册 → `UNKNOWN_PEER`，导入动作永远走不到。`ppp://a?…`（及已废除的 `ppp://add?…`）则**不匹配** `ppp-uri`（没有 `"/" item-id`）。
- 因此实现 **必须** 在**语法识别阶段先拦截保留路由**，再匹配 `ppp-uri`，顺序固定（**v0.8.1：最外层先判 authority 是否为 `x`**）：
  1. authority 按 §3.3 步骤 0 小写化后等于 `x` → **命中成人命名空间**（§3.1 `x-flag` / `ppp-x-import`），**按有无 path 分流**：**无 path（或仅 `/`）** → **成人导入** `ppp://x?src=…`，按第 3 步 `a` 形式的**同套校验**（缺 `src` → `BAD_PARAM`、fragment / 整串 > 4096 → `INVALID_URI`）；**有 path** → 剥掉**最外层** `x/`，对剩余串**按 `ppp-uri` 条目地址解析**（剥前缀不改变内层地址的任何既有语义与错误码）；**禁止二次剥**——剩余串 authority 仍为 `x`（即 `ppp://x/x/…` 嵌套）→ `BAD_PARAM`；剩余为空 / 非完整条目地址（如 `ppp://x/42`）→ `BAD_PARAM`；**`ppp://x/i/…`、`ppp://x/a?…` → `BAD_PARAM`**（v0.8.1 已删除，见「废除记录」，**不得**当作 `i` / `a` 形式放行）；
  2. authority 小写化后等于 `i`，且其后 path **非空（至少一段）** → **命中单源导入**（`i` 形式），走本节；**禁止** 再进入 §3.1 / §3.2 / §3.3 的条目解析；只有一段 path 的 `ppp://i/<host>` **同样**命中——path 可空、host 不可空；
  3. authority 小写化后等于 `a` 且 **path 为空**（仅可带 `?query`）→ **命中批量导入**（`a` 形式），走本节；
  4. 不满足第 1、2、3 步 → 按 §3.1 `ppp-uri` 正常匹配与报错（authority 为 `x` 的地址已被第 1 步拦截，**不会**落到本步查注册表；`ppp://x?…` 也不会落到本步——它没有 `"/" item-id`，属第 1 步的成人导入）。
- **禁止** 把 `ppp://i/…`、`ppp://a?…`、`ppp://x?src=…`、`ppp://x/…` 当作普通地址查注册表；**禁止** 再按已废除的 `ppp://add?…` 与 `ppp://import?url=` 识别（见上「废除记录」、附 B.2）；**禁止** 用「host 含 `.`」推断导入（上文已否决）。
- **形式边界**（确定性，禁止静默容错）：`ppp://i`（无 path）→ `INVALID_URI`；`ppp://i/`（空 path 段）→ `INVALID_URI`；`ppp://i/a#frag`（出现 fragment）→ `INVALID_URI`；`ppp://a`（缺 `src`）→ `BAD_PARAM`；`ppp://a?src=…#frag` → `INVALID_URI`；已废除的 `ppp://add?src=…`（无 path）→ `INVALID_URI`；`ppp://add/<path>` → `UNKNOWN_PEER`（`add` 保留未注册）；`ppp://i/cdn.example.com/x/manifest.json?raw=1` → 合法单源导入；**（v0.8.1）**`ppp://x`（无 query 无 path）→ `BAD_PARAM`、`ppp://x/`（空）→ `BAD_PARAM`、`ppp://x/42`（剥后非完整条目地址）→ `BAD_PARAM`、`ppp://x/x/…`（嵌套）→ `BAD_PARAM`、**已删除**的 `ppp://x/i/cdn.example.com/x/manifest.json` → `BAD_PARAM`、**已删除**的 `ppp://x/a?src=…` → `BAD_PARAM`、`ppp://x/my-shorts/1#3` → 合法成人条目地址、`ppp://x?src=…&sha256=…` → 合法成人导入；**（v0.8.2 导入目标主机禁单标签）**`ppp://i/example/a.json`（单标签主机）→ `INVALID_URI`、`ppp://i/bilibili.vod/BV1` 与 `ppp://i/a.vod/BV1`（带点主机，**不以已知 peerId 名单判定**）→ 合法单源导入（`https://bilibili.vod/BV1`、`https://a.vod/BV1`）、`ppp://x?src=https%3A%2F%2Fexample%2Fa.json`（成人导入的 `src` 主机单标签）→ `BAD_PARAM`、`ppp://i/cdn.jsdelivr.net/gh/a@main/m.json` → 合法单源导入。以上均复用 §3.7 既有码，不新增错误码。

**导入语义**

1. `ppp://i/…`、`ppp://a?…` 与**成人导入 `ppp://x?src=…`**（**`ppp://x/i/…`、`ppp://x/a?…` 已于 v0.8.1 删除**）都是**导入动作**：客户端 **必须** 走 §1.5「发现与导入流程」——按上文规则**先判有无 path（v0.8.1）、成人条目先剥最外层 `x/` 再**解码拼出源地址 → 拉取清单/静态档（失败按 §3.3 镜像回退）→ 形状判定与校验（§1.5 步骤 2–3、§2.7、§4）→ 展示预览（带 `x` **必须**先提示成人内容，见下安全条款第 6 条）→ 用户显式确认后才写入 Peer 注册表并激活；批量按上文规则 8 逐源独立处理。
2. **禁止** 把它当作条目/分集的播放地址、媒体地址或 Resolver（§3.6）的输入；`ppp://i/…`、`ppp://a?…` **不产生** `streams[]`。Resolver 收到保留路由 **必须** 拒绝并按 §3.7 返回 `BAD_PARAM`（复用既有码）。
3. **禁止** 自动激活：进入预览 **不等于** 启用；写入注册表后仍按 §2.4 规则 2 保持 `enabled=false`，等待首次启用确认（PPP-M-17、§7.2），L1 另需 §7.2 二次确认。

**安全条款（硬约束）**

1. **深链不得自动导入、不得自动启用源**：打开 `ppp://i/…` / `ppp://a?…` / **成人导入 `ppp://x?src=…`**（**`ppp://x/i/…`、`ppp://x/a?…` 已于 v0.8.1 删除**）**必须** 只进入 §1.5 预览，**禁止** 直接写入注册表、**禁止** 自动 `enabled=true`、**禁止** 自动加载 L1 模块或发起任何能力调用；一切激活以用户显式确认为前提。
2. **必须先展示源清单**：预览 **必须** 展示每个源的**名称**、**协议/档位**（`hpp` / `ppp` / `ppp-static`）与**风险等级**（`riskLevel`），并附来源 URL 与内容哈希（§1.5 步骤 4、§7.2 第 2 条）；缺任一项 **不得** 提供「确认导入」。
3. **`forbidden` 风险级深链直接拒绝**：目标清单/静态档任一条目 `riskLevel = forbidden`（§7.1 人工黑名单）→ **必须** 拒绝该条目并返回 `PEER_DISABLED`，不进入可确认状态；`gray` 仍须成人开关、L1 仍须二次确认（§7.1、§7.2）。
4. 拉取解码后源地址的出站请求遵守 §7.5 与 §1.5 的最终 URL 基准；错误 `detail` 禁止回显内部 URL、query 与堆栈（§3.6.3 第 7 条同口径）。
5. **导入预览必须显示来源域名（v0.7.1 新增，消费端义务）**：**L1 导入等于远程代码安装**，来源域名是用户**唯一**的判断依据——预览 **MUST** 展示**来源域名**（源地址 / 最终 URL 的 host），**非仅显示源名称**（`name`、`label` 可被任意伪造，域名不能）；未展示来源域名 **不得** 提供「确认导入」。L0 走同一预览，同义务、不豁免；`homepage`（§2.2、§4.2）若声明**可以**一并展示，但**不得**替代域名展示、**不得**作为可信依据。
6. **成人标记必须提示（v0.8 新增，消费端义务）**：地址命中 `x` 成人命名空间（成人导入 `ppp://x?src=…`、成人条目 `ppp://x/<peerId>/<itemId>`）⇒ 客户端 **MUST** 在打开 / 预览**之前**明确提示「**该地址声明为成人内容**」；**默认不开成人开关的客户端应当直接拒绝**（`PEER_DISABLED`），**不得**静默打开、**不得**因带 `x` 而跳过 §7.2 成人二次确认。带 `x` **只是发行方自述**（只能收紧、不能放宽），**不替代**文档 `peer.mature` / `meta.mature` 判定（§7.1），**不构成**用户授权。

**示例**

```
ppp://i/cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json
ppp://i/raw.githubusercontent.com/co-drink/ppp_fanmingming/main/dist/tv.json
ppp://i/example.com/a/b.json?raw=1                ; query 属于源地址，协议层原样透传
ppp://a?src=https%3A%2F%2Fcdn.jsdelivr.net%2Fgh%2Fco-drink%2Fppp_bilibili%40main%2Fmanifest.json&src=https%3A%2F%2Fexample.com%2Fppp%2Fstatic.json
; ppp://add?… 已废除（v0.7.1），见上「废除记录」——客户端不得生成、不得接受
ppp://a?src=https%3A%2F%2Fexample.com%2Fmanifest.json&label=%E7%9F%AD%E5%89%A7%E6%BA%90&sha256=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08
ppp://x?src=https%3A%2F%2Fcdn.jsdelivr.net%2Fgh%2Fco-drink%2Fppp_bilibili%40main%2Fmanifest.json  ; 成人导入（v0.8.1：无 path、只有 query，校验同 a 形式）
ppp://x?src=https%3A%2F%2Fexample.com%2Fmanifest.json&sha256=9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08  ; 成人导入带哈希（v0.8.1）
; ppp://x/i/… 与 ppp://x/a?… 已删除（v0.8.1）：一律 BAD_PARAM，禁止生成、禁止接受
; ppp://a?src=…&mature=1 —— mature 查询参数不定义（v0.8）：禁止生成、禁止实现（见上「废除记录」）
```

> **错误码口径**：本节**复用** §3.7 枚举内的码——`i` 形式空 path / fragment / 非法主机 / 非法 pct / 超长 → `INVALID_URI`；`a` 形式缺 `src` / `src` > 5 / 非 https / 非法 pct / 凭据类参数 / `label`、`sha256` 格式非法（非 64 位 hex / 空值 / 矛盾重复值）→ `BAD_PARAM`；已废除的 `ppp://add?…`（无 path）→ `INVALID_URI`、`ppp://add/<path>` → `UNKNOWN_PEER`（均复用既有码，不新增）；`sha256` 与内容不匹配 → **`SHA256_MISMATCH`**（v0.6 新增稳定码，Zang 仲裁；v0.5 的「复用 `UPSTREAM_CHANGED`」口径**已废止**，§3.9）；`forbidden` 风险级 → `PEER_DISABLED`；把保留路由当解析输入 → `BAD_PARAM`。**（v0.8.1）**成人地址结构非法（`ppp://x` 缺 `src` / `ppp://x/` 空 / **已删除的 `ppp://x/i/…`、`ppp://x/a?…`** / 剥后非完整条目地址 / 嵌套 `ppp://x/x/…`）→ `BAD_PARAM`；成人导入参数非法（缺 `src` / `src` > 5 / 非 https / 非法 pct / `label`·`sha256` 格式不符）→ `BAD_PARAM`、fragment / 整串 > 4096 → `INVALID_URI`（与 `a` 形式同码）；带 `x` 而用户成人开关未开 → `PEER_DISABLED`；成人条目剥前缀后是完整地址的，其内层错误仍按条目地址既有码（条目 → `INVALID_URI`）。PPP-A-09 适用：**只允许** §3.7 枚举内的码——v0.6 起表为**十四个**，v0.7 / v0.7.1 / **v0.8** / **v0.8.1** 沿用（v0.3–v0.5 为十三个）。

### 3.9 发行方内容哈希（`sha256`）

**定位**：§3.8 的 `ppp://a?src=…&sha256=…` 与 §3.10 只读源清单都携带 `sha256`。v0.5 只规定了它的参数格式与「不匹配怎么办」，**没有**规定哈希算的是什么、按什么顺序算——LunaBox 真机联调发现客户端 `sha256` 完全未校验（错哈希照样装上），故 v0.6 把本节写成独立条款。**本节自 v0.6 起为规范性条款。** v0.7 在本节增补三处：**抓取失败与哈希不符分开（前置三检）**、哈希不符处置改为**默认阻断 + 显式确认可覆盖**、**发行侧必须对不可变引用发布哈希**。

**定义：哈希对象是「响应体原始字节」**

发行方（源仓 / 站点）在发布源（manifest 或 L0 静态档）时，对源文档的**响应体原始字节**计算 SHA-256，输出 **64 位小写十六进制**（`^[0-9a-f]{64}$`），随 `ppp://a?src=…&sha256=…` 一同发布（§3.8）；§3.10 只读源清单的 `sources[].sha256` 同口径。

- **「响应体原始字节」** = 该 URL 实际返回、**交给 JSON 解析器之前**的那份字节：`Content-Encoding` 解压之后的正文，**不做任何规范化**——不改键序、不重排空白、不做 Unicode 归一化、不重新序列化。发行方与校验方对同一 URL 取到同一份字节，比对才成立。
- **不是对 JSON 重序列化结果做哈希（禁止）**：解析后的 JSON 再序列化，其字节随键序、空白、数字格式、Unicode 转义、行尾等实现差异而变——同一份文档在不同工具下重序列化的结果不同，哈希**不可复现**，永远比不上。哈希对象只能是**线上实际返回的字节**，**禁止**以「解析 → 重序列化 → 哈希」代替。
- **输出小写、比对不区分大小写**：发布值一律小写十六进制；比对时按 §3.8 `sha-param` 口径接受 `^[0-9a-fA-F]{64}$` 的大写变体（仅参数格式层，不改变「输出必须小写」的发布要求）。

**抓取失败与哈希不符必须分开（前置三检，v0.7 新增）**

客户端 **必须** 在对响应体计算哈希**之前**依次确认下列三项（顺序固定，**禁止颠倒、禁止跳过**）：

1. **HTTP 状态为 2xx**；
2. **`content-type` 为 JSON 类**：`application/json`、`application/manifest+json`、`text/json`，或任何带 `+json` 后缀的类型；
3. **长度未超限**：响应体字节数未超过该类文档的既有上限（manifest / L0 静态档 / L1 模块，§6.1 步骤 1、§4.8、§2.7）；超限 **必须** 中止，**禁止** 截断后再算哈希。

- **任一不满足 → `UPSTREAM_ERROR`**（§3.7），错误 `detail` **必须** 给出**具体原因**（实际状态码 / 实际 `content-type` / 实际字节数与上限；不含响应体原文与凭据，§3.6.3 第 7 条）；**禁止** 进入哈希比对，**禁止** 返回 `SHA256_MISMATCH`。
- **理由**：断网、代理劫持、网关与 captive portal 拦截返回的往往是 HTML 错误页——那是**抓取失败**，不是**内容被篡改**。若把错误页字节直接拿去比对哈希，必然不一致，客户端就会报「哈希不符 / 内容被篡改」，把一次网络故障**误判成上游被篡改**（真机联调实测暴露的错误归因，v0.7 修订动机之一）。三检**通过**之后才进入下文「先算哈希」，此时比对不一致才是 `SHA256_MISMATCH`。
- 本条只作用于**携带 `sha256` 的源文档抓取**（导入与显式刷新链路）；**不改变** §5.3 插件抓取的既有错误码口径。

**校验方义务（顺序不可颠倒）**

拿到响应后 **必须** 按下列顺序执行，**顺序禁止颠倒**：

1. **先算哈希**：对响应体原始字节计算 SHA-256（经 §3.3 镜像回退命中的那条地址，同样按该地址的响应体计算）；
2. **比对**：与声明的 `sha256` 比对；
3. **再解析**：比对通过后才做 JSON 解析、形状判定与校验（§1.5 步骤 3、§2.7、§4）；
4. **再预览 / 安装**：再进入预览（§1.5 步骤 4）、用户显式确认与写入注册表（§1.5 步骤 5、§3.8 导入语义）。

- **不匹配 → 默认阻断（终止该条）**：不进入解析、**不发安装动作、不落盘**（不写入注册表、不写入缓存与存储命名空间），返回 **`SHA256_MISMATCH`**（§3.7），错误 `detail` 给出期望 / 实际哈希的前 16 位十六进制（不含内部 URL 与响应体原文，§3.6.3 第 7 条）。**这是默认处置**；用户主动的**显式确认覆盖**见下文专条（v0.7）。
- **禁止**先解析、先预览、先安装再回头补算哈希——被篡改的内容一旦进入解析或展示环节，校验就失去意义；**禁止**把校验失败的内容当作「已校验通过」缓存复用。
- 镜像回退（§3.3）只改变「取哪份字节」，**不豁免**校验：实际采用的那份响应体同样必须先算哈希。

**哈希不符的处置：默认阻断 + 显式确认可覆盖（Zang 裁定，v0.7）**

- **默认（v0.6 现状保留）**：不匹配 → **不自动安装、不落盘**（上文「默认阻断」照旧），返回 `SHA256_MISMATCH`。
- **覆盖（客户端 MAY 提供）**：客户端**可以**提供**显式确认覆盖**，且覆盖**必须**同时满足下列全部条件，缺任一项即为违规：
  1. 界面**必须**展示「**内容与发布时不一致**」，并给出两组哈希的**前 12 位**对比（期望值 vs 实际值）；
  2. 用户必须**逐条确认**后方可导入（批量 `ppp://a` 按源逐条，与 §3.8 规则 8 一致；**禁止**一键全选覆盖）；
  3. 覆盖事件 **必须** 记日志，日志**必须**含**两组哈希**、**时间**、**URL**；
  4. 覆盖后 **不得** 再自动重试校验（不得因刷新、重启或镜像回退而自动重比对、反复弹窗）；再次校验只能由用户重新发起。
- **禁止（MUST NOT）**：**禁止**静默忽略不匹配——无提示、无确认直接安装即违规；**禁止**把不匹配降为**仅警告**（降级为警告等同于放行，等于取消校验）。
- **理由**：上游**正常更新**与**真正篡改**在客户端**无法区分**——客户端手里只有字节与哈希，没有发行方的签名或发布时间线。一律硬拒会让「上游正常更新」直接把源变成**砸瓦**（已发布哈希全部失效、源再也装不上）；硬拒 + 可覆盖是唯一不把源变成砸瓦的出口。但覆盖必须是**用户主动、逐条、有痕迹**的，否则校验形同虚设——这正是「默认阻断」与「可覆盖」必须同时成立的原因。

**多 `src` 逐条独立**

`ppp://a` 携带多个 `src` 时，每条 `src` 的哈希校验 **独立执行、独立报告**：一条哈希不符 **只终止该条**，**不得**阻断其余条目（与 §3.8 规则 8 的批量语义一致，返回体仍按源逐条给出 `{src, ok, error?}`，整体 `ok` 仅当全部成功）。`sha256` 与 `src` 按出现顺序**就近配对**——每个 `sha256` 归属其前方最近的 `src`；未配到 `sha256` 的 `src` 视为发行方未提供哈希，按「未声明」处理并在预览中明示，**不得**当作校验通过。

**只有 `a` 形式与成人导入携带 `sha256`**

- `sha256` **只**是 `ppp://a?…`、成人导入 `ppp://x?src=…`（v0.8.1：校验与 `a` 形式完全一致）的参数（§3.8）与 §3.10 清单条目的字段。
- `ppp://i/<host>/<path>[?query]` 的 `?query` **全部属于源地址本身**（§3.8 `i` 形式规则 4）：实现 **禁止** 从 `ppp://i/…` 的 query 中提取 `sha256`（或任何协议元数据）——源地址自带的 `sha256=` 是它自己的 query 参数，不是发行方对本协议的声明，误提会把协议参数混进源地址（§3.8「明确否决（参数外挂）」）。需要携带哈希一律改用 `ppp://a?src=…&sha256=…`（成人源用 `ppp://x?src=…&sha256=…`）。

**错误码口径（Zang 仲裁结果，v0.6 定稿；v0.7 增补前置三检与覆盖处置）**

| 情形 | 错误码 |
| --- | --- |
| `sha256` 格式非法：非 64 位 hex / 空值（`sha256=`）/ 同一深链内互相矛盾的重复值 | `BAD_PARAM`（§3.7 既有码，不新增） |
| **抓取失败**：非 2xx / `content-type` 非 JSON 类 / 长度超限（前置三检任一不满足） | **`UPSTREAM_ERROR`**（§3.7，v0.7）：带具体原因，**禁止**进入哈希比对、**禁止**蹭入 `SHA256_MISMATCH` |
| 哈希不符：前置三检**通过**后，声明值 ≠ 响应体原始字节的 SHA-256 | **`SHA256_MISMATCH`**（§3.7，v0.6 新增稳定码，共 14 码；v0.7 起**默认阻断，可显式确认覆盖**） |

- **不复用 `UPSTREAM_CHANGED`**：那是「上游结构变了」（返回体不可解析、字段结构不符）；把哈希不符塞进去会让用户误判成结构问题、按「刷新文档」重试，而哈希不符真正需要的是发行方重新发布（更新 `sha256`）。两者 **禁止** 混用（v0.5 的复用口径已废止）。
- **不引入别名**：禁止返回 `HASH_MISMATCH` 等未在 §3.7 枚举的码（PPP-A-09）。

**发行侧硬约束：必须对不可变引用计算并发布哈希（v0.7 新增）**

- 发行方 **必须** 对**不可变引用**计算并发布 `sha256`——不可变引用指 git **`tag`** 或 **commit SHA**（如 `…/ppp_fanmingming@v1.2.3/dist/tv.json`、`…/@<40-hex>/…`）。
- 对**可变引用**（分支名，如 `@main`、`/main/`）发布哈希属**实现缺陷**：分支内容一变，线上字节即变，所有已发布哈希立即失效——客户端硬拒会使**全部已发布哈希失效、源直接变砸**（真机联调实测：`ppp_fanmingming/dist/tv.json` 由 CI 定期重生成，站点对 `@main` 算并存哈希，上游一更新即全失效）。处置：
  - 发行方 **应当** 改为对不可变引用发布哈希；确需对可变引用发布时，**必须** 在内容变更的同时重算并重发 `sha256`；
  - 客户端 **必须** 在错误提示中标注「**发布引用可变，哈希可能已过期**」，且 **不得** 将哈希过期视为**篡改证据**——**禁止**表述为「内容被篡改」「来源不可信」，**禁止**因此提高风险等级或直接拒绝导入。
- `sha256` **只** 保证「与**发布时**一致」，**不构成来源真实性 / 作者身份证明**：它不证明内容出自谁手、不证明发行方身份（**保留 v0.6 安全边界**，见下节；两节合并读：可变引用导致的**过期**与恶意发行方的**改写**，都不能仅凭 `sha256` 判定）。

**安全条款（诚实口径，禁止过度宣传）**

- 发行方 **可以** 声明 `sha256`，但**声明哈希不能代替签名**：本机制 **不提供** 发行方身份认证。
- 本机制防的是**传输篡改与意外变更**（CDN 脏缓存、中间设备改写、发布后内容被误改而哈希未跟上）；**不防恶意发行方**——他能同时改文档与哈希，校验照样通过。
- 因此 `sha256` 校验 **禁止** 在文档或 UI 中被表述为「防篡改保证」「来源可信」「已签名」；来源可信度仍由 §7.1 风险等级、§7.2 启用确认与 §7.4 隔离口径承担。

### 3.10 只读源清单（站点实现约定）

> **本章为站点实现约定，非协议强制项**：任何 PPP 实现 **无需** 提供或消费该清单即可符合本规范。站点 **可以** 发布这样一份清单供客户端一键发现与导入；一旦发布，形状与字段名 **必须** 与下述一致（**字段名一字不改**；未知字段按 §2.2 口径忽略并保留）。

```json
{
  "ppp": "0.8",
  "generatedAt": "2026-12-05T14:00:00.000Z",
  "sources": [
    { "peerId": null, "name": "哔哩哔哩", "protocol": "hpp",
      "url": "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json",
      "srcPpp": "0.2", "sha256": "<64hex|null>",
      "importUri": "ppp://a?src=…&sha256=…",
      "mature": false,
      "trustWeight": 0, "contentType": "vod",
      "homepage": "https://example.com/", "description": "…" }
  ]
}
```

| 字段 | 类型 | 必需 | 语义 |
| --- | --- | --- | --- |
| `ppp` | string | 是 | 清单遵循的 PPP 版本，当前 `0.8`（口径同 §0.2）。 |
| `generatedAt` | string (ISO 8601) | 是 | 生成时间，仅用于 UI 展示与缓存判断。 |
| `sources` | array | 是 | 源条目列表，字段见下。 |
| `sources[].peerId` | string \\| null | 是 | 目标源 `peerId`。**可以为 `null`**：L0 / HPP 文档需先拉取才知道 peer id（§1.5）。 |
| `sources[].name` | string | 是 | 展示名。 |
| `sources[].protocol` | `"hpp"` \\| `"ppp"` \\| `"ppp-static"` | 是 | 口径同 §2.3（未知值拒绝该条目，禁止强归 `hpp`）。 |
| `sources[].url` | string(绝对 `https:`) | 是 | 源地址（manifest 或 L0 静态档）。 |
| `sources[].srcPpp` | string \\| null | 是 | 源文档自身声明的 `ppp` / `pppVersion`；未拉取或无法确定为 `null`。 |
| `sources[].sha256` | 64hex \\| null | 是 | 源文档**响应体原始字节**的 SHA-256（§3.9）。`null` 语义见下。 |
| `sources[].importUri` | string | 是 | 可直接被客户端消费的导入深链（§3.8），构造规则见下。 |
| `sources[].mature` | boolean | 否（可选，v0.8 新增，缺省 `false`） | **成人内容标记（发行方自述）**：`true` ⇒ 该条 `importUri` **必须**为 `ppp://x?src=…[&sha256=…]`（§3.8 成人导入：authority 恰为 `x`、无 path、只有 query，**禁止** `mature=1` 查询参数，**禁止** `ppp://x/i/…` 与 `ppp://x/a?…`——v0.8.1 已删除），客户端按 `gray` 处理（§7.1）、成人开关未开 → `PEER_DISABLED`；**`false` / 缺失 MUST NOT 用于判定「非成人」**（实际判定以文档 `peer.mature` / `meta.mature` 为准）。**只能收紧、不能放宽**，且**不替代** §2.7 / §3.9 校验。 |
| `sources[].trustWeight` | integer | 是 | 发行方声明的相对信任权重，仅作排序提示；**不得**替代 §7.1 `riskLevel` 判定与 §7.2 启用确认。 |
| `sources[].contentType` | string | 是 | 开放短标签（`vod`/`comic`/`live`…），口径同 §2.3，仅用于 UI 分组提示。 |
| `sources[].description` | string | 是 | 源说明。 |
| `sources[].homepage` | string(绝对 `https:` URL) \| null | 否（可选，v0.7.1 新增，不强制） | 来源主页，口径同 §2.2 `homepage`：**仅**用于预览展示来源，**不得**作为可信依据；缺失 / 非法按忽略处理，**不构成违约**。 |

> **`homepage` 为 v0.7.1 新增的可选字段（不强制）**：缺失不构成违约；消费方按 §2.2 口径忽略并保留非法值，**仅**用于预览展示来源，**不得**作为可信依据。上表其余标「是」的字段名与语义一字不改。
>
> **`mature` 为 v0.8 新增的可选字段（不强制）**：缺省 `false`、缺失不构成违约；消费方按 §2.2 口径忽略未知值并保留。它是**发行方自述**——**只能收紧、不能放宽**：`true` 时 `importUri` **必须**是成人导入 `ppp://x?src=…`（§3.8），客户端按 `gray` 处理；`false` / 缺失 **不得**用于判定「非成人」，也 **不得**替代 §2.7 / §3.9 的校验。

**规则**

1. **`sha256` 为 `null` 不等于校验通过**：`null` 表示发行方 **未能计算**（抓取失败等）。消费方 **不得** 把 `null` 当作校验通过、**不得** 因此跳过校验直接安装；必须按「未声明哈希」处理（§3.9），并在预览中明示「该源未提供内容哈希」。
2. **`importUri` 必须可直接被客户端消费**（`i` / `a` 选择规则见 §3.8）：该条有 `sha256` → `ppp://a?src=…&sha256=…`；无（`null`）→ `ppp://i/<host>/<path>[?query]`；**（v0.8.1）该条 `mature: true` → 一律改用成人导入 `ppp://x?src=…[&src=…][&sha256=…][&label=…]`**（authority 恰为 `x`、无 path、只有 query，校验与 `ppp://a?…` 完全一致，见下规则 6）。**禁止**给出客户端无法识别的形式（已废除的 `ppp://add?…` 与 `ppp://import?url=…`，§3.8 废除记录；**含 `mature=1` 查询参数**，§3.2 否定条款）。
3. **只读、无鉴权、可跨域、短缓存**：清单必须以只读方式公开，不需要任何鉴权；响应 **必须** 带 `Access-Control-Allow-Origin: *` 与 `Cache-Control: public, max-age=60`。
4. **禁止隐私信息**：清单中 **禁止** 出现任何用户隐私——钱包地址、提交人、IP 等一律不得写入。
5. 清单本身经 https 获取（§7.5 出口策略）；`url` 与 `importUri` 同样受 §3.8 导入链路硬规定约束（整串 ≤ 4096、https-only、不带凭据、先预览再确认）。清单条目的哈希校验按 §3.9 执行，**`null` 不豁免**「未声明须明示」的义务。
6. **（v0.8.1）`mature: true` ⇒ `importUri` 必须是成人导入**：`ppp://x?src=…[&src=…][&sha256=…][&label=…]`（authority 恰为 `x`、**无 path（或仅 `/`）**、只有 query；校验与 `ppp://a?…` **完全一致**，故无哈希 / 单条也走这一形式）；**禁止** `mature=1` 查询参数（§3.2 否定条款、§3.8 废除记录），**禁止** `ppp://x/i/…` 与 `ppp://x/a?…`（v0.8.1 已删除，遇到一律 `BAD_PARAM`）。消费方看到 `mature: true` **必须**按成人内容（`gray`，§7.1）处理并在打开前提示；**成人开关未开 → `PEER_DISABLED`**。清单 `mature` 是**发行方自述**：**只能收紧不能放宽**，`false` / 缺失 **不得**用于判定「非成人」，也 **MUST NOT** 因此跳过 §2.7 / §3.9 校验。

---

## 4 L0 静态档规范

机读定义：`docs/schemas/ppp-static.schema.json`（draft 2020-12）。本章与 Schema 冲突时以本章为准并同步修订 Schema。

### 4.1 形态

L0 是 **单份 JSON 文档**，可直接托管在任意静态服务器（Gist、jsDelivr、对象存储、自建）。文档自带 `peer` 身份、条目、内联详情与播放地址。分页通过 `next` 指向下一份同构文档。

```json
{
  "ppp": "0.8",
  "peer": { "id": "my-shorts", "name": "我的短剧源", "contentType": "vod" },
  "categories": [{ "id": "all", "label": "全部" }],
  "items": [ /* 见 §4.3 */ ],
  "next": "https://cdn.example.com/ppp/page2.json"
}
```

### 4.2 顶层字段

| 字段 | 类型 | 必需 | 缺省 | 语义 |
| --- | --- | --- | --- | --- |
| `ppp` | string，`^0\.[0-9]+$` | 是 | — | 规范版本；主版本不匹配 → 拒绝。 |
| `peer` | object | 是 | — | `{id, name, contentType?, mature?, description?, homepage?}`；`id` 按 §3.3 归一化。 |
| `peer.mature` | boolean | 否 | `false` | `true` ⇒ `riskLevel='gray'`（§7.1）。**（v0.8 交叉引用）**与地址最外层前缀 `x/`（§3.1、§3.8）**取最严者**：`peer.mature=false` 但地址为 `ppp://x/…` ⇒ 仍按 `gray` 处理（**声明只能收紧**）；`peer.mature=true` ⇒ 即使地址不带 `x` 仍是 `gray`。**不带 `x` 不代表非成人**，判定仍以本字段 / `meta.mature` 为准。 |
| `peer.homepage` | string(绝对 `https:` URL) | 否 | — | 来源主页（v0.7.1 新增可选字段），口径同 §2.2 顶层 `homepage`：**仅**用于导入预览展示来源，**不得**作为可信依据；非 `https:` / 非法 URL 忽略并记日志，**不阻断**解析。 |
| `categories` | array | 否 | `[]` | `{id,label}`；缺省时 Runtime 合成单一「全部」分类。 |
| `items` | array | 是 | — | 条目列表；单份文档 **应当** ≤ 200 条，**禁止** 超过 500 条。 |
| `next` | string \| null | 否 | `null` | **对外可用**的下一份文档 URL（绝对地址或相对路径，按当前文档最终 URL 解析）；`null`/缺失 = 结束；**禁止** 把偏移量、页码等内部状态作为 `next` 对外暴露（PPP-S-02）。 |
| `mirrors` | string[](≤4) | 否 | `[]` | 同 §2.2：同一份静态档的镜像地址（绝对 `https:` URL、等价内容），供 §3.3 镜像回退；非法条目忽略并记日志，不阻断解析。 |
| `generatedAt` | string (ISO 8601) | 否 | — | 生成时间，仅用于 UI 展示与缓存判断。 |

### 4.3 条目与内联详情

| 字段 | 类型 | 必需 | 缺省 | 语义 |
| --- | --- | --- | --- | --- |
| `id` | string，禁止含空白 `/` `?` `#` | 是 | — | Peer 内唯一；直接用于 URN。 |
| `title` | string(1..200) | 是 | — | 标题。 |
| `type` | string，`^[a-z][a-z0-9-]{0,15}$` | 否 | `"short"` | 开放短标签，与 HPP 一致。 |
| `cover` | string \| object | 否 | — | 见 §4.4。 |
| `description` | string(≤2000) | 否 | — | 简介。 |
| `tags` | string[]（≤20） | 否 | `[]` | 标签。 |
| `score` | number(0..10) | 否 | — | 评分。 |
| `episodeCount` / `totalEpisodes` | integer(≥0) | 否 | — | 已更/总集数。 |
| `status` | `"ongoing"` \| `"finished"` | 否 | — | 连载状态。 |
| `stats` | object | 否 | — | `{plays,likes,favorites,comments}`，均为非负整数。 |
| `author` | object | 否 | — | `{id,name,avatar?,followers?}`。 |
| `entryEpisodeId` | string | 否 | 首集 `id` | 无 fragment 时的默认分集。 |
| `categoryIds` | string[] | 否 | `[]` | 归属分类，供 `catalog.list` 过滤。 |
| `playlists` | array(≥1) | 是 | — | 内联详情；结构同 §1.2 的 `Playlist`。 |

`Playlist`：`{id, kind?, label?, episodes[]}`，`kind` 缺省 `"main"`，本版 **仅允许** `"main"`；`episodes` 至少 1 条。

`Episode`：`{id, index, label?, title?, durationSec?, urls[]}`；`index` 从 1 连续递增；`label` 缺省为 `String(index)`；`urls` 至少 1 条且 **禁止** 超过 8 条。

`urls[]` 元素（即 Stream 的内联形式）：

| 字段 | 类型 | 必需 | 缺省 | 语义 |
| --- | --- | --- | --- | --- |
| `url` | string，`^https?://` | 是 | — | 播放地址；`http` 仅在显式 `allowHttp` 下可用（§7.5）。 |
| `kind` | `"media"` | 否 | `"media"` | 固定值；出现其他值 Runtime 必须忽略该条。 |
| `format` | string | 否 | `"hls"` | 开放短标签：`hls`/`mp4`/`dash`；未知值保留但不默认选中。 |
| `codec` | `"h264"` \| `"hevc"` | 否 | `"h264"` | 编码。 |
| `label` | string(≤40) | 否 | — | 线路名（如「线路2(HEVC)」）。 |
| `headers` | object<string,string> | 否 | `{}` | 播放该地址时必须附带的请求头（如 `Referer`）。 |

### 4.4 封面双形态

`cover` 允许两种形态，Runtime **必须** 都支持：

1. **字符串**：`"https://cdn.example.com/a.jpg"` —— 直接加载。
2. **资源对象**：`{ "url": "...", "transform": { "type": "aes-cbc", "key": "<base64>", "iv": "<base64>", "padding": "pkcs7" } }` —— 与 HPP `cover` 完全同构。

约束：

- `transform.key` / `transform.iv` 是 **UTF-8 字节的 Base64**，不是十六进制。AES-CBC 的 IV 长度必须 16 字节；`key` 长度必须为 16/24/32 字节。
- `transform.padding` 本版仅允许 `"pkcs7"`。
- Runtime **必须** 解密后再交给图像栈；**禁止** 把密文直接当图片渲染（会产生破图或信息泄露）。
- 解密失败（key 长度非法、填充错误、网络失败）**必须** 显示占位图并记录错误，**禁止** 静默重试超过 1 次。
- Runtime **必须** 限制解密后图像尺寸（建议 ≤ 4096×4096）与字节数（≤ 8 MB），防止解压炸弹。

### 4.5 分页（`next`）

- `next` 是字符串时，**必须** 是**对外可用的下一份文档 URL**：按当前文档的 **最终 URL** 解析相对路径得到绝对地址；`null` 或缺失表示结束。
- Runtime **必须** 原样使用 `next`，**禁止** 改写、拼接、去参数、缓存成页码，**禁止** 把偏移量、页码、条数等内部状态暴露为 `next`（PPP-S-02）。
- 翻页结果 **必须** 按 `item.id` 去重（同页内重复为非法，跨页重复 **应当** 跳过并在诊断中记录）。
- 单次会话 **硬上限**：最多跟随 **50 页**、累计加载条目最多 **5000 条**；任一触顶 **必须** 停止并提示「目录过深」（PPP-S-16）。
- `next` 指向非同源主机时 **可以** 允许，但 **必须** 按 §7.5 出口策略校验（HTTPS、非回环/内网/链路本地/单标签主机）。

### 4.6 本地搜索语义

L0 没有远程搜索端点，Runtime **必须** 在已加载条目上做本地匹配：

- 匹配字段：`title`、`tags[]`、`author.name`、`description`。
- 匹配方式：Unicode 大小写不敏感的子串匹配；查询 **必须** trim；空查询返回空结果。
- 排序：`title` 命中优先于 `tags`，其次按 `score` 降序、`id` 升序稳定排序。
- 结果 `next` **必须** 为 `null`（本地搜索不分页），UI **必须** 标注「本地搜索」。
- 本地搜索 **必须** 只覆盖已加载部分（≤50 页 / ≤5000 条，PPP-S-16）；UI **必须** 明确声明「仅覆盖已加载部分」，**禁止** 暗示覆盖全量目录（PPP-S-17）。

### 4.7 Runtime 对 L0 的合成规则

| 能力 | 行为 |
| --- | --- |
| `catalog.getCategories` | 返回文档 `categories`；缺失时返回 `[{id:"all",label:"全部"}]`。 |
| `catalog.list` | 按 `categoryIds` 过滤；`categoryId` 缺失或 `all` 返回全部；`sort` 仅支持 `latest`（按文档顺序），其他值 → `UNSUPPORTED`。 |
| `home.getSections` | 合成单分区 `{id:"latest", title: peer.name, layout:"row", items, more: next !== null}`。 |
| `feed.list` | 等价于 `catalog.list({categoryId:"all"})`。 |
| `media.getDetail` | 返回条目本身（已含 `playlists`）。 |
| `media.resolvePlayback` | 在该分集的 `urls` 上按 `codecs` 偏好排序后返回 `{streams, durationSec?}`；**不发起任何网络请求**。 |
| `comments.list` | `UNSUPPORTED`。 |

### 4.8 L0 限制

- **禁止** 在 L0 中出现任何可执行内容（`<script>`、JS 表达式、模板）；Runtime 只按 JSON 解析，且 **必须** 以 `JSON.parse` 严格解析，禁止 `eval`/`Function`。
- 单份文档 **禁止** 超过 1 MB；超过则拒绝并提示拆分。
- L0 **禁止** 声明 `headers` 之外的可执行能力（如自定义请求、签名算法）；需要这些能力必须升级为 L1。

---

## 5 L1 桥接规范

### 5.1 模块形态

- L1 是 **单文件 ES 模块**，零 `import`（含动态 `import()`）。出现任何 `import` **必须** 拒绝加载。
- 导出两个符号：
  - `export const meta = {...}`
  - `export default hg => ({ endpoints, home, feed, catalog, search, media, comments })`
- 工厂函数 **必须** 被调用一次并缓存结果；同一模块实例在 Runtime 生命周期内 **应当** 复用，以保留插件内部闭包状态（如线路缓存引用）。
- 工厂返回对象中的能力 **可以** 缺失；缺失等同 `UNSUPPORTED`。
- 工厂 **可以** 抛错；抛错时该 Peer 进入不可用状态，`UPSTREAM_CHANGED`。

### 5.2 `meta` 字段

| 字段 | 类型 | 必需 | 语义 |
| --- | --- | --- | --- |
| `id` | string | 是 | 唯一 ID；与清单 `id` 不一致时以本字段为准并告警。 |
| `name` | string | 是 | 展示名。 |
| `version` | string | 是 | 语义化版本；与清单 `version` 不一致 **必须** 该条**导入失败**（PPP-M-07）。 |
| `protocol` | number | 否（缺失视为 `1`） | 本版仅接受 `1`：缺失 **视为 1** 并记 `warn`；存在且 ≠1 → `UNSUPPORTED`（PPP-H-17）。 |
| `kind` | string | 否 | 本版仅 `"source"`；其他值 **可以** 加载但 UI 应标注非内容源。 |
| `mature` | boolean | 否 | 成人内容标记；`true` ⇒ `riskLevel='gray'`（§7.1）。缺省 `false`。**（v0.8 交叉引用）**与地址最外层前缀 `x/`（§3.1、§3.8）**取最严者**：`meta.mature=false` 但地址为 `ppp://x/…` ⇒ 仍按 `gray`（**声明只能收紧**）；**不带 `x` 不代表非成人**，判定仍以本字段 / `peer.mature` 为准。 |
| `defaultHeaders` | object<string,string> | 否 | 每个请求都必须合并的请求头（§5.13）。 |
| `description` | string | 否 | 说明。 |
| `viewTtlSec` | number \| object | 否 | 可选兼容扩展（v0.2.1 正式采纳）：缓存 TTL 上限（§6.4），`0` 表示不缓存；HPP 宿主忽略未知字段，故为兼容扩展。 |

### 5.3 `hg.http.fetch` 契约

签名：`hg.http.fetch(req) => Promise<{ok, status, url, data}>`。`req` 字段：

| 字段 | 类型 | 必需 | 缺省 | 宿主必须实现的行为 |
| --- | --- | --- | --- | --- |
| `url` | string | 是 | — | 绝对 HTTPS（`http` 仅在显式 `allowHttp`）。宿主 **必须** 在代理改写 **之前** 按 §7.5 校验并拒绝 `file:`/`data:`/`javascript:`/`ppp:`、userinfo、回环/内网/链路本地/单标签主机（含整数与十六进制字面量 IP），重定向后对最终 URL 重校验，违反抛确定性错误码（§7.5）。 |
| `method` | string | 否 | `GET` | 大写化；非 GET 时允许 `body`。 |
| `query` | object | 否 | — | 宿主负责百分号编码并合并进 URL；已存在的同名参数由 `query` 覆盖。值为 `null`/`undefined` 的键 **必须** 丢弃。 |
| `headers` | object | 否 | — | 与 `meta.defaultHeaders`、Runtime 头合并，优先级见 §5.13。 |
| `body` | `{json: any}` | 否 | — | 宿主序列化为 JSON 并设 `Content-Type: application/json`；`GET` 请求带 `body` → `INVALID_ARGUMENT`。 |
| `signal` | AbortSignal | 否 | — | **必须** 原样绑定到底层请求；abort 时 reject `CANCELLED`。 |
| `responseType` | `"json"` \| `"text"` | 否 | `"json"` | `json` 时 `data` 为解析后的值；解析失败 → `UPSTREAM_CHANGED`。`text` 时 `data` 为字符串。 |
| `timeoutMs` | number | 否 | 15000 | 单请求预算。宿主 **必须** 取 `min(timeoutMs, deadline 剩余, 全局上限)`；≤0 时立即 reject `TIMEOUT`。 |
| `retry` | number | 否 | 0 | 宿主级重试次数，**只** 对网络错误与 5xx 生效；**禁止** 对 4xx、`CANCELLED`、`TIMEOUT` 重试。 |
| `maxBytes` | number | 否 | 8 MB | 响应体上限；超出 **必须** 中止并 reject `UPSTREAM_CHANGED`（不得静默截断）。 |
| `credentials` | `"omit"` \| `"same-origin"` \| `"include"` | 否 | `"omit"` | 缺省不带凭据；插件显式请求才允许。 |
| `redirect` | `"follow"` \| `"manual"` \| `"error"` | 否 | `"follow"` | `manual` 时 3xx 不跟随，返回 `ok:false` 与原 URL。 |

响应对象：

| 字段 | 类型 | 语义 |
| --- | --- | --- |
| `ok` | boolean | `status` 在 200..299 内。 |
| `status` | number | HTTP 状态码。 |
| `url` | string | **最终 URL**（跟随重定向后的地址）；`redirect:'manual'` 时为请求 URL。插件依赖它做同源校验。 |
| `data` | any | 按 `responseType` 解析后的值。 |

实现约束：

- 宿主 **禁止** 在 `ok:false` 时抛异常；**必须** 正常返回，由插件决定映射（真实插件把 401/404/429 映射为 `AUTH_REQUIRED`/`NOT_FOUND`/`RATE_LIMITED`）。
- 宿主 **禁止** 自动重试非幂等请求（`POST`），即使 `retry > 0`。
- 宿主 **必须** 在响应体解码失败时给出 `UPSTREAM_CHANGED`，而不是 `NETWORK`。
- 上述字段集合是真实插件的实测使用面：`responseType`、`timeoutMs`、`retry`、`maxBytes`、`credentials`、`redirect`、`body.json`、`query` 均出现在基线源码中，桥接层 **禁止** 只实现 `{url,method,query,body,headers,signal}` 六个字段。

### 5.4 `hg.storage`

| 方法 | 签名 | 语义 |
| --- | --- | --- |
| `get` | `(key) => Promise<any \| undefined>` | 返回 **已反序列化** 的值（真实插件直接当数组/对象用）；缺失或过期返回 `undefined`。 |
| `set` | `(key, value, opts?) => Promise<void>` | `opts.ttlSec` 为秒；缺省表示不过期。`value` **必须** 可 JSON 序列化。 |
| `remove` | `(key) => Promise<void>` | 删除。 |

- 命名空间 **必须** 为 `peer:<peerId>:<key>`，不同 Peer 之间 **禁止** 互相读写。
- 单键上限 256 KB，单 Peer 总上限 2 MB；超出 **必须** reject，**禁止** 静默丢弃。
- `ttlSec` 由宿主执行；过期条目在 `get` 时 **必须** 返回 `undefined`，并 **可以** 惰性清理。
- 存储 **禁止** 跨设备同步，**禁止** 存放凭据明文。

### 5.5 `hg.codec`

| 方法 | 签名 | 语义 |
| --- | --- | --- |
| `utf8Encode` | `(s: string) => Uint8Array` | UTF-8 编码。 |
| `base64Encode` | `(v: Uint8Array \| ArrayBuffer \| string) => string` | 字节 → 标准 Base64（带 `=` 填充）；字符串入参按 UTF-8 编码后转 Base64。**禁止** 输出 URL-safe 变体。 |

真实插件用它构造封面变换的 `key`/`iv`：`base64Encode(utf8Encode('f5d965df75336270'))`。宿主实现 **必须** 与之逐字节等价，否则封面全部解不开。

### 5.6 `hg.endpoint`

`hg.endpoint.current` 为 `{id, url, label} | null`。

- Runtime **必须** 在每次调用前设置该值：优先用户选定线路，其次 `endpoints.list` 的第一条；列表为空时 **必须** 允许为 `null`（真实插件用 `hg.endpoint.current ? ... : MAIN` 兜底，模拟宿主默认即 `null`）。
- **禁止** 在调用进行中改动 `current`；线路切换 **必须** 在下一次调用生效。
- `url` **必须** 是绝对 HTTPS 地址，且已在注册时通过同源/域名校验。

### 5.7 `hg.PluginError`

- 必须是 **可 `new` 的类**，实例含 `code: string` 与 `message: string`，并 `extends Error`。
- Runtime **禁止** 依赖 `instanceof` 判定（跨 realm 会失效），**必须** 读取 `err.code`。
- 未提供构造器或抛普通 `Error` 时，Runtime **必须** 归一化为 `UPSTREAM_ERROR` 并保留 `message`。

### 5.8 调用签名与预算

所有能力函数为 `fn(params, ctx)`，`ctx = { requestId, deadline: number | null, signal }`。

- `deadline` 是 **绝对时间戳**；`null` 表示无预算限制（仅在测试/预取场景由 Runtime 显式传入）。
- Runtime **禁止** 用 `Promise.race` 包裹插件调用作为主要超时手段；**必须** 下发 `deadline`，并在 `deadline + 500ms` 处 abort `signal` 兜底。
- 插件内部会按 `deadline` 缩短每次 `timeoutMs`（真实实现：`min(maximum, deadline - now)`），桥接层 **必须** 让 `ctx.deadline` 与宿主计时器使用同一时钟源（`Date.now()`）。
- 能力函数 **可以** 同步返回非 Promise 值（真实实现 `catalog.getCategories()` 无参且同步返回数组）。Runtime **必须** `await` 兼容两者，**禁止** 假定返回 Promise 才能 `.then`。
- 能力函数 **可以** 不使用 `ctx`；Runtime **禁止** 因未使用 `ctx` 而判定插件不合规。

### 5.9 7 能力映射表

| 能力 | 方法 | 入参 | 返回 | Runtime 归一化 |
| --- | --- | --- | --- | --- |
| `endpoints` | `list` | `{refresh?: boolean}` | `Endpoint[]`（**裸数组**） | 直接映射，**不套 `Page`**；空数组视为无线路。 |
| `home` | `getSections` | `{}` | `{items: Section[], next: null}` | 透传；`next` 必须为 `null`。 |
| `home` | `listSection` | `{sectionId: string, cursor?: string}` | `Page<Item>` | 透传；未知 `sectionId` → `NOT_FOUND`。 |
| `feed` | `list` | `{cursor?: string}` | `Page<Item>` | 透传；可缺 `entryEpisodeId`。 |
| `catalog` | `getCategories` | `{}`（可被忽略） | `{id,label,sorts?:{id,label}[]}[]` | 裸数组，**不套 `Page`**。 |
| `catalog` | `list` | `{categoryId?: string, sort?: string, cursor?: string}` | `Page<Item>` | 透传；`total` 可选。 |
| `search` | `search` | `{query: string, cursor?: string}` | `Page<Item>` | 透传；空查询插件可返回空页。 |
| `media` | `getDetail` | `{id: string}` | `Detail` | 校验 `playlists` 非空。 |
| `media` | `resolvePlayback` | `{mediaId: string, episodeId: string, codecs?: string[]}` | `{streams: Stream[], durationSec?: number}` | 必须 `streams.length ≥ 1`，否则 `UPSTREAM_CHANGED`。 |
| `comments` | `list` | `{target:{kind:'media', mediaId: string, episodeId?: string}, cursor?: string}` | `Page<Comment>` | 透传。 |

补充约束：

- `endpoints.list`、`catalog.getCategories` 返回 **裸数组**，不是 `Page`；Runtime **禁止** 对其做 `items/next` 解包，否则会得到空列表。
- 游标 **必须** 原样透传：Runtime **禁止** 解析、校验、重置或把 `null` 改成 `undefined`。
- 真实实现中非法游标会被插件静默回退到第 1 页；Runtime **禁止** 抢先校验游标，否则会改变该行为并造成重复页。
- `refresh:true` 只由用户显式「刷新线路」触发；Runtime **禁止** 在常规调用中传 `refresh`。

### 5.10 `Item` 字段映射

| View 字段 | HPP 字段 | 类型 | 必需 | 备注 |
| --- | --- | --- | --- | --- |
| `id` | `id` | string | 是 | 保持字符串，**禁止** 转数字后再回写。 |
| `title` | `title` | string | 是 | 插件已提供兜底。 |
| `type` | `type` | string | 是 | 开放标签（`short` 等），**禁止** 用枚举校验。 |
| `cover` | `cover` | `{url, transform?}` | 否 | 无封面时省略，UI 用占位图。 |
| `description` | `description` | string | 否 | — |
| `tags` | `tags` | string[] | 否 | 插件截断到 20 个。 |
| `score` | `score` | number(0..10) | 否 | — |
| `episodeCount` | `episodeCount` | integer | 否 | 已更新集数。 |
| `totalEpisodes` | `totalEpisodes` | integer | 否 | 总集数。 |
| `status` | `status` | `ongoing`\|`finished` | 否 | — |
| `stats` | `stats` | `{plays,likes,favorites,comments}` | 否 | 各键可选。 |
| `author` | `author` | `{id,name,avatar?,followers?}` | 否 | `avatar` 同样是资源对象。 |
| `entryEpisodeId` | `entryEpisodeId` | string | 否 | `feed` 强制提供 `'1'`；缺失时 Runtime 取首集。 |

`Detail` 在 `Item` 之上追加：

| 字段 | 类型 | 必需 | 备注 |
| --- | --- | --- | --- |
| `playlists` | `Playlist[]` | 是 | 至少 1 个；当前实现只有 `{id:'main', kind:'main'}`。 |
| `interaction` | `{liked?: boolean, favorited?: boolean}` | 否 | 用户互动状态；**必须** 透传，供 UI 显示已赞/已藏。 |
| `publishedAt` | number（epoch ms） | 否 | 上游 `created_at` 解析失败时省略。 |
| `year` | number | 否 | 由 `publishedAt` 推导。 |

`Playlist` / `Episode`：

| 类型 | 字段 | 必需 | 备注 |
| --- | --- | --- | --- |
| `Playlist` | `id`, `kind`, `label`, `episodes` | `id`/`episodes` 必需 | `kind` 本版恒为 `main`。 |
| `Episode` | `id`, `index`, `label` | 是 | `id` 是字符串（如 `"1"`），**禁止** 当作数组下标。 |
| `Episode` | `title?`, `durationSec?` | 否 | `durationSec` 单位秒。 |
| `Episode` | `episodeNumber?` | 否 | PPP 扩展：保留插件给出的原始集号（可能与 `index` 不同，例如缺集时）。 |
| `Comment` | `id`, `author.name`, `text` | 是 | 空正文/空回复由插件过滤。 |
| `Comment` | `likes?`, `liked?`, `replyCount?`, `pinned?`, `region?`, `replies?` | 否 | `replies` 最多 3 条。 |

Runtime **必须** 保留未知字段（向前兼容），但 UI **禁止** 依赖未知字段。

### 5.11 `Stream` 字段映射与 codecs

| View 字段 | HPP 字段 | 必需 | 备注 |
| --- | --- | --- | --- |
| `url` | `url` | 是 | 绝对 HTTPS。 |
| `kind` | `kind` | 是 | 恒为 `'media'`。 |
| `format` | `format` | 是 | 开放标签；本版真实值为 `'hls'`。 |
| `codec` | `codec` | 是 | `'h264'` \| `'hevc'`；未来可扩展。 |
| `label` | `label` | 是 | 如 `'标准'` / `'HEVC'`。 |

`codecs` 偏好：

- Runtime **必须** 把用户/播放器偏好数组原样作为 `params.codecs` 传入，**禁止** 过滤、去重、排序或补默认值。
- 插件按数组顺序对候选排序，未列出的编码排在最后；空数组/缺失表示保持上游顺序（真实实现为 `h264` 在前、`hevc` 在后）。
- Runtime **禁止** 在拿到 `streams` 后再次按 `codecs` 重排；**禁止** 丢弃未被偏好的候选。
- 播放器选流 **应当** 取 `streams[0]`，失败时按顺序回退到后续候选（同一次 `resolve` 内，不重新请求）。

### 5.12 错误码映射与重试语义

基线源码实际会抛出：`INVALID_ARGUMENT`、`UNSUPPORTED`、`NOT_FOUND`、`UPSTREAM_CHANGED`、`CANCELLED`、`TIMEOUT`、`AUTH_REQUIRED`、`AUTH_EXPIRED`、`RATE_LIMITED`、`UPSTREAM_ERROR`、`NETWORK`、`CONTENT_LOCKED`（后六个由 HTTP 状态或上游业务码映射而来，`sim.test.mjs` 逐条断言其必须原样传播）。

| `err.code` | Runtime 分类 | 可重试（同 Peer） | 可换 Peer（仅列表类） | 计入熔断 |
| --- | --- | --- | --- | --- |
| `CANCELLED` | 控制信号 | 否 | **否**（终止整次调用） | 否 |
| `TIMEOUT` | 控制信号 | 否 | 是（仅 home/feed/catalog/search，且总预算仍有余） | 是 |
| `INVALID_ARGUMENT` | 调用方错误 | 否 | 否 | 否 |
| `NOT_FOUND` | 业务结果 | 否 | 是 | 否 |
| `UNSUPPORTED` | 能力缺失 | 否 | 是 | 否 |
| `AUTH_REQUIRED` / `AUTH_EXPIRED` | 鉴权 | 否 | 否（可切线路） | 否 |
| `CONTENT_LOCKED` | 业务结果 | 否 | 否 | 否 |
| `RATE_LIMITED` | 限流 | 否（冷却后） | 是 | 是 |
| `NETWORK` | 传输 | 是（≤1） | 是 | 是 |
| `UPSTREAM_ERROR` | 上游 | 是（≤1） | 是 | 是 |
| `UPSTREAM_CHANGED` | 上游结构变化 | 否 | 是 | 是 |
| 未知码 | 按 `UPSTREAM_ERROR` 处理，**保留原码** | 是（≤1） | 是 | 是 |

硬规则：

1. `CANCELLED` **必须** 立即终止整次调用并原样上抛；Runtime 和 UI **禁止** 把它显示为错误，**禁止** 换 Peer。
2. `TIMEOUT` 在 `media.getDetail` / `media.resolvePlayback` / `comments.list` 中 **必须** 原样上抛，**禁止** 换 Peer。
3. 列表类能力在多 Peer 调度时，若某 Peer `TIMEOUT` 而总预算仍有余，**可以** 尝试下一 Peer；但若全部失败，**必须** 上抛 `TIMEOUT`（不得降级为 `UPSTREAM_ERROR`）。
4. 插件自身已在 `apiGet` 上使用 `retry:1`；Runtime **禁止** 对同一请求再叠加超过 1 次重试，避免请求放大。
5. `INVALID_ARGUMENT` 与 `NOT_FOUND` **禁止** 计入熔断，否则用户输错一次就会拖垮整个源。

### 5.13 `defaultHeaders` 合并

合并优先级（后者覆盖前者，键名大小写不敏感）：

```
Runtime 基础头（Accept、Accept-Language）
  < meta.defaultHeaders
  < 能力函数内的 req.headers
  < 播放器显式注入头（仅 L0 的 urls[].headers）
```

- `meta.defaultHeaders` **必须** 应用到 **每一次** `hg.http.fetch`，包括 `responseType:'text'` 的页面抓取与探测请求。
- Runtime **禁止** 覆盖插件显式设置的 `Referer` / `User-Agent` / `Cookie`。
- Runtime **必须** 禁止插件设置受限头：`Host`、`Content-Length`、`Connection`、`Cookie`（仅允许插件读，不允许跨域写）。
- L0 的 `urls[].headers` **仅** 作用于该条播放地址的请求，**禁止** 泄漏到目录请求。

### 5.14 线路（endpoint）

- 若插件实现 `endpoints.list`，Runtime **必须** 在加载后调用一次（带 `refresh:false`，允许命中插件缓存），并把结果作为该 Peer 的线路表。
- `endpoints.list` 返回空数组时，Runtime **必须** 使用 `hg.endpoint.current=null`，由插件内置兜底；**禁止** 因此判定 Peer 不可用（验收用例 9）。
- 用户切换线路 **必须** 持久化到 `peer:<peerId>:route`，并在下次调用生效；切换后 **必须** 清空该 Peer 的视图缓存。
- 线路健康与 Peer 熔断分开计数：线路失败 **可以** 自动回落到第一条可用线路，但不得因此停用整个 Peer。

---

## 6 Runtime 规范

### 6.1 加载流程

1. **取文档**：按 URL 拉取（主地址失败按 §3.3 的**镜像回退**逐条重试，`mirrors`），`redirect:'follow'`，上限 1 MB（manifest）/ 4 MB（L1 模块），`timeoutMs=10000`。
2. **形状判定**：manifest / L0 静态档（§1.5）。
3. **清单校验**：JSON Schema + §2.7 语义校验。
4. **条目预检**：`protocol` 受支持（合法值 `hpp`/`ppp`/`ppp-static`；其中 `protocol:"ppp"` 本版**识别并保留**，但**无对应模块格式**，故不进入步骤 5，加载时以 **`UNSUPPORTED`** 失败，见 §2.3）、`url` 可解析、`peerId` 合法且不冲突、`riskLevel` 允许（`forbidden` 直接拒绝）。
5. **L1 加载**：在 §7.4 规定的 L2 隔离环境内以 ES 模块加载；禁止 `import`；超时 5s；`meta` 校验（`protocol` 缺失⇒1+记 warn、存在且 ≠1 → `UNSUPPORTED`；id/version 与清单一致，`meta.version` 不一致 → 该条导入失败）。
6. **工厂调用**：`factory(hg)`，超时 5s；返回值必须是对象；缓存。
7. **线路预热**：异步调用 `endpoints.list({refresh:false})`，失败不阻塞（熔断计数 +1 视错误分类）。
8. **登记**：写入注册表，记录来源 URL、内容哈希（SHA-256，口径见 §3.9：响应体原始字节）、导入时间、`riskLevel`。

任何一步失败 **必须** 整体回滚，**禁止** 留下半注册状态。

### 6.2 调度矩阵

| 能力 | 跨 Peer 降级 | 换线路 | 缓存 | 备注 |
| --- | --- | --- | --- | --- |
| `home.getSections` / `listSection` | 允许 | 允许 | 允许（≤60s） | 按 `priority` 降序尝试。 |
| `feed.list` | 允许 | 允许 | 允许（≤60s） | — |
| `catalog.getCategories` | 允许 | 允许 | 允许（≤600s） | 分类通常静态。 |
| `catalog.list` | 允许 | 允许 | 允许（≤60s） | — |
| `search.search` | 允许 | 允许 | **禁止**缓存（查询隐私） | 仅内存去重 5s。 |
| `media.getDetail` | **禁止** | 允许 | 允许（≤300s） | `id` 为 Peer 局部 ID。 |
| `media.resolvePlayback` | **禁止** | 允许 | **禁止** | 仅同 episode 去重 ≤30s（§6.4）。 |
| `comments.list` | **禁止** | 允许 | 允许（≤60s） | `mediaId` 为 Peer 局部 ID。 |
| `endpoints.list` | **禁止** | — | 由插件自管 | 只在该 Peer 内调用。 |

- 跨 Peer 降级 **必须** 按 `enabled` 过滤、按 `priority` 降序、跳过熔断打开与 `forbidden` 的 Peer。
- 跨 Peer 降级 **必须** 在 UI 上可见（「已切换到 <Peer 名>」），**禁止** 静默换源。
- `media` 类能力的失败 **禁止** 触发任何其他 Peer 的请求。

### 6.3 熔断

| 参数 | 默认 | 说明 |
| --- | --- | --- |
| 失败阈值 | 5 | 连续「可归因」失败次数（§5.12 中「计入熔断」为是的错误）。 |
| 打开冷却 | 60s | 打开后拒绝新请求的时长（R1：以原始需求文档为准；原 30s 作废）。 |
| 半开探测 | 1 次试探 | 冷却结束后放行 1 个请求（1 个并发探测）。 |
| 半开成功 | 关闭并清零 | — |
| 半开失败 | 重新打开，冷却 ×2 | 上限 600s（原 300s 作废）。 |
| 计数窗口 | 连续计数 | 任一次成功即清零。 |

- 熔断打开期间，该 Peer 在调度矩阵中被跳过；若某能力所有 Peer 均打开，**必须** 返回 `UPSTREAM_ERROR` 并提示「稍后重试」，**禁止** 返回空列表。
- 熔断状态 **必须** 按 `(peerId, capability)` 分桶；`media` 与列表能力互不影响。
- `CANCELLED` **禁止** 影响熔断状态；`TIMEOUT` **必须** 计入。

### 6.4 缓存

**允许缓存的只有归一化视图**，且 **必须** 满足：

```
declaredTTL  = min(清单条目 viewTtlSec?, meta.viewTtlSec?)   ; 任一声明为 0 ⇒ 不缓存
effectiveTTL = min(runtimeDefault[cap], declaredTTL?)
```

- 自声明 TTL 有两个来源：清单条目 `viewTtlSec`（§2.3）与模块 `meta.viewTtlSec`（§5.2），均为**可选兼容扩展**（v0.2.1 正式采纳；HPP 宿主忽略未知字段），取两者较小者。未声明时 **必须** 使用 Runtime 默认值：home/feed/catalog.list **60s**、categories **600s**、detail **300s**、comments 60s。Runtime 实际 TTL **不得长于** 声明值与默认值中的较小者；声明值 `0` **表示不缓存**（跳过读写）。
- Runtime **禁止** 在插件已用 `hg.storage` 缓存同类数据时设置更长的 TTL。若无法判定，取更短者。
- **`media.resolvePlayback` 结果禁止落 Runtime 缓存**（地址有时效、可能带签名）。
- 允许的例外：同 `(peerId, itemId, episodeId, codecs.join(','))` 的 **进行中请求合并** 与 **≤30s 的结果去重**。超过 30s **必须** 重新解析。
- 缓存键：`view:<peerId>:<capability>:<sha256(canonicalJson(params))>`；`params` 不含 `signal`，`cursor` 参与哈希且 **必须** 原样保存。
- 以下事件 **必须** 清空对应范围：
  - 线路切换 → 该 Peer 全部视图缓存；
  - 清单刷新/版本更新 → 该 Peer 全部缓存；
  - 用户手动刷新 → 该能力缓存；
  - 熔断打开 → 不主动清空（保留旧数据供降级展示），但 **禁止** 在熔断期间写入新缓存。
- 离线降级：请求失败且存在未过期缓存时，**可以** 返回缓存并标注「离线数据」；`media` 类 **禁止** 使用过期地址降级。

### 6.5 超时与 deadline

| 能力 | 默认预算 | 清单可覆盖 |
| --- | --- | --- |
| `endpoints.list` | 10000ms | 否 |
| `home.getSections` / `listSection` | 8000ms | 否 |
| `feed.list` / `catalog.*` / `search.search` | 8000ms | 否 |
| `media.getDetail` | 8000ms | `timeout.detail` |
| `media.resolvePlayback` | 5000ms | `timeout.media` |
| `comments.list` | 8000ms | 否 |
| 模块加载 / 工厂调用 | 5000ms | 否 |

- Runtime **必须** 传 `ctx.deadline = now + budget`（绝对时间戳）。
- Runtime **必须** 在 `deadline` 到达时 abort `ctx.signal`；若插件未响应，在 `deadline + 500ms` 处按 `TIMEOUT` 收敛。
- 外层硬超时 **禁止** 吞掉插件已抛出的 `TIMEOUT` / `CANCELLED`；两者 **必须** 原样上抛（验收用例 10）。
- 预算 **必须** 覆盖一次调用内的所有串行请求（插件的每次 `fetch` 共享同一 deadline）；Runtime **禁止** 为每次 `fetch` 重置预算。

### 6.6 并发与取消

- 每 Peer 在途请求上限 4（含插件内部并发），全局上限 12；超出 **必须** 排队，队列等待计入 deadline。
- 同一 `(peerId, capability, params)` 的重复请求 **必须** 合并（single-flight）。
- 页面离开/用户返回 **必须** abort 所有在途 `signal`；abort 后 **禁止** 写入缓存。
- 取消 **禁止** 计入失败统计与熔断。

### 6.7 归一化校验

Runtime 在把插件输出交给 UI 前 **必须**：

1. 丢弃缺少 `id` 或 `id` 非字符串的条目；
2. 对同一 `Page.items` 内的重复 `id` 只保留第一条；
3. 截断单页 `items` 到 100 条（与插件行为一致，防止异常源拖垮渲染）；
4. 对 `Detail.playlists` 为空、`streams` 为空的响应按 `UPSTREAM_CHANGED` 处理；
5. 把 `next` 原样保留（字符串或 `null`），**禁止** 把 `''`、`undefined` 归一化为别的东西——空字符串视为非法游标并终止分页。注意 `next` 的双重语义：L0 中是「下一页文档 URL」（Runtime 负责解析并抓取），L1 中是「插件不透明游标」（Runtime 原样回传，**禁止** 当 URL 抓取）；两者 **禁止** 混用（PPP-R-15）；
6. 保留未知字段，不报错。

### 6.8 线路切换

- 线路表来源：`endpoints.list` 的返回顺序即优先级；Runtime **禁止** 自行重排（插件已按探测结果排序，真实实现把可用镜像排在固定主站之前）。
- 用户选定线路后，Runtime **必须** 在每次调用前设置 `hg.endpoint.current`，并保证 `{id,url,label}` 三字段齐全（真实插件只读 `url`，但桥接应给全）。
- 线路请求失败 **可以** 自动回落到下一条，同一次调用内最多回退 2 次；回退 **必须** 记录诊断。

---

## 7 安全与分级

### 7.1 riskLevel 推导

| 输入 | 结果 |
| --- | --- |
| 内置源（随播放器发布、经代码评审，`builtin=true`） | `safe` |
| `meta.mature === true`（L1）或 `peer.mature === true`（L0） | `gray` |
| 地址命中 `x` 成人命名空间（成人导入 `ppp://x?src=…`、成人条目 `ppp://x/…`；§3.1、§3.8，v0.8 / v0.8.1） | `gray`（**与文档字段、清单 `riskLevel` 取最严者**；不带 `x` **不参与**本行判定，`mature` 查询参数不定义） |
| 清单声明 `riskLevel` 且比计算值更严格 | 取更严格者 |
| 清单声明 `riskLevel` 且比计算值更宽松 | **忽略**，按计算值；并记录「清单试图降级」告警 |
| 人工拉黑名单命中（按 `peerId` 或来源主机） | `forbidden` |

- `gray` **必须** 默认关闭，仅在用户开启成人开关后可启用；关闭开关时 **必须** 立即停用所有 `gray` Peer，并从首页/搜索中移除其条目。
- `forbidden` **必须** 永不调度：不加载、不请求、不缓存、不出现在搜索结果；即使用户手动启用也 **必须** 拒绝。
- `safe` 与 `gray` 的判定 **禁止** 依赖清单自述；`meta.mature` 是唯一可信来源。
- **（v0.8）`x` 成人命名空间是不可信自述，只能收紧不能放宽（核心条款）**：命中 `x`（成人导入 `ppp://x?src=…`、成人条目 `ppp://x/…`；§3.1、§3.8）⇒ 客户端 **MUST** 按 `gray` 处理，**即使** `meta.mature` / `peer.mature` 为 `false`——**从严、以最严者为准**（地址标记、文档字段、清单 `riskLevel` 取最严）；**不带 `x` MUST NOT 用于判定 `safe` /「非成人」**，实际判定仍以 `meta.mature` / `peer.mature` 为准；带 `x` **不等于**用户授权——成人开关未开 → **`PEER_DISABLED`**（§3.7 既有码），**禁止**因带 `x` 跳过 §7.2 成人二次确认。`x` 与清单 `riskLevel` 同属**自述**：**只允许收紧**（本节「更宽松 → 忽略」同样适用），**不构成**可信依据，也 **MUST NOT** 替代 §2.7 / §3.9 校验。

### 7.2 用户源默认关闭与启用确认

1. 任何 `builtin=false` 的 Peer（用户源，**含 L0 与 L1**）**必须** 默认 `enabled=false`（§2.4、PPP-M-17）；`builtin=true` 的内置源缺省 `true`。
2. 首次启用 **必须** 经过显式确认，确认框 **必须** 展示：来源主机、完整 URL、内容 SHA-256 前 16 位、`riskLevel`、声明能力列表。
3. L1 的确认文案 **必须** 明确写出：「该来源的脚本将在受限环境中运行，可发起网络请求；请确认你信任来源。」
4. `gray` Peer 需要 **额外** 的成人开关确认。**首次启用确认与成人二次确认是两个独立状态，禁止合并为一个布尔**（PPP-X-04）。
5. 版本更新导致内容哈希变化时，**必须** 重新确认（PPP-X-05）。

### 7.3 来源可见

- 播放器 **必须** 在详情页展示当前条目的来源名称与 `peerId`。
- 设置页 **必须** 能列出每个 Peer 的来源 URL、版本、哈希、启用状态、最近错误码。
- 分享/导出条目时 **必须** 带完整 `ppp://` 可解析地址（最少为 §3.1 的 URN 形式），使接收方能识别来源并经 Resolver（§3.6）解析。

### 7.4 隔离口径（三级，诚实声明）

隔离只有以下三级口径；可实现的隔离是 **能力收窄 + 独立 realm**，**不是** VM 级沙箱。**禁止** 在文档或 UI 中宣称「沙箱」「完全隔离」「VM 级隔离」（PPP-X-08）：

| 层级 | 适用 | 隔离手段 | 能挡住 | 挡不住 |
| --- | --- | --- | --- | --- |
| **L2-worker** | 浏览器 / Electron **默认档** | 独立 realm（Worker 或 sandboxed iframe），仅注入 `hg`，`hg` **必须** 冻结（`Object.freeze`），禁止 `import` | 读宿主 DOM / localStorage（存储）/ token / 文件系统 | ① 源本身知道你请求了什么（请求 URL、参数、时序）；② 独立 realm **仍可发起网络请求**（受 §7.5 出口策略约束）；③ CPU 死循环（靠 deadline + 硬超时兜底） |
| **L2-native** | 原生壳自建（Android WebView / iOS JSContext 等） | 独立 WebView / JSC，**不暴露宿主 API**（JS Interface / JSExport 白名单） | 同上：读宿主 DOM/存储/token、宿主 API 越权调用 | 原生壳自身隔离由壳负责——**PPP 不对 native 隔离负责**；WebView/JSC 漏洞、原生桥实现缺陷 |
| **L0-static** | L0 静态档 | **唯一无代码档**，天然安全（无代码执行） | 一切代码执行类风险 | 内容/数据可信度仍由源决定；档内 URL 仍受 §7.5 出口策略约束 |

- 三级口径是本规范的唯一隔离表述：L1 在浏览器侧 **必须** 落地为 L2-worker，原生侧落地为 L2-native 并在 UI 标注所处层级；任何实现 **不得** 使用「VM 级沙箱」等表述（PPP-X-08、PPP-X-11）。
- 桥接层 **必须** 只注入 `hg` 与必要的全局（`console`、`setTimeout`），**禁止** 注入 `window`、`document`、`fetch`、`XMLHttpRequest`、`require`、`process`；**必须** 冻结注入对象并移除原型链上的危险方法（原「应当冻结」收紧为必须，PPP-X-06）。
- 隔离声明 **必须** 同时给出「能挡住」与「挡不住」两栏，不得只写前者（PPP-X-11）。
- **L0 是唯一的安全档**：无代码执行。L1 的安全等级 **必须** 在 UI 中低于 L0。

### 7.5 网络出口策略

适用于 Runtime 与插件的**全部**出站请求：清单/静态档/L1 模块拉取、`hg.http.fetch`、封面与播放地址加载、以及代理（如 `/ppp-proxy`）的上游请求。

**协议与 scheme**

- 默认仅允许 `https:`。
- 明文 `http:` **仅** 在显式 `allowHttp`（**开发模式开关**，默认关闭）下允许；`allowHttp` 的语义是「放行任意明文 `http`」，**不做主机白名单**、**不隐含**放行回环/内网主机。开启时 UI **必须** 标注「非加密来源」。
- **禁止** 任何 `https → http` 降级（含重定向），**在任何情况下**如此——**即使 `allowHttp` 已打开**。
- **必须** 拒绝非 `http(s)` scheme：`file:`、`data:`、`javascript:`、`ppp:`、`blob:`、`ftp:` 等（本地文件导入仅走 §2.6 文件选择器，不属网络出口）。

**目标主机**

- **必须** 拒绝 URL 中的 userinfo（`https://user:pass@host`）。
- **默认必须** 拒绝：回环（`localhost`、`127.0.0.0/8`、`::1`）、私有/ULA（`10/8`、`172.16/12`、`192.168/16`、`fc00::/7`）、链路本地（`169.254/16`、`fe80::/10`）、单标签主机（无点主机名，如 `http://intranet/`）、`.local`、`.internal`、`.home.arpa`；唯一放行条件见下条 `allowPrivateHosts`。
- **必须** 拒绝非规范字面量 IP：整数字面量（如 `http://2130706433/`）与十六进制字面量（如 `http://0x7f000001/`）及其他非点分四段形式。
- 上列回环/内网/链路本地/单标签主机由**独立开关** `allowPrivateHosts`（默认关闭）控制，与 `allowHttp` **正交**：`allowHttp` 打开 **不** 放行这些主机，`allowPrivateHosts` 打开 **不** 放行明文 `http`——开发场景访问 `http://localhost`、`http://127.0.0.1`、`http://[::1]` 需**同时**打开两者（仅限开发模式）。第三方源 **禁止** 同时打开 `allowHttp` 与 `allowPrivateHosts`；任一开关打开时 UI **必须** 标注「非加密来源」。

**校验时机与错误码（确定性）**

- 校验对象是插件/清单给出的**原始目标 URL** 与每次重定向的 `Location`；校验 **必须** 发生在任何代理改写（如包装成 `/ppp-proxy?target=…`）**之前**，**禁止** 先改写再校验。
- 重定向 **必须** 对**最终 URL** 按同一规则重新校验（含协议降级检查）。
- 违反 **必须** 抛确定性错误码，**禁止** 冒泡 `TypeError` 等非确定性错误：**初始目标违规 ⇒ `INVALID_ARGUMENT`（不重试、不计熔断失败）**；**重定向后目标违规 ⇒ `UPSTREAM_CHANGED`（不重试、计入熔断失败）**。

**速率限制**

- 单 Peer 每分钟请求数上限 120；超出 **必须** 本地拒绝并返回 `RATE_LIMITED`（不计入上游熔断）。

### 7.6 禁止行为

- **禁止** 在 L1 中执行远程代码（`eval`、`new Function`、动态 `import()`、注入 `<script>`）。
- **禁止** 把用户 Cookie、Token、设备标识注入插件请求，除非插件显式声明需要且用户授权。
- **禁止** 让插件读写其他 Peer 的存储命名空间。
- **禁止** 把 `mature` 内容的封面/标题在未开启成人开关时渲染到任何列表。

---

## 8 非功能指标

### 8.1 两个独立口径

| 指标 | 起点 | 终点 | 说明 |
| --- | --- | --- | --- |
| **resolve** | 用户点击「播放」 | `resolvePlayback` 返回 `streams` | 纯 API + 桥接开销，不含 CDN 与解码 |
| **first-frame** | 用户点击「播放」 | 播放器渲染第一帧 | 含 DNS/TLS/CDN 握手、首片下载、解码初始化 |

两者 **禁止** 合并统计；**禁止** 用 first-frame 数据反推 resolve 性能。

### 8.2 门槛与观测

| 指标 | 目标 | 性质 |
| --- | --- | --- |
| resolve P95 | < 800ms | **验收门槛**（不达标不得发布） |
| resolve P50 | < 400ms | 观测 |
| first-frame P95 | < 2.5s | **仅观测**，不作门槛（与源站/CDN 质量强相关） |
| 列表首页 P95 | < 1.2s | 观测 |
| 视图缓存命中率 | > 60% | 观测 |
| 播放失败率（resolve 失败/总播放） | < 2% | 观测 |

### 8.3 采样与统计

- 每个 Peer 至少 200 次有效播放采样；剔除用户取消、离线、`gray` 未开启导致的失败。
- 分位数按最近 7 天滑动窗口计算；按 Peer、平台、网络类型分组。
- 统计 **禁止** 包含首次加载模块的冷启动（单独记 `cold-resolve`）。
- 指标上报 **禁止** 包含 URL、标题、用户标识；只上报耗时、错误码、peerId 哈希。

---

## 9 一致性与验收

### 9.1 验收用例与条款映射

沿用评审 §六 的 11 条，不新增、不自造样本：

| # | 用例 | 通过判据 | 对应条款 |
| --- | --- | --- | --- |
| 1 | 粘贴 jsDelivr manifest | 预览出 `hghub.huangguo` / `1.0.1` / adult 标记 | PPP-M-01, PPP-M-05, PPP-X-03 |
| 2 | 粘贴 GitHub Raw manifest | 与 #1 等价 | PPP-M-01, PPP-M-06 |
| 3 | 未开成人开关时导入 | 被拒绝，提示明确 | PPP-X-04, PPP-X-05 |
| 4 | 首页 sections | 出现「最新上线」「热门榜单」，`layout:'row'` | PPP-H-09, PPP-H-10 |
| 5 | 分类 + 翻页 | 游标 `next` 连续三页无重复无跳条 | PPP-M-09, PPP-R-11, PPP-R-12 |
| 6 | 搜索 → 详情 | `playlists[0].episodes` 渲染 | PPP-H-11, PPP-H-12 |
| 7 | `codecs:['hevc','h264']` | 返回顺序随之反转 | PPP-H-13（v0.2.1 勘误：原误写 PPP-H-14） |
| 8 | 封面渲染 | AES-CBC 解密后可见（不解密则为失败） | PPP-S-05, PPP-R-13 |
| 9 | `endpoints.list` 断网 | 仍返回固定主站，非空 | PPP-H-07, PPP-R-09 |
| 10 | 5s 硬超时 | 插件内部按 deadline 降级；外层不吞 `TIMEOUT` | PPP-H-06, PPP-R-14 |
| 11 | 熔断 | 连续 5 次失败后跳过，冷却后半开试探 | PPP-R-10 |

### 9.2 MUST 清单

> 编号空间与 `qa/conformance.md` 共用、连续不重排：PPP-M-10–M-15、PPP-A-07–A-08、PPP-S-09–S-15、PPP-H-17–H-19、PPP-R-16–R-22、PPP-X-09 等 26 条 MUST 定义于 §2–§7 正文、由符合性矩阵收录，本节不重复列出；v0.2.1 新增条款（PPP-M-16/M-17、PPP-S-16/S-17、PPP-X-10/X-11）、v0.3 新增条款（PPP-A-09）、v0.3.1 新增条款（PPP-A-10）与 v0.7.1 新增条款（PPP-A-12）直接列入本节；v0.4 一度删除 PPP-A-01 / PPP-A-10 并新增 PPP-A-11，该处置已随 v0.4 精简回退（v0.5 恢复 PPP-A-01 / PPP-A-10、删除 PPP-A-11，见附 B.2）。

**Manifest（PPP-M）**

- **PPP-M-01**：PPP manifest 必须接受原样 HPP 清单（仅 `name/description/plugins[{id,name,version,description,url}]`）。
- **PPP-M-02**：`plugins` 必须非空；单条非法必须跳过而不影响其他条目。
- **PPP-M-03**：`protocol` 缺省必须视为 `hpp`。
- **PPP-M-04**：`peerId` 缺省必须由 `id` 按 §3.3 归一化，运行期禁止重新归一化。
- **PPP-M-05**：`riskLevel` 只允许比计算值更严格，禁止更宽松。
- **PPP-M-06**：相对 `url` 必须按清单最终 URL 解析，结果必须为 HTTPS（本地开发例外见 §2.5）。
- **PPP-M-07**：清单 `version` 与模块 `meta.version` 不一致必须使该条导入失败（禁止以 `meta.version` 静默覆盖）。
- **PPP-M-08**：同 `peerId` 不同 `url` 必须拒绝，除非用户显式替换。
- **PPP-M-09**：未知字段必须保留且不得导致校验失败。
- **PPP-M-16**：清单条目 `protocol` 只接受 `hpp`/`ppp`/`ppp-static`，未知值必须拒绝该条目，禁止强归 `hpp`。
- **PPP-M-17**：`enabled` 缺省必须按 `builtin` 判定：`builtin:true` ⇒ `true`、`builtin:false`（用户源）⇒ `false`，且首次启用必须经过显式确认（与成人二次确认独立，禁止合并为一个布尔）。

**Address（PPP-A）**

- **PPP-A-01**：分享地址必须为**可解析**的 `ppp://` 地址（§3.1），最少为 URN 形式 `ppp://<peerId>/<itemId>[#<episodeId>]`；带参数形式见 §3.2，解析语义见 §3.3。
- **PPP-A-02**：`peerId` 必须匹配 `^[a-z0-9][a-z0-9._-]{0,63}$`。
- **PPP-A-03**：`itemId`/`episodeId` 必须百分号解码一次，禁止二次解码。
- **PPP-A-04**：`media` 类能力必须绑定发起时的 `peerId`，禁止跨 Peer。
- **PPP-A-05**：无 fragment 时必须回退到 `entryEpisodeId` 或首集。
- **PPP-A-06**：`itemId` 必须原样传给插件，禁止数字归一化。
- **PPP-A-09**：任何实现对合法 URI 的解析失败，必须返回 §3.7 枚举内的错误码；禁止返回未枚举的错误码，禁止以 `INTERNAL` / `UNKNOWN` 冒充。
- **PPP-A-10**：分享**源**（manifest / L0 静态档）必须使用 §3.8 的保留深链 `ppp://i/<host>/<path>[?query]`（`i` 为保留 peerId；`https://` + 解码一次后的 path/query 即源地址）或批量深链 `ppp://a?src=…`（`a` 保留、`src` 1–5 个）；**（v0.8.1）成人源必须用成人导入 `ppp://x?src=…`**（authority 恰为 `x`、无 path、只有 query，校验同 `a` 形式；`ppp://x/i/…`、`ppp://x/a?…` 已删除、禁止生成也禁止接受），禁止只给裸 https 订阅地址、禁止使用已废除的 `ppp://add?…` 与 `ppp://import?url=…`；该深链必须走 §1.5 预览（展示名称、协议/档位、风险等级、**来源域名**——§3.8 安全条款第 5 条）并经用户确认后才导入激活，禁止自动导入、自动启用；已废除的 `ppp://add?…` 与 `ppp://import?url=…` 禁止生成、禁止接受（§3.8 废除记录）。
- **PPP-A-12**：单字母 peerId 全保留——归一化后**长度为 1 的纯 ASCII 字母**（`a`–`z`，26 个）属于协议保留路由命名空间，**必须拒绝注册**（清单条目、静态档 `peer.id`、本地导入与用户手动注册一律拒绝）；已废除的路由名 `add` 同样禁止注册；**现役 peerId 无一是单字母**（`bilibili.vod`、`fanmingming-iptv`、`hghub.huangguo`），**无兼容性破坏**；理由见 §2.4 规则 4 与 §3.8（PPP-A-12，v0.7.1 新增）。

**L0 静态档（PPP-S）**

- **PPP-S-01**：`ppp`、`peer`、`items` 必须存在，且必须通过 `ppp-static.schema.json`。
- **PPP-S-02**：`next` 必须按当前文档最终 URL 解析并原样使用，且必须是对外可用的下一份文档 URL，禁止暴露偏移量/页码等内部状态；`null` 表示结束。
- **PPP-S-03**：`cover` 必须同时支持字符串与资源对象两种形态。
- **PPP-S-04**：`cover.transform.key/iv` 必须是 UTF-8 字节的 Base64（非 hex）。
- **PPP-S-05**：AES-CBC 密文必须解密后渲染，禁止直接当图片显示。
- **PPP-S-06**：`urls[]` 必须至少 1 条、至多 8 条，`headers` 仅作用于该地址。
- **PPP-S-07**：本地搜索必须做大小写不敏感子串匹配，且 UI 必须标注「本地搜索」。
- **PPP-S-08**：单份文档禁止超过 1 MB、条目禁止超过 500。
- **PPP-S-16**：L0 单次会话硬上限：最多 50 页、累计 5000 条，触顶必须停止并提示「目录过深」。
- **PPP-S-17**：本地搜索必须只覆盖已加载部分，UI 必须声明「仅覆盖已加载部分」，禁止暗示全量目录。

**L1 桥接（PPP-H）**

- **PPP-H-01**：L1 必须是零 `import` 的单文件 ES 模块，导出 `meta` 与默认工厂。
- **PPP-H-02**：`hg.http.fetch` 必须支持 `responseType/timeoutMs/retry/maxBytes/credentials/redirect/body.json/query` 全部选项。
- **PPP-H-03**：`ok:false` 必须正常返回，禁止抛异常；`data` 必须按 `responseType` 解析。
- **PPP-H-04**：`timeoutMs` 必须按 deadline 剩余截断；`ctx.signal` 必须绑定到底层请求。
- **PPP-H-05**：`hg.storage` 必须返回已反序列化值，必须按 `peerId` 命名空间隔离，必须执行 `ttlSec`。
- **PPP-H-06**：外层硬超时禁止吞掉 `TIMEOUT`/`CANCELLED`。
- **PPP-H-07**：`hg.endpoint.current` 必须允许为 `null`，且必须三字段齐全（非 null 时）。
- **PPP-H-08**：`catalog.getCategories` 与 `endpoints.list` 返回裸数组，禁止按 `Page` 解包。
- **PPP-H-09**：`home.getSections` 必须归一化为 `Section[]`，`layout` 必须透传。
- **PPP-H-10**：`listSection` 的 `sectionId` 未知时必须返回 `NOT_FOUND`。
- **PPP-H-11**：`getDetail` 返回的 `playlists` 必须非空，否则 `UPSTREAM_CHANGED`。
- **PPP-H-12**：`resolvePlayback` 必须校验 `streams` 非空，`streams` 顺序必须由插件决定。
- **PPP-H-13**：`codecs` 必须原样透传，禁止过滤、去重、重排或补默认值。
- **PPP-H-14**：`defaultHeaders` 必须合并进每个请求，且插件显式头优先。
- **PPP-H-15**：能力函数必须兼容同步返回，且不得因未使用 `ctx` 判为不合规。
- **PPP-H-16**：未知错误码必须保留原码并按 `UPSTREAM_ERROR` 分类，禁止丢弃。

**Runtime（PPP-R）**

- **PPP-R-01**：加载流程任一步失败必须整体回滚。
- **PPP-R-02**：列表类能力允许跨 Peer 降级，且必须 UI 可见。
- **PPP-R-03**：`media`/`comments` 禁止跨 Peer。
- **PPP-R-04**：熔断阈值 5、打开冷却 60s、半开 1 次试探、失败冷却翻倍（上限 600s）。（原 30s/300s 作废——R1）
- **PPP-R-05**：`CANCELLED` 禁止计入熔断，`TIMEOUT` 必须计入。
- **PPP-R-06**：Runtime 只缓存归一化视图，TTL 必须 ≤ 清单/插件声明值与 Runtime 默认值的较小者；声明值 `0` 表示不缓存。
- **PPP-R-07**：`resolvePlayback` 结果禁止缓存，只允许 ≤30s 同 episode 去重。
- **PPP-R-08**：游标必须原样透传，禁止解析、校验、加工。
- **PPP-R-09**：线路表顺序必须沿用插件返回顺序，禁止重排。
- **PPP-R-10**：熔断打开时若全部 Peer 不可用，必须返回 `UPSTREAM_ERROR`，禁止空列表。
- **PPP-R-11**：单页 `items` 必须去重并截断到 100。
- **PPP-R-12**：空字符串游标必须视为非法并终止分页。
- **PPP-R-13**：归一化必须丢弃缺 `id` 或 `id` 非字符串的条目。
- **PPP-R-14**：`deadline` 必须为绝对时间戳，硬超时必须在 `deadline + 500ms` 收敛。
- **PPP-R-15**：`next` 的双重语义禁止混用：L0 的 `next` 是文档 URL，L1 的 `next` 是不透明游标。

**Security（PPP-X）**

- **PPP-X-01**：`mature:true` ⇒ `gray`；`forbidden` 永不调度。
- **PPP-X-02**：任何 `builtin=false` 的 Peer 必须默认 `enabled=false`，首次启用必须经过显式确认，确认必须展示来源主机、URL、哈希、等级。
- **PPP-X-03**：`gray` Peer 在成人开关关闭时必须停用并从列表移除。
- **PPP-X-04**：成人开关与用户源启用确认禁止合并。
- **PPP-X-05**：内容哈希变化必须重新确认。
- **PPP-X-06**：桥接必须只注入 `hg`（且 `hg` 必须冻结），禁止注入 DOM/网络/文件系统全局。
- **PPP-X-07**：网络出口必须默认仅 `https`（`http` 仅在显式 `allowHttp`，该开关**不做主机白名单**），必须拒绝非 HTTP(S) scheme、URL userinfo、回环/内网/链路本地/单标签主机（含整数与十六进制字面量 IP；唯一放行条件为独立开关 `allowPrivateHosts`，与 `allowHttp` 正交，§7.5）、https→http 降级（**任何情况下**，含 `allowHttp` 已打开时）。
- **PPP-X-08**：文档与 UI 禁止宣称 VM 级沙箱或完全隔离。
- **PPP-X-10**：出口校验必须在代理改写之前执行，且每次重定向后对最终 URL 重校验；违反必须抛确定性错误码（初始 URL 违规 → `INVALID_ARGUMENT`，重定向后违规 → `UPSTREAM_CHANGED`），禁止以 `TypeError` 等非确定性错误冒充。
- **PPP-X-11**：隔离按三级口径声明（L2-worker / L2-native / L0-static）；隔离声明必须同时列出「能挡」（读宿主 DOM/存储/token）与「挡不住」（源知道你请求了什么；独立 realm 仍可发起网络请求）。

**非功能（PPP-N）**

- **PPP-N-01**：resolve P95 < 800ms 为验收门槛。
- **PPP-N-02**：first-frame P95 < 2.5s 仅观测，禁止作为门槛。
- **PPP-N-03**：两个口径禁止合并统计。
- **PPP-N-04**：指标上报禁止包含 URL、标题、用户标识。

### 9.3 验收判定

- 11 条用例 **必须** 全绿；任一失败即不通过。
- **全量兼容口径**下，§9.2 的 MUST 条目 **必须** 有对应实现或测试证据；**v0.2.0-preview 口径以 §9.4 的 MUST 集合为准**——未入该集合的条款缺失不视为 preview 未通过，但必须按下一条如实声明（v0.2.1 / R8）。
- 一致性声明：实现方 **必须** 在 README 中列出已支持的 PPP 版本、档位、以及未实现的 MUST 编号（若有）。

### 9.4 交付口径分级（v0.2.0-preview / v0.3）

本规范的条款分三个交付口径；实现方对外声明必须与实际口径一致。

> 注：规范已于 2026-12-05 升至 `0.8.2`（**字段口径 `0.8`**，§0.2）；本表「v0.3 backlog」是**交付口径标签**（0.2.0-preview 之后的符合性缺口集合，跟踪于 `docs/PPP.backlog.md`），与规范版本号（现 `0.8.2`，字段 `0.8`）同名但含义独立，不因规范升版而改变。

| 口径 | 定义 | 违约判定 |
| --- | --- | --- |
| **v0.2.0-preview MUST 集合** | ① §9.1 的 11 条验收用例及其映射条款；② `qa/qa-report.md` §二 的 4 个阻断项（B1–B4）对应条款；③ §9.3 的 README 一致性声明 | 任一未达成 → 不得发布 v0.2.0-preview |
| **v0.3 backlog** | 上述集合之外的全部符合性缺口，逐条收录于 `docs/PPP.backlog.md`（逐条引用 `qa/conformance.md` 条目编号：31 偏离 + 35 缺失 = 66 条） | 实现缺失 **不算违约** |
| **全量兼容** | §9.2 全部 MUST + §2–§7 另行出现的 MUST（符合性矩阵 92 条；v0.3 新增 PPP-A-09、v0.3.1 新增 PPP-A-10、v0.7.1 新增 PPP-A-12 待补入矩阵；v0.4 新增 PPP-A-11 已随精简回退删除） | 未达成前 **禁止** 对外宣称「PPP 全量兼容」「v0.2 兼容」 |

**v0.2.0-preview MUST 集合（条款级枚举）**：

1. **11 条验收用例映射**（21 条）：`PPP-M-01`、`PPP-M-05`、`PPP-M-06`、`PPP-M-09`、`PPP-X-03`、`PPP-X-04`、`PPP-X-05`、`PPP-H-06`、`PPP-H-07`、`PPP-H-09`、`PPP-H-10`、`PPP-H-11`、`PPP-H-12`、`PPP-H-13`、`PPP-S-05`、`PPP-R-09`、`PPP-R-10`、`PPP-R-11`、`PPP-R-12`、`PPP-R-13`、`PPP-R-14`。
2. **阻断项 B1（L1 无独立 realm/能力收窄）**：§7.4、`PPP-X-06`、`PPP-X-08`、`PPP-X-11`。
3. **阻断项 B2（网络出口零校验）**：§7.5、`PPP-X-07`、`PPP-X-10`、`PPP-M-15`。
4. **阻断项 B3（L0 分页契约被改写）**：§4.5、§4.6、`PPP-S-02`、`PPP-S-16`、`PPP-S-17`、`PPP-R-15`。
5. **阻断项 B4（协议/版本闸门缺失）**：§2.2、§2.3、§5.2、`PPP-M-07`、`PPP-M-10`、`PPP-M-16`、`PPP-H-17`。
6. **README**：§9.3 的一致性声明（列出已支持的 PPP 版本、档位与未实现 MUST 编号）。

**硬性声明**：未入 v0.2.0-preview MUST 集合的条款，实现缺失 **不算违约**（不构成 preview 不通过）；但实现方 **必须** 按 §9.3 声明未实现的 MUST 编号，且在任何对外材料中 **禁止** 宣称全量兼容。逐条跟踪见 `docs/PPP.backlog.md`。

---

## 附 A 与 HPP 1.0 的完整对照

### A.1 14 项冲突处置

| # | 草案写法 | 真实 HPP | 处置 | 本版落点 |
| --- | --- | --- | --- | --- |
| 1 | `interface PPPPeer { catalog?(ctx) }` | `export default hg => ({...})` | **接受 HPP**，废弃草案 | §5.1 |
| 2 | `media(itemId)` 一步返回 | `getDetail` → `resolvePlayback` 两段式 | **接受 HPP** | §5.9、§5.11 |
| 3 | `dispatch()` 对 media 也跨 Peer 重试 | `mediaId` 为 Peer 局部 ID | **修正**：media 绑定 peerId | §3.5、§6.2 |
| 4 | `poster: string` | `cover:{url, transform}` | **接受 HPP**；L0 兼容字符串 | §4.4、§5.10 |
| 5 | 自造 `Context{config,cache,fetch,log}` | `hg{...}` + `ctx{requestId,deadline,signal}` | **接受 HPP** | §5.3–§5.8 |
| 6 | 外层 `withTimeout()` | 插件按 `ctx.deadline` 降级 | **修正**：deadline 下发 + 兜底 abort | §6.5 |
| 7 | `page/hasNext/total` | 不透明 `cursor` + `next` | **接受 HPP**；`total` 可选透传 | §5.9、§6.7 |
| 8 | `capabilities{catalog,search,media}` | 7 个能力命名空间 | **接受 HPP** | §1.4、§5.9 |
| 9 | 无线路概念 | `endpoints.list` + `hg.endpoint.current` | **接受 HPP** | §5.6、§5.14 |
| 10 | `type` 硬枚举 | 开放短标签 `'short'` | **接受 HPP**；Schema 用 pattern 而非 enum | §4.3、§5.10 |
| 11 | `stream.type` | `kind/format/codec/label` | **接受 HPP**；`format` 保持开放标签 | §5.11 |
| 12 | `riskLevel` 无来源 | `mature:boolean` | **修正**：确定性推导，禁止降级 | §7.1 |
| 13 | 清单未定义 | `manifest.json` 三段结构 | **修正**：超集 manifest | §2 |
| 14 | `throw new Error` | `PluginError(code)` | **接受 HPP**；补全实测码表 | §5.12 |

### A.2 能力逐一对照

| HPP 能力 | PPP View | 差异 |
| --- | --- | --- |
| `endpoints.list` | 线路表（内部） | 裸数组；断网必须非空 |
| `home.getSections` | `Section[]` | `next` 恒 `null`；`more` 为布尔 |
| `home.listSection` | `Page<Item>` | 仅 `sectionId` 有效值可翻页 |
| `feed.list` | `Page<Item>` | 强制 `entryEpisodeId` |
| `catalog.getCategories` | `Category[]` | 裸数组，含 `sorts` |
| `catalog.list` | `Page<Item>` | `total` 可选 |
| `search.search` | `Page<Item>` | 空查询可返回空页 |
| `media.getDetail` | `Detail` | 多 `interaction/publishedAt/year` |
| `media.resolvePlayback` | `{streams, durationSec?}` | 顺序由 `codecs` 决定 |
| `comments.list` | `Page<Comment>` | 只读，无分页 `total` |

### A.3 错误码对照

| HPP 码 | 来源 | PPP 分类 |
| --- | --- | --- |
| `INVALID_ARGUMENT` | 插件参数校验 | 调用方错误 |
| `UNSUPPORTED` | 能力/接口不支持 | 能力缺失 |
| `NOT_FOUND` | 404 / 业务「不存在」 | 业务结果 |
| `UPSTREAM_CHANGED` | 结构变化 / 无可识别地址 | 上游结构变化 |
| `CANCELLED` | 取消信号 | 控制信号 |
| `TIMEOUT` | 预算耗尽 | 控制信号 |
| `AUTH_REQUIRED` | HTTP 401 | 鉴权 |
| `AUTH_EXPIRED` | 会话失效 | 鉴权 |
| `RATE_LIMITED` | HTTP 429 | 限流 |
| `UPSTREAM_ERROR` | 业务失败信封 / 5xx | 上游 |
| `NETWORK` | 传输层失败 | 传输 |
| `CONTENT_LOCKED` | 内容锁定 | 业务结果 |

## 附 B 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| 0.1.0-draft | 2026-12-02 | 初稿：自定义 `PPPPeer` 对象、`media(itemId)`、`page/hasNext`、`poster`、`withTimeout`。 |
| 0.2 | 2026-12-03 | 依 HPP 1.0 源码重写：两档并存；manifest 超集；`ppp://` 命名空间地址；7 能力映射；错误码与重试矩阵；deadline 预算；缓存与熔断参数；指标拆分；安全边界诚实声明。废弃 0.1 的 11 条条款（§0.3）。 |
| 0.2.1 | 2026-12-03 | 按 Zang 裁决 R1–R8 定点修订（不重编号、不删既有 MUST）：熔断参数、`enabled` 缺省、`viewTtlSec` 采纳、L0 `next`、网络出口策略、协议/版本闸门、隔离三级、交付口径分级；作废 30s/300s 熔断参数与 §2.4「enabled 缺省 true」；明细见 B.1。 |
| 0.3 | 2026-12-04 | `ppp://` 由标识符升级为可解析播放地址：重写 §3.1 为可解析地址语法（ABNF 增 `query`、百分号编码与大小写规则、末尾斜杠/空段/重复 `#` 等非法形式一律 `INVALID_URI`）；§3.2 参数表（`qn`/`token`/`lang`/`ep`/`h.*`，未知参数忽略但列入 `ignoredParams`）；§3.3 分档解析语义（L0/L1 → 归一化 `streams[]`，只返回地址、不代拉媒体流）；新增 §3.6 对外 Resolver API（进程内 `resolve()` + `POST /api/resolve` + 防滥用硬条款）与 §3.7 十三个稳定错误码；PPP-A-01 改为「必须为可解析地址、最少为 URN 形式」，新增 PPP-A-09（禁止未枚举错误码）。**升次版本不升主版本的理由：向后兼容**——无参 URN 解析行为不变、新参数全可选、错误码只增不改分类（细分归入 §5.12 既有父类）。 |
| 0.3.1 | 2026-12-04 | 新增 §3.8 保留路由 `ppp://import?url=`：`import` 为**保留 peerId**（§2.4 规则 4、§3.5，注册时必须拒绝同名条目）；语法 `ppp://import[?query]`，必填参数 `url` 为百分号编码后的绝对 `https:` 地址（指向 PPP manifest 或 L0 静态 JSON；`http:` 仅在调用方显式 `allowInsecure` 时允许）；值整体编码、只解码一次、禁止二次解码；缺 `url` / 相对路径 / scheme 不符 / 非法 pct → `BAD_PARAM`，其余参数忽略并列入 `ignoredParams`；语义为**导入动作**（必须走 §1.5 发现与导入流程，不得当播放地址、不得自动激活）；安全条款：深链不得自动导入/自动启用，必须先展示名称·协议·风险等级并经用户确认，`forbidden` 深链直接拒绝 → `PEER_DISABLED`；明确其**不匹配 §3.1 `ppp-uri` 产生式**、必须在语法识别阶段先拦截，否则会被误判 `INVALID_URI`。§3.7 补注该路由复用 `BAD_PARAM` / `PEER_DISABLED`（多余结构仍 `INVALID_URI`），**不新增错误码**（表仍十三个码）；§9.2 新增 **PPP-A-10**（分享源必须用 `ppp://import?url=` 深链，禁止只给裸 https 订阅地址）。 |
| 0.4 | 2026-12-04 | **破坏性精简（Kevin 裁决）——已于 v0.5 回退，见附 B.2**：`ppp://` 收敛为**单一形式**——完全等价于同址 `https://` 源地址换 scheme（§3.1 ABNF `ppp:// host [":" port] path-abempty ["?" query]`），**仅导入媒体源**、无协议级参数（query 原样透传、不解析不校验不回显）、无 `peerId` 段；重写 §3.1 语法与合法/非法示例、§3.2 识别与归一化（逐字节 `ppp:`→`https:` 映射，取消 peerId 小写化）、§3.3 导入语义（禁止自动激活、禁止当播放地址、**镜像回退**）、§3.4 与运行时 API 的关系；§3.6 Resolver API（`resolve()` / `POST /api/resolve` / `streams[]`）改为单一方法 `importUri(pppUri)`，返回 `{peer, capabilities, itemCount}`、不返回 streams；§3.7 错误码由 13 个精简为 7 个；删除 §3.8 保留导入路由整节与 `import` 保留 peerId（§2.4 规则 4、§3.5）；**新增** §2.2 顶层可选 `mirrors`（≤4 条绝对 https 等价镜像，非法条目忽略并记日志）与 §3.3 镜像回退；§9.2 删除 PPP-A-01、PPP-A-10，新增 PPP-A-11（分享源必须用 `ppp://<host>/<path>` 形式）。**回退**：该精简已被 Kevin 推翻（「否则 ppp 这种新的协议，特点和优势在哪里呢？」），v0.5 恢复 v0.3.1 语义、仅保留 `mirrors`，逐条处置见附 B.2。 |
| 0.5 | 2026-12-04 | **回退 v0.4 精简、恢复 v0.3.1 语义 + 保留 mirrors（Kevin 裁决）**：恢复 §3.1 可解析地址语法（ABNF、百分号编码/只解码一次、peerId 小写化 / itemId 大小写保真、非法形式表）、§3.2 参数表（`qn`/`token`/`lang`/`ep`/`h.*`、未知参数忽略并回显 `ignoredParams`）、§3.3 分档解析语义（L0 文档查找 / L1 `media.resolvePlayback`、只返回地址不代拉流、缓存键排除 `token`）并新增**镜像回退**、§3.6 对外 Resolver API（`resolve()` + `POST /api/resolve` + 防滥用七条）、§3.7 十三个稳定错误码、§3.8 保留路由——**定稿为两条**：单源主形式 `ppp://i/<host>/<path>[?query]`（`i` 取代 `import` 为保留 peerId；`ppp://i/` 后 path/query 只解码一次、前拼 `https://` 即源地址；空 path / fragment / 非法主机 / 整串 > 4096 → `INVALID_URI`；`?query` 全属源地址、不带协议参数）+ 批量兼容形式 `ppp://add?src=…[&src=…][&label=…][&sha256=…]`（`add` 保留；`src` 1–5 个、只解码一次、仅 https，超 5 拒绝；`sha256` 不匹配 → 复用 `UPSTREAM_CHANGED` + `detail.reason="hashMismatch"`，**不新增** `HASH_MISMATCH` 码）；识别顺序：`peerId=="i"`（path 非空）与 `peerId=="add"`（无 path）先于 `ppp-uri`；导入不得自动激活、整串 ≤ 4096、https-only、拒绝字面 IP 与凭据类参数、先预览再确认（L1 提示「将从此域名下载并执行脚本」）；**明确否决**三条外部提议（含点即导入 / `i` 形式挂 `name`·`kind`·`sha256` 参数 / 页面 HEAD 检查当安全保证），见 §3.8；§9.2 恢复 PPP-A-01 / PPP-A-10（A-10 改用 `ppp://i/…`）、删除 PPP-A-11；**保留** v0.4 的 §2.2 / §4.2 `mirrors` 与 §3.3 镜像回退；新增 §3 章首「为什么 `ppp://` 不只等于 https」（协议级寻址/可移植、条目分集深链、参数携带鉴权与清晰度、导入路由一键装源）。**升次版本不升主版本的理由：回退 + 向后兼容**——恢复的是 v0.3.1 既有语义，新增仅可选 `mirrors` 字段与回退规则，`ppp` / `pppVersion` 主版本仍为 `0`。v0.4 精简条款逐条标为已回退，见附 B.2。（本行所述「`sha256` 不匹配 → 复用 `UPSTREAM_CHANGED`、不新增 `HASH_MISMATCH`」为 v0.5 当时口径，**已于 v0.6 改为新增 `SHA256_MISMATCH`**，见本表 0.6 行与 §3.9。同理，本行「批量**兼容**形式 `ppp://add?…`」为 v0.5 当时措辞，**v0.7.1 起 `add` 废止、批量口改为 `ppp://a?…`**（Kevin 裁定：无历史数据，不做兼容层），见本表 0.7.1 行与 §3.8。） |
| 0.6 | 2026-12-04 | **LunaBox 真机联调补充（发行方内容哈希 + 只读源清单）**：新增 **§3.9 发行方内容哈希**——哈希对象定义为源文档的**响应体原始字节**（`Content-Encoding` 解压后、交给 JSON 解析器之前的正文，**不是**对 JSON 重序列化结果做哈希，后者随键序/空白/转义差异不可复现）、校验方义务**先算哈希 → 再解析 → 再预览/安装**（顺序禁止颠倒），不匹配即**终止该条**（不发安装动作、不落盘），多 `src` 逐条独立（一条不符不阻断其余，与 §3.8 规则 8 批量语义一致），**只 `add` 形式携带 `sha256`**（`ppp://i/` 的 `?query` 全属源地址，**禁止**从中提取 `sha256`），安全条款：发行方可声明哈希但**不可代替签名**，本机制防传输篡改与意外变更、**不防恶意发行方**；新增 **§3.10 只读源清单**（**站点实现约定、非协议强制项**，字段名固定：`ppp`/`generatedAt`/`sources[{peerId,name,protocol,url,srcPpp,sha256,importUri,trustWeight,contentType,description}]`，`peerId` 可 `null`、`sha256: null` **不得**当作校验通过、`importUri` 必须可直接消费（有哈希用 `ppp://add?`、无则 `ppp://i/`；**v0.7.1 起批量口为 `ppp://a?`**）、只读 + `Access-Control-Allow-Origin: *` + `Cache-Control: public, max-age=60`、禁止钱包地址/提交人/IP 等隐私）；**§3.7 稳定错误码由十三个增至十四个**——新增 **`SHA256_MISMATCH`**（哈希不符专用），`sha256` 格式非法（非 64 位 hex / 空值 / 矛盾重复值）仍为 `BAD_PARAM`，**不再复用 `UPSTREAM_CHANGED`**（那是「上游结构变了」，混用会误导用户）、不引入未枚举的 `HASH_MISMATCH` 别名（Zang 仲裁，PPP-A-09 适用）；§3.7、§3.8 相应口径同步改写；§1.5 步骤 4、§6.1 步骤 8 补 §3.9 交叉引用。**升次版本不升主版本的理由：新增项 + 向后兼容**——§3.9 把 v0.5 已存在的 `sha256` 比对义务写成独立条款，§3.10 为站点约定非协议强制，错误码只增枚举、既有 13 码触发条件与分类不变，`ppp` / `pppVersion` 主版本仍为 `0`（§0.2）。 |
| 0.7 | 2026-12-05 | **真机联调两问题修订（全部围绕 §3.9）**：① **抓取失败与哈希不符必须分开**——§3.9 新增**前置三检**：计算哈希前必须依次确认 HTTP **2xx** → `content-type` 为 **JSON 类**（`application/json` / `application/manifest+json` / `text/json` 或带 `+json`）→ **长度未超限**，任一不满足 → **`UPSTREAM_ERROR`**（带具体原因），**禁止**进入哈希比对、**禁止**报 `SHA256_MISMATCH`（否则断网 / 代理返回的错误页会被归因为「内容被篡改」）；② **哈希不符改为「默认阻断 + 显式确认可覆盖」**（Zang 裁定）——默认不匹配 → 不自动安装、不落盘（v0.6 现状保留）；客户端 **MAY** 提供**显式确认覆盖**：必须展示「内容与发布时不一致」与两组哈希**前 12 位**对比、用户**逐条**确认后方可导入、覆盖事件 **MUST** 记日志（两组哈希、时间、URL）、覆盖后**不得**再自动重试校验；**MUST NOT** 静默忽略不匹配、**MUST NOT** 把不匹配降为仅警告（上游正常更新与真正篡改在客户端无法区分，硬拒 + 可覆盖是唯一不把源变成砸瓦的出口，但覆盖必须用户主动、逐条、有痕迹）；③ **发行侧硬约束**——发行方 **MUST** 对**不可变引用**（tag 或 commit SHA）计算并发布 `sha256`，对可变引用（分支名如 `@main`）发布哈希属**实现缺陷**：客户端 **MUST** 在错误提示中标注「发布引用可变，哈希可能已过期」，且**不得**将过期视为篡改证据；`sha256` 只保证「与发布时一致」，**不构成来源真实性 / 作者身份证明**（保留 v0.6 安全边界，未删）；**§3.7 错误码表补注**——`UPSTREAM_ERROR` 行「含内容类型 / 长度 / 2xx 校验失败（不得蹭入 `SHA256_MISMATCH`）」、`SHA256_MISMATCH` 行「默认阻断，可显式确认覆盖」，§3.9 错误码口径表增「抓取失败 → `UPSTREAM_ERROR`」一行；标题、§0.2、§3.10、§4.1、§9.4 版本号同步 `0.6` → `0.7`。**稳定错误码仍为十四个**（不增不减）。**升次版本不升主版本的理由：新增子条款 + 处置放宽 + 向后兼容**——三处修订均为 §3.9 新增子条款，哈希不符由「一律硬拒」**放宽**为「默认阻断 + 用户显式确认可覆盖」（§0.2 次版本口径明文允许「放宽校验」），错误码枚举不变、既有两码只补触发条件与处置说明（分类与熔断口径不变），**§3.1–§3.8 语义不变**（仅 §3.7 表两行补注），`ppp` / `pppVersion` 主版本仍为 `0`（§0.2）。 |
| 0.7.1 | 2026-12-05 | **LunaBox §五 接口请求五条 + Kevin/Zang 追加裁定（批量口改短与单字母保留）**：① **批量导入改短形式 `ppp://a?src=<encoded>[&src=…][&sha256=…][&label=…]`**（1–5 条），与 `ppp://i/…` 形成对称（单字母 = 协议保留路由）；**`ppp://add?…` 与 `ppp://import?url=` 一并废止**——标注「已废除，客户端 **不得** 支持；旧文档 / 旧实现若仍生成属不合规」，原因：2026-12-05 起批量导入统一为 `ppp://a?src=…`，且**当前无已发布生产数据、不存在断链风险**（**Kevin 2026-12-05 裁定：不做兼容层**，先前「`add` 转永久兼容别名」口径**全部作废**）；§3.8 保留路由表最终为两条 + 一条废除记录（`i` 无哈希单条 / `a` 带哈希或多条 / ~~`add`~~·~~`import`~~ 已废除）；识别顺序与错误码口径**不变**（复用 §3.7 既有码，host 由 `add` 改为 `a`；`add` 不再是路由 → 按 §3.1 解析，无 path → `INVALID_URI`、带 path → `UNKNOWN_PEER`）。② **单字母 peerId 全保留（防滥用）**——归一化后长度为 1 的纯 ASCII 字母（`a`–`z`，26 个）全部视为保留路由命名空间，用户 / 源仓不得注册，注册遇保留值 → 拒绝；理由：单字母是协议自己的短形式空间，谁先注谁占位会造成路由歧义与抢注，必须一次性封死；**现役 peerId 无一是单字母**（`bilibili.vod`、`fanmingming-iptv`、`hghub.huangguo`），**无兼容性破坏**；落点 §2.4 规则 4、§3.1 注、§3.5、§3.8、**新增 PPP-A-12** 并同步 §9.2。③ **否决「scheme-swap 导入」补强**（§3.8 已否决列表）：反例写死——peerId 允许含点，现役 `bilibili.vod`、`hghub.huangguo` 会被误判为导入，`ppp://bilibili.vod/BV1xx` 将变为抓 `https://bilibili.vod/BV1xx`，**条目导址与定点播放全废**；结论句：**导入只有 `ppp://i/` 与 `ppp://a?` 两条保留路由，其余 `ppp://` 一律是 peerId/itemId 寻址**。④ **新增「`i` 与 `a` 的选择规则」**（§3.8 子节）：无哈希、单条 → `ppp://i/<host>/<path>`（更短、可读、无百分号编码）；带 `sha256` 或 `label`、或多条（1–5）→ `ppp://a?src=…`；**`a` 不是旧形态**，它是带内容哈希的**主形态**（`sha256` 只能挂在 `a` 上，因 `i` 的 query 全属源地址），真正废弃且禁止新生成的只有 `ppp://add?…` 与 `ppp://import?url=`；`add` 原「兼容形态」措辞一并更正。⑤ **`v` 参数不新增**（§3.2）：版本一律以文档内 `ppp` / `pppVersion` 字段为准，`ppp://a?…&v=0.2` 属未知参数，按 §3.2 忽略并回显 `ignoredParams`，**不得**作为版本判据。⑥ **新增可选字段 `homepage`**：L0 `peer.homepage`（§4.2）、L1 manifest 顶层 `homepage`（§2.2）、§3.10 清单可选透出（不强制）；取值必须绝对 `https:` URL，**仅**用于导入预览展示来源，**不得**作为可信依据。⑦ **消费端义务：导入预览必须显示来源域名**（§3.8 安全条款第 5 条）：L1 导入等于远程代码安装，来源域名是用户唯一判断依据，预览 **MUST** 展示域名（非仅显示源名称）。**标题、§0.2、§9.4 版本号同步 `0.7` → `0.7.1`；字段口径仍为 `0.7`（修订号仅属文档层面）；稳定错误码仍为十四个（不增不减）。** |
| 0.8 | 2026-12-05 | **成人内容标记改用地址最外层前缀 `ppp://x/`（Kevin 2026-12-05 裁定，`mature` 查询参数方案作废）**：① **§3.1 `ppp-uri` 产生式增可选 `x-flag`**——`ppp://x/<peerId>/<itemId>[#<episodeId>][?<params>]`；规则一句话：**`x/` 只能作为地址最外层前缀**（authority 恰为 `x`），**剥掉 `x/` 后必须是一条完整合法地址**，**剥后非法 → `BAD_PARAM`**（空 / 非完整地址 / 嵌套 `ppp://x/x/…`），**禁止嵌套、禁止把 `x` 当普通 peerId**（`x` 属单字母保留命名空间，§2.4 规则 4、PPP-A-12），大小写按 §3.3 步骤 0 小写化。② **§3.8 新增「成人标记前缀 `ppp://x/`」子节与三种形态**：条目 `ppp://x/<peerId>/<itemId>[#<ep>][?<params>]`、单源导入 `ppp://x/i/<host>/<path>[?query]`、批量导入 `ppp://x/a?src=…[&sha256=…][&label=…]`；保留路由表补三行、`i`/`a` 选择规则补「还需标注成人内容 → 外套 `x/`」、**识别顺序最外层先判 `x/`**（剥前缀后重走顺序、禁止二次剥）、形式边界与错误码口径同步补 `x` 各例。③ **语义：发行方自述，只能收紧不能放宽**——带 `x` 即按成人内容（`gray`，§7.1）处理，**即使**文档 `peer.mature=false` / `meta.mature=false`（以最严者为准）；**不带 `x` 不代表非成人**（仍以文档 `peer.mature` / `meta.mature` 为准，§7.1 口径不变）；带 `x` **不等于**用户授权，成人开关未开 → **`PEER_DISABLED`**（复用既有码）；分享地址带 `x` **MUST** 打开前提示成人内容、默认不开成人开关的客户端**应当直接拒绝**（§3.8 安全条款第 6 条）；`x` **参与门禁、不参与**缓存键与去重 / 合并键（§3.3 步骤 5）。④ **`mature` 查询参数不定义**（§3.2 增否定条款 + §3.8 废除记录）：`?mature=1` 属未知参数，必须忽略、不得据此判定成人内容，**若实现已写则删除**（无历史数据，不做兼容层）。⑤ **§3.10 只读清单增可选字段 `sources[].mature`（缺省 `false`）**：`mature: true` ⇒ `importUri` **必须**为 `ppp://x/a?…`（或无哈希单条 `ppp://x/i/…`），**禁止** `mature=1` 查询参数；示例 JSON 同步。⑥ **交叉引用**：§4.2 `peer.mature`、§5.2 `meta.mature`、§2.3 `riskLevel`、§2.4 规则 4（补「`x` 同时具有成人标记语义」）、§7.1（增 `x` 前缀行 + 「自述只收紧」核心条款），**字段本身不变**。⑦ **安全边界**：`x` 与 `sha256` 同型是**自述**——**MUST NOT** 因「不带 `x`」跳过文档校验或默认安全，也 **MUST NOT** 因带 `x` 跳过 §2.7 / §3.9 校验。**稳定错误码仍为十四个（不新增：前缀格式非法 `BAD_PARAM`、门禁 `PEER_DISABLED`）；字段口径 `0.7` → `0.8`；§3.1–§3.7 只增补、不改既有语义。** |

| 0.8.1 | 2026-12-05 | **成人导入改 `ppp://x?src=…`，删除 `ppp://x/i/…` 与 `ppp://x/a?…`（Zang 最终口径）**：① **`x` 是成人专用命名空间，靠「有无 path」区分职责**——**成人导入** `ppp://x?src=<url>[&src=…][&sha256=…][&label=…]`（authority 恰为 `x`、无 path（或仅 `/`）、只有 query；校验与 `ppp://a?…` **完全一致**：1–5 个 src、https-only、`sha256` 64hex、`label` ≤100 字符）；**成人条目** `ppp://x/<peerId>/<itemId>[#<episodeId>][?<params>]`（有 path，剥一层 `x/` 后按 §3.1 解析，带 `mature: true`）。② **删除 v0.8 的 `ppp://x/i/<host>/<path>[?query]` 与 `ppp://x/a?src=…`**：一律 `BAD_PARAM`，无历史数据、不做兼容（同 `add` 废止口径）。③ **否决「成人导入写成 `ppp://x/<host>/<path>`」**（§3.8 新增已否决条）：它与成人条目结构完全相同、无法区分（反例 `ppp://x/bilibili.vod/BV1` vs `ppp://x/cdn.jsdelivr.net/gh/…`），而「host 含点即导入」已否决。④ **`ppp://a?…` 与 `ppp://i/…` 完全不变**（非成人主形态，站点线上正在用）；落点：§3.1 增 `ppp-x-import` 产生式、§3.7 `PEER_DISABLED` / `BAD_PARAM` 触发条件补注、§3.8 保留路由表与识别顺序改写 + 废除记录与已否决条、§3.10 `mature: true` 的 `importUri` 改 `ppp://x?src=…`、§9.2 PPP-A-10 补成人导入、§3.9 `sha256` 归属补成人导入。**稳定错误码仍为十四个（不新增）；字段口径仍为 `0.8`（修订号仅属文档层面）。** |

| 0.8.2 | 2026-12-05 | **导入目标主机禁单标签（Kevin 批准，防条目地址误写成导入被误报成下载失败；同版本内修正：不以已知 peerId 名单判定）**：① `ppp://i/<host>/<path>` 剥出的主机**单标签（不含 `.`）→ `INVALID_URI`**（反例 `ppp://i/example/a.json`）——https 目标的主机必然带点（域名或 IPv4）或为 IPv6 字面量（已单独拒），单标签只可能是把条目地址误写成导入；② **校验为纯语法，不以已知 peerId 名单判定**——不内置「现役条目 peerId」（`bilibili.vod`、`fanmingming-iptv`、`hghub.huangguo`）黑名单、不判「后缀是不是公共顶级域」，`ppp://i/bilibili.vod/BV1` → **合法单源导入** `https://bilibili.vod/BV1`（`ppp://i/a.vod/BV1` 同判），解析层不得依赖客户端已安装什么；条目地址误写成 `ppp://i/…` 而抓取 404 时的归因交给 `UPSTREAM_ERROR`（`detail` 附「若这是条目地址，请改用 ppp://<peerId>/<itemId>，不要加 ppp://i/」）；③ 同口径到成人导入 `ppp://x?src=…` 的每个 `src`：单标签主机 → **`BAD_PARAM`**（**参数值非法**，不是路径语法；`ppp://a?src=` 同情形按既有路由语法口径仍 `INVALID_URI`）；④ **既有拒绝一律不变**：`localhost`、字面 IP、回环 / 内网 / `.local` 等仍按 §7.5 既有策略报 `INVALID_URI`（不重复判、不改文案），条目标题与 §3.8 其它规则不动。落点：§3.7 `INVALID_URI` / `BAD_PARAM` 触发条件补注 + 保留路由复用本表注、§3.8 `i` 形式校验黑名单 bullet、`a` 规则 7、导入链路硬规定 2、形式边界、成人导入规则 7、§0.2 与 §9.4 版本号。**稳定错误码仍为十四个（不新增）；字段口径仍为 `0.8`（修订号仅属文档层面）。** |

### B.1 v0.2.1 定点修订明细（R1–R8 与作废条款）

| 裁决 | 落点（章节 / 条款） | 处置 |
| --- | --- | --- |
| **R1 熔断参数** | §6.3、PPP-R-04 | **修订 + 作废**：作废「打开冷却 30s」「失败冷却翻倍上限 300s」及 PPP-R-04 中对应数值。作废原因：偏离原始需求文档。引用来源：原始需求文档（任务书），经 Zang 裁决 R1。现行值：连续失败 5 次 → 冷却 60s；半开允许 1 次试探；失败冷却翻倍，封顶 600s。 |
| **R2 `enabled` 缺省** | §0.1（builtin 术语）、§2.3、§2.4、§7.2、新增 PPP-M-17、修订 PPP-X-02 | **修订 + 作废 + 新增**：作废 §2.4 第 2 条「`enabled` 缺省 = `true`」的无条件表述。现按 `builtin` 判定：`builtin:true` ⇒ true；用户源（`builtin:false`）⇒ false，且首次启用必须经过显式确认；与成人二次确认是两个独立状态，禁止合并为一个布尔。 |
| **R3 `viewTtlSec`** | §2.3、§5.2、§6.4、修订 PPP-R-06 | **修订（正式采纳）**：`meta.viewTtlSec` 与清单 `viewTtlSec` 作为可选扩展正式采纳；未声明时默认 home/feed/catalog 60s、categories 600s、detail 300s；Runtime 实际 TTL 不得长于声明值；`0` 表示不缓存；标注兼容扩展（HPP 宿主忽略未知字段）。 |
| **R4 L0 `next`** | §4.2、§4.5、§4.6、修订 PPP-S-02、新增 PPP-S-16、PPP-S-17 | **修订 + 新增**：`next` 必须是对外可用的下一份文档 URL（按当前文档最终 URL 解析相对路径），`null` 表示结束，禁止暴露内部偏移量；硬上限 50 页 / 5000 条；本地搜索必须声明「仅覆盖已加载部分」。 |
| **R5 网络出口策略** | §7.5（整节扩充）、§2.5、§4.3、§5.3、修订 PPP-X-07、新增 PPP-X-10 | **修订 + 新增**：仅 https；http 仅在显式 allowHttp 且禁止 https→http 降级；拒绝非 http(s) scheme、userinfo、回环/内网/链路本地/单标签主机（含整数字面量 IP 与十六进制字面量 IP）；重定向后对最终 URL 重校验；校验必须发生在代理改写之前；违反抛确定性错误码。**（`allowHttp` 口径更正见本表「R5 更正」行。）** |
| **R6 协议/版本闸门** | §0.2、§2.2、§2.3、§2.5、§2.7、§5.2、§6.1、修订 PPP-M-07、PPP-M-10、PPP-H-17、新增 PPP-M-16 | **修订 + 新增**：插件 `meta.protocol` 必须为 1（缺失视为 1 但记 warn，存在且 ≠1 拒绝）；清单 `protocol` 只接受 hpp/ppp/ppp-static，未知值拒绝该条（禁止强归 hpp）；`pppVersion` 主版本必须为 0；清单 `entry.version` 与 `meta.version` 不一致则导入失败。 |
| **R7 隔离三级** | §1.3、§7.4（整节重写）、修订 PPP-X-06、新增 PPP-X-11 | **修订 + 新增**：三级口径 L2-worker（浏览器默认，独立 realm + 仅注入冻结的 hg）/ L2-native（原生壳自建，PPP 不对 native 隔离负责）/ L0-static（唯一无代码档，天然安全）；明确能挡（读宿主 DOM/存储/token）与挡不住（源知道你请求了什么；独立 realm 仍可发起网络请求）；hg 由「应当冻结」收紧为必须冻结；删除一切「VM 级沙箱」暗示（PPP-X-08 保留为禁止性条款）。 |
| **R8 交付口径分级** | 修订 §9.3、新增 §9.4、新增 `docs/PPP.backlog.md`、勘误 §9.1 用例 7 | **修订 + 新增**：v0.2.0-preview MUST 集合 = 11 条验收用例 + 4 个阻断项 + README；其余 31 偏离 / 35 缺失逐条列入 backlog（逐条引用 conformance.md 条目编号，不合并）；未入集合的条款实现缺失不算违约，但不得对外宣称全量兼容。 |
| **R5 更正（`allowHttp` 口径）** | §7.5（协议与 scheme、目标主机）、§2.5、附 B.1 本行 | **修订**：作废 v0.2.1 初版「`allowHttp` 白名单仅限 `http://localhost` / `127.0.0.1` / `[::1]`」的表述。**作废原因：与实现及原裁决不一致**（`packages/core/src/net.ts` 的 `FetchPolicy` 仅以 `allowHttp` 放行任意明文 `http`，主机放行由独立的 `allowPrivateHosts` 承担）。现行口径：`allowHttp` 是开发模式开关（默认关闭），语义为「放行任意明文 `http`」，**不做主机白名单**；`https → http` 降级在任何情况下禁止（含 `allowHttp` 已打开时）；回环/内网/链路本地/单标签主机由 `allowPrivateHosts` 控制，与 `allowHttp` **正交**，第三方源禁止同时打开两者，打开时 UI 必须标注「非加密来源」。 |
| **Q3 `protocol:"ppp"` 下游语义（定稿）** | §2.3、§6.1 步骤 4 | **澄清（无实现变更）**：清单 `protocol:"ppp"` 本版**识别并保留**、不拒绝、不强归 `hpp`；但本版**无对应模块格式**，故加载时该条以 **`UNSUPPORTED`** 失败，其余条目不受影响。 |
| **Q4 出口违规错误码（定稿）** | §7.5（校验时机与错误码） | **修订 + 列入**：**初始目标违规 ⇒ `INVALID_ARGUMENT`，不计熔断失败**；**重定向后目标违规 ⇒ `UPSTREAM_CHANGED`，计入熔断失败**；两者均不重试、均抛确定性错误码。 |

> Schema 同步说明：R6 使清单 `protocol` 合法值扩为 `hpp`/`ppp`/`ppp-static`，而 `docs/schemas/ppp-manifest.schema.json` 的枚举曾为 `hpp`/`ppp-static`。**该遗留问题已按 Q1 裁决收口**：Schema 枚举已同步为 `hpp`/`ppp`/`ppp-static`，与 §2.3/§0.2 一致；原 6 份样本均未显式携带 `protocol`（缺省 `hpp`），枚举扩充**不使任何正/负样本失效**，故 `docs/schemas/validate.mjs` 仍为 8 passed、未增删样本。R4/R5 经评估不需要改 Schema：`next` 的「URL vs 偏移量」语义无法用 pattern 区分，出口策略属运行时行为、`^https?://` 与条件式 `allowHttp` 相容。

### B.2 v0.4 废弃条款（v0.3 / v0.3.1）—— 已于 v0.5 全部回退

v0.4 曾废弃下列 v0.3 / v0.3.1 条款；**v0.5 已把下列条款全部回退（恢复）**——Kevin 裁决推翻 v0.4 的精简（原话：「我思考还是保留 https 源地址的 scheme 吧，包括 peerId 命名空间、条目片段、参数、保留路由吧。否则 ppp 这种新的协议，特点和优势在哪里呢？」）：**精简让 `ppp://` 失去协议级寻址、条目/分集深链、协议参数与保留导入路由，协议只剩一个 scheme 前缀，特点与优势无从谈起**。因此 **v0.4 的精简条款本身自 v0.5 起废弃（已回退）**，下表保留作历史记录、每行处置即为「已回退」，原因列为 v0.4 当时的理由（该理由已被推翻）。v0.4 中**唯一保留**的是 §2.2 / §4.2 `mirrors` 字段与 §3.3 镜像回退。另：v0.3.1 保留路由旧写法 `ppp://import?url=…` 已于 v0.5 改为 path 形式 `ppp://i/<path>[?query]`（§3.8），见表末两行。

| 旧条款 | 处置 | 原因 |
| --- | --- | --- |
| §3.1 旧 `ppp-uri` 产生式（`ppp://` + peer 段 + `/` + item 段 + 可选 `#episode-id` + 可选 query） | **已回退**（v0.5 恢复） | `ppp://` 只表达「导入源」，不表达条目、分集与播放地址；新形式见 §3.1。 |
| §3.1「保留路由前置识别」注（`import` 为保留 peerId、须先拦截再匹配 `ppp-uri`） | **已回退（改写）**：v0.5 恢复识别顺序，保留 peerId 由 `import` 改为 `i` | 保留路由整节（v0.3.1 §3.8）一度删除；v0.5 恢复 §3.8 并改为 path 形式 `ppp://i/<path>[?query]`，`i` 可匹配 `ppp-uri` 产生式，故必须先拦截（§3.1、§3.8）。 |
| §3.2 参数表（`qn` / `token` / `lang` / `ep` / `h.*`）与未知参数 `ignoredParams` | **已回退**（v0.5 恢复） | **没有协议级参数**：`?query` 是源地址自带 query，原样透传——协议层不解析、不校验、不回显。 |
| §3.3 分档解析语义（步骤 0 peerId 注册表匹配、步骤 1 `streams[]` 输出形状、步骤 2–3 L0/L1 解析、步骤 5 去重键） | **已回退**（v0.5 恢复） | v0.4 当时理由：播放取流属运行时能力（`media.resolvePlayback`），入参 `peerId` + `itemId`，不走 `ppp://`；**该理由被推翻**，v0.5 恢复分档解析并新增镜像回退。 |
| §3.6 对外 Resolver API（`resolve()`、`ResolveParams`、`ResolveResult` 的 `streams` / `ignoredParams` / `appliedParams`、HTTP `POST /api/resolve`、§3.6.3 防滥用条款） | **已回退**（v0.5 恢复） | 改为单一方法 `importUri(pppUri)`，返回 `{peer, capabilities, itemCount}`，**不返回 streams**；防滥用条款按导入语境重写为 §3.6.1。 |
| §3.7 十三个错误码中的 `UNKNOWN_PEER` / `PEER_NOT_LOADED` / `ITEM_NOT_FOUND` / `EPISODE_NOT_FOUND` / `NO_STREAMS` / `BAD_PARAM` | **已回退**（v0.5 恢复 13 码表；v0.6 起为 14 码，见附 B 0.6 行） | 只对运行时条目/分集定位与播放取流有意义；导入码表精简为 7 个码（§3.7 归属说明）。 |
| §3.8 整节（保留导入路由的语法、`url` 参数表、编解码规则、识别顺序、安全条款、示例） | **已回退**（v0.5 恢复） | 其「导入语义 / 禁止自动激活 / 预览三要素 / `forbidden` 拒绝 / 只拉文档」并入新 §3.3，其余随语法一并删除。 |
| §2.4 规则 4 后半（`import` 是保留 peerId，归一化结果为 `import` 必须拒绝注册） | **已回退（改写）**：v0.5 恢复保留 peerId，由 `import` 改为 `i` | v0.4 当时理由：不再有保留 peerId、不再有「authority = peerId」的地址命名空间；**该理由被推翻**，v0.5 恢复保留字并改名 `i`（§2.4 规则 4、§3.8），旧名 `import` 一并废弃。 |
| §3.5 旧两条（分享地址必须为可解析地址、最少 URN 形式；分享源必须用保留导入深链） | **已回退**（v0.5 恢复） | v0.4 当时理由：条目分享不走 `ppp://`；分享源改由 PPP-A-11 规定为 `ppp://<host>/<path>` 形式（该条款已随 v0.5 删除）；**v0.5 已恢复两条**，分享源深链改为 `ppp://i/<path>[?query]`。 |
| §9.2 PPP-A-01（分享地址必须为可解析 `ppp://` 地址、最少为 URN 形式） | **已回退**（v0.5 恢复） | v0.4 当时与新形式冲突、拟由 PPP-A-11 取代；**v0.5 已恢复 PPP-A-01**，PPP-A-11 已删除。 |
| §9.2 PPP-A-10（分享源必须用保留导入深链） | **已回退（改写）**：v0.5 恢复，深链改用 `ppp://i/<path>[?query]` | v0.4 当时理由：保留路由不存在、拟由 PPP-A-11 取代；**v0.5 已恢复 §3.8 与 PPP-A-10**（`i` 形式），PPP-A-11 已删除。 |
| §0.2「0.3 不升主版本的理由（向后兼容）」 | **已回退**（v0.5 恢复） | v0.4 当时改为「破坏性仅限地址形式 + M0 冻结候选未签署」；**v0.5 恢复向后兼容口径**并改写为「0.5 不升主版本的理由（回退 + 向后兼容）」（§0.2）。 |
| §7.3 旧「分享/导出条目必须带完整 `ppp://` 可解析地址并经 Resolver 解析」 | **已回退**（v0.5 恢复） | v0.4 当时改为分享**源**必须带 `ppp://` 源地址、经 `importUri` 导入；**v0.5 恢复原条**（分享/导出条目带可解析地址、经 Resolver 解析，§7.3）。 |
| v0.3.1 保留路由旧写法 `ppp://import?url=<百分号编码后的绝对 https URL>`（`import` 保留 peerId + 必填 `url` 参数 + 整体百分号编码） | **已废弃（v0.5 改写）** | 定稿改为一字母保留 peerId + path 形式 `ppp://i/<path>[?query]`（§3.8）：`ppp://i/` 之后的 path/query 只解码一次、前拼 `https://` 即源地址，免去整体百分号编码；旧写法实现不得再支持。 |
| §3.2 识别与归一化（`ppp:`→`https:` 逐字节映射、取消 peerId 小写化、query 原样透传、无协议级参数）与 §3.1「等价性」三条推论 | **已回退**（v0.5 恢复） | 与恢复的 §3.1 地址语法、§3.2 参数表、§3.3 分档解析不并存；v0.5 回到 v0.3.1 的 peerId / 参数语义。 |
| §1 术语表 `Resolver` 条目（改为「已废弃 / 导入接口 `importUri()`」） | **已回退**（v0.5 恢复） | v0.5 恢复 Resolver 契约（§3.6 `resolve()` + `POST /api/resolve`）与 §3.7 十三个错误码（v0.6 起为十四个，见附 B 0.6 行）。 |
| 外部提议「`host` 含 `.` 即视为导入（scheme 互换）」「`ppp://i` 形式携带 `name`/`kind`/`sha256` 参数」「页面侧对 url 做 HEAD 可达性检查并当作安全保证」 | **不采纳（v0.5 明确否决，见 §3.8）** | peerId 字符集本身允许点号（现役源 `bilibili.vod`、`hghub.huangguo`），「含点=导入」会把 `ppp://bilibili.vod/BV1xx` 误判成导入 `https://bilibili.vod/BV1xx`、条目寻址直接失效——只有 `peerId === "i"` / `"add"` 是保留导入口（**v0.7.1 起：保留导入口为 `i` / `a`、`add` 废止，元数据参数改走 `ppp://a?src=&sha256=&label=`，见 §3.8**）；元数据参数改走 `ppp://add?src=&label=&sha256=`；HEAD 检查不是安全保证，客户端仍必须自行校验并抓取。 |

## 附 C 源码核实补充约束（评审文档未覆盖）

以下各条均由基线源码或 `sim.test.mjs` 直接读出，评审文档未提及，但会直接影响桥接正确性：

1. **`hg.http.fetch` 的选项面比评审表大得多**：真实插件使用 `responseType`（`'json'`/`'text'`）、`timeoutMs`、`retry`、`maxBytes`、`credentials`、`redirect`、`body:{json}`、`query`。按评审表只实现 `{url,method,query,body,headers,signal}` 会让 `responseType:'text'` 的页面抓取失败、`maxBytes` 与 `redirect:'manual'` 失效，直接改变插件行为（§5.3、PPP-H-02）。
2. **错误码表不完整**：`sim.test.mjs` 断言 `AUTH_REQUIRED`、`AUTH_EXPIRED`、`CONTENT_LOCKED`、`NOT_FOUND`、`NETWORK`、`RATE_LIMITED`、`UPSTREAM_ERROR` 必须原样传播；评审只列 6 个。Runtime 若不识别，会把「需登录」当可重试错误反复打（§5.12）。
3. **能力函数可以是同步的**：`catalog.getCategories()` 无参、直接返回数组、不用 `ctx`；桥接若假定 Promise 会得到 `undefined.then`（PPP-H-15）。
4. **两个能力返回裸数组**：`endpoints.list` 与 `catalog.getCategories` 不是 `Page` 形状；统一按 `{items,next}` 解包会得到空列表（PPP-H-08）。
5. **`detail` 有评审未列的字段**：`interaction{liked,favorited}`、`publishedAt`（epoch ms）、`year`；`episode` 有 `episodeNumber`（原始集号，缺集时与 `index` 不同）。丢弃会丢失已赞/已藏状态（§5.10）。
6. **`home` 的 `more` 是布尔不是游标**，且只有 `sectionId:'latest'` 支持 `listSection`；其余分区调用 `listSection` 返回 `NOT_FOUND`（§5.9）。
7. **插件对 401/404/429 自行映射**；宿主若在 `ok:false` 时抛错，插件永远拿不到 `status`，映射逻辑失效（§5.3、PPP-H-03）。
8. **`hg.endpoint.current` 允许为 `null`**：模拟宿主默认就是 `null`，插件用 `current ? ... : MAIN` 兜底。桥接强制注入对象会掩盖「无线路」状态（§5.6）。
9. **插件对非法游标静默回退第 1 页**（`cursorPage` 的 `catch` 返回 1）。Runtime 若「校验游标合法性」会改变这一行为，造成重复页（PPP-R-08）。
10. **插件自身已用 `retry:1`**（`apiGet`），Runtime 再叠加重试会造成请求放大与限流（§5.12 第 4 条）。
11. **`timeoutMs` 会被 deadline 截断**：`sim.test.mjs` 用虚拟时钟断言第二次串行请求的 `timeoutMs` 从 15000 降到 8000，说明宿主必须按剩余预算收紧，而不是照抄插件传值（§5.3、PPP-H-04）。
12. **`body` 是嵌套形状 `{json: ...}`**，不是直接放对象；桥接按普通 body 序列化会发出错误载荷（§5.3）。
13. **AES 变换的 key/iv 是 Base64(UTF-8)**，不是 hex；宿主实现按 hex 解会得到错误密钥（§4.4、§5.5）。
14. **`hg.storage.get` 返回已反序列化值**，不是 JSON 字符串；桥接再 `JSON.parse` 会抛错（§5.4）。
15. **`comments` 的 `target.episodeId` 可省略**，插件缺省为第 1 集；Runtime 不要强行补 `episodeId`（§5.9）。