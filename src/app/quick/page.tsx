import Link from "next/link";

export const metadata = {
  title: "PPP 速查（实现者向）",
  description:
    "PPP 实现者速查：地址的三种写法（两大类）、字母表与 rate、四条不变量、14 个错误码、sha256 三条硬口径、导入安全与 /api/sources.json 字段。",
};

// 静态速查页：无客户端 JS，代码块用 <pre>（纯 CSS 高亮/滚动），章节标题旁链回 /spec 对应锚点。
// 锚点 id 由 site/src/lib/spec.ts 的 rehype-slug 生成（与 /spec 页同一套规则）。

type SecProps = {
  id: string;
  title: string;
  specId?: string;
  specLabel?: string;
  children: React.ReactNode;
};

function Sec({ id, title, specId, specLabel, children }: SecProps) {
  return (
    <section className="q-sec">
      <h2 id={id}>
        {title}
        {specId ? (
          <a className="q-to-spec" href={`/spec#${specId}`}>
            → 全文 {specLabel}
          </a>
        ) : null}
      </h2>
      {children}
    </section>
  );
}

function Code({ children }: { children: string }) {
  return (
    <pre className="q-pre">
      <code>{children}</code>
    </pre>
  );
}

// 纯文本数据串（表格描述、表头）里的技术标识符 → 行内 <code>。
// 正文已手写 <code>，这里只兜底不带标记的字符串；长词在前，避免 ppp 被 ppp://… 抢先截断。
const IDENTIFIERS = [
  "ppp://<导入字母>?src=…&id=k3m9x2qa",
  "Access-Control-Allow-Origin",
  "Cache-Control",
  "episodes[]",
  "SHA256_MISMATCH",
  "UPSTREAM_ERROR",
  "INVALID_URI",
  "content-type",
  "contentType",
  "ctx.deadline",
  "trustWeight",
  "timeoutMs",
  "riskLevel",
  "importUri",
  "episodeId",
  "allowHttp",
  "peerId",
  "itemId",
  "sha256",
  "enabled",
  "forbidden",
  "fragment",
  "ppp-static",
  "mature",
  "rate",
  "lang",
  "null",
  "true",
  "false",
  "host",
  "path",
  "query",
  "https",
  "token",
  "src",
  "pct",
  "qn",
  "hpp",
  "ppp",
  "y/z",
  "u/v/w/x",
  "{u,v,w,x}",
  "h.*",
]
  .sort((a, b) => b.length - a.length)
  .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

const IDENT_RE = new RegExp(`(?:${IDENTIFIERS.join("|")})`, "g");
const BOUNDARY = /[A-Za-z0-9_.-]/;

function Mono({ children }: { children: string }) {
  const parts: React.ReactNode[] = [];
  let i = 0;
  let n = 0;
  for (const m of children.matchAll(IDENT_RE)) {
    const s = m.index ?? 0;
    // 前后是标识符字符 → 是更长词的一部分（如 ppp-static 里的 ppp），跳过
    if (BOUNDARY.test(children[s - 1] ?? "") || BOUNDARY.test(children[s + m[0].length] ?? "")) continue;
    if (s > i) parts.push(children.slice(i, s));
    parts.push(<code key={n++}>{m[0]}</code>);
    i = s + m[0].length;
  }
  parts.push(children.slice(i));
  return <>{parts}</>;
}

const ERRORS: [string, string][] = [
  ["INVALID_URI", "地址语法非法：裸条目、首段非单个小写字母、y/z、字母与形态不符、段数/fragment/pct 不合"],
  ["UNKNOWN_PEER", "peerId 小写归一后不在注册表"],
  ["PEER_DISABLED", "源 enabled=false 或 riskLevel=forbidden；NC-17 字母（u/v/w/x）而成人开关未开"],
  ["PEER_NOT_LOADED", "已注册但文档/模块未加载、加载失败或熔断打开（可重试）"],
  ["ITEM_NOT_FOUND", "文档/详情中无该 itemId（大小写敏感）"],
  ["EPISODE_NOT_FOUND", "episodeId 不在 episodes[] 且回退取分集失败"],
  ["BAD_PARAM", "参数取值非法：qn/lang 非法、h.* 非白名单、缺 src、src>5、src 非 https、sha256 格式不符"],
  ["NO_STREAMS", "结构合法但经出口策略 / allowHttp / 格式过滤后为空"],
  ["UPSTREAM_ERROR", "上游失败：非 2xx、content-type 非 JSON 类、长度超限、5xx、镜像全部回退失败"],
  ["UPSTREAM_CHANGED", "返回体不可解析 / 字段结构不符（哈希不符不属本码）"],
  ["SHA256_MISMATCH", "前置三检通过后，声明 sha256 ≠ 响应体原始字节的 SHA-256（仅导入链路）"],
  ["RATE_LIMITED", "本地 120 次/分钟、Resolver 限流或上游 HTTP 429"],
  ["AUTH_REQUIRED", "上游 401/403，或 token 缺失 / 失效"],
  ["TIMEOUT", "超过 timeoutMs / ctx.deadline"],
];

const LIST_FIELDS: [string, string][] = [
  ["ppp", "清单遵循的 PPP 版本，当前 \"1.0\"（主版本必须为 1）"],
  ["name", "展示名"],
  ["rate", "评级字母（a–x），清单唯一评级字段，必须等于 importUri 首段字母"],
  ["mature", "由 rate 派生：rate ∈ {u,v,w,x} ⇔ true；不是第二个真相源"],
  ["importUri", "可直接消费的导入地址，一律 query 形态 ppp://<导入字母>?src=…（v1.1 起带 &id=）"],
  ["id", "源登记侧分配的稳定源标识 sourceId（^[a-z0-9]{8}$，v1.2）；仅用于本地「新增 / 更新」判定"],
  ["sha256", "源文档响应体原始字节的 SHA-256；null = 未声明，不等于校验通过"],
  ["url", "媒体源原始地址（https 绝对地址）"],
  ["peerId", "目标源 peerId，可为 null（拉取后才知道）"],
  ["contentType", "开放短标签（vod/comic/live…），仅 UI 分组提示"],
  ["protocol", "\"hpp\" | \"ppp\" | \"ppp-static\"，未知值拒绝该条目"],
  ["trustWeight", "相对信任权重，仅排序提示，不替代 riskLevel 判定"],
];

export default function QuickPage() {
  return (
    <div className="q-page">
      <style>{`.q-page .q-pre {
  max-width: 100%;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  overflow-x: auto;
}
.q-page .q-tbl {
  display: block;
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  margin: 10px 0;
  -webkit-overflow-scrolling: touch;
}
.q-page .q-tbl .q-table {
  display: table;
  width: 100%;
  max-width: none;
  min-width: 480px;
  margin: 0;
  overflow: visible;
}`}</style>
      <p className="q-lead">
        <strong>实现者向速查</strong>：1–2 页讲完地址形态、字母表、<code>rate</code>、错误码、哈希校验、导入安全与站点清单字段。
        全文（唯一真相源）在 <Link href="/spec">/spec</Link>（版本以该页顶部为准）；每节标题右侧的「→ 全文 §x」直达对应条款。
      </p>

      <Sec id="forms" title="一、地址的三种写法（两大类）" specId="31-可解析地址语法" specLabel="§3.1">
        <p className="q-note">
          <strong>两大类 = 条目 / 导入</strong>；导入有两种写法（<code>query</code> 形、<code>path</code> 形），故写法共三种 —— 下面三行即三种写法。
        </p>
        <Code>{`条目  ppp://<条目字母>/<peerId>/<itemId>[#ep][?qn=&token=&lang=&ep=&h.*]
导入  ppp://<导入字母>?src=…[&src=…][&sha256=…][&label=…][&id=k3m9x2qa]
      ppp://<导入字母>/<host>/<path>[?query]`}</Code>
        <ul className="q-list">
          <li>
            <strong>首段字母唯一决定形态、无回溯</strong>：条目字母 → 条目解析；导入字母 → 导入（字母后有 <code>/</code> 走 <code>path</code> 形态，无 <code>/</code> 走 <code>query</code> 形态）；其余一律 <code>INVALID_URI</code>。
          </li>
          <li>
            <code>scheme</code> 大小写不敏感（<code>PPP://</code> ≡ <code>ppp://</code>），<strong>字母必须小写</strong>；<code>peerId</code> 小写化后匹配注册表，<code>itemId</code> / <code>episodeId</code> 大小写保真。
          </li>
          <li>
            <code>#ep</code> 与 <code>?ep=</code> <strong>二选一</strong>，同现 → <code>INVALID_URI</code>；<code>token</code> 禁止入日志/缓存键，回显一律 <code>&lt;redacted&gt;</code>；未知参数忽略但列入 <code>ignoredParams</code>（无 <code>v</code> 参数、<strong>无 <code>mature</code> 参数</strong>）。
          </li>
          <li>
            导入整串 <strong>≤ 4096</strong>；<code>path</code> 形态的 <code>?query</code> 全属媒体源原始地址本身，<strong>不提取任何协议参数</strong>（<code>sha256</code> 只能挂 <code>query</code> 形态）。
          </li>
        </ul>
        <Code>{`ppp://b/hghub.huangguo/BV1xx411c7mD?qn=720   ; 条目：peerId/itemId/参数
ppp://a/my-shorts/w1#3                        ; 分集：fragment 形式
ppp://c?src=https%3A%2F%2Fcdn.example.com%2Fm.json&sha256=…&label=…
ppp://c/cdn.example.com/gh/x/repo@main/manifest.json   ; path 形态（等价、无哈希）`}</Code>
      </Sec>

      <Sec id="alphabet" title="二、字母表（6 类 × 条目/导入 × 宽严）" specId="31-可解析地址语法" specLabel="§3.1">
        <div className="q-tbl"><table className="q-table">
          <thead>
            <tr>
              <th><Mono>类（由 rate 推导）</Mono></th>
              <th><Mono>rate 取值</Mono></th>
              <th>条目字母（宽 → 严）</th>
              <th>导入字母（宽 → 严）</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>未分级</td><td><code>a</code>–<code>d</code></td><td><code>a</code> → <code>b</code></td><td><code>c</code> → <code>d</code></td></tr>
            <tr><td>G 大众</td><td><code>e</code>–<code>h</code></td><td><code>e</code> → <code>f</code></td><td><code>g</code> → <code>h</code></td></tr>
            <tr><td>PG 辅导</td><td><code>i</code>–<code>l</code></td><td><code>i</code> → <code>j</code></td><td><code>k</code> → <code>l</code></td></tr>
            <tr><td>PG-13 家长指导</td><td><code>m</code>–<code>p</code></td><td><code>m</code> → <code>n</code></td><td><code>o</code> → <code>p</code></td></tr>
            <tr><td>R 限制</td><td><code>q</code>–<code>t</code></td><td><code>q</code> → <code>r</code></td><td><code>s</code> → <code>t</code></td></tr>
            <tr><td>NC-17 仅限成人</td><td><code>u</code>–<code>x</code></td><td><code>u</code> → <code>v</code></td><td><code>w</code> → <code>x</code></td></tr>
          </tbody>
        </table></div>
        <ul className="q-list">
          <li>
            条目 12 个（<code>a b e f i j m n q r u v</code>）、导入 12 个（<code>c d g h k l o p s t w x</code>），两组<strong>互不重叠</strong>；<code>y</code> / <code>z</code> 保留无含义 → 一律 <code>INVALID_URI</code>。
          </li>
          <li>
            同类内后一个字母更严；宽字母是<strong>下限不是豁免</strong>，严字母时不得更宽松放行。
          </li>
          <li>
            子字母由 <code>sha256(identity) % 2</code> 确定性选取（导入取媒体源原始地址，条目取 <code>peerId + "/" + itemId</code>），禁止随机/按时间抖动；消费侧<strong>不得</strong>因重算不符而拒收。
          </li>
        </ul>
      </Sec>

      <Sec id="invariants" title="三、四条不变量" specId="33-解析语义分档" specLabel="§3.1 / §3.3">
        <ol className="q-inv">
          <li>
            <strong>裸条目已废除</strong>——authority 必须恰是一个小写字母。
            <Code>{`✗ ppp://bilibili.vod/BV1xx411c7mD     → INVALID_URI（缺首段字母）
✓ ppp://b/bilibili.vod/BV1xx411c7mD  → 条目地址`}</Code>
          </li>
          <li>
            <strong>字母不参与身份</strong>——缓存键 / 去重键 / 源登记一律按 <code>addressIdentity</code>（剥掉首段字母），字母只影响展示与成人标记送达。
            <Code>{`✗ a/pub/1 与 u/pub/1 产生两条缓存、两条源记录、两次收藏
✓ a/pub/1 ≡ u/pub/1（同键同记录）
✓ k?src=X ≡ s?src=X（同一源，同一去重键）`}</Code>
          </li>
          <li>
            <strong>评级字段只有一个 <code>rate</code></strong>——值即评级字母，类由它推导（<code>u</code>/<code>v</code>/<code>w</code>/<code>x</code> → <code>mature = true</code>，其余 false）；<code>mature</code> 是派生布尔、不是第二个真相源；<strong>协议不判门禁</strong>，评分/同意/展示归宿主（播放器）。
            <Code>{`✗ { "rating": "NC-17", "mature": true }   // 并列两个评级字段
✓ { "rate": "x", "mature": true }          // rate 唯一真相源，mature 派生`}</Code>
          </li>
          <li>
            <strong>单字母 <code>peerId</code> 是保留空间</strong>（PPP-A-12）——首段字母永远不是 <code>peerId</code>。
            <Code>{`✗ ppp://a/p/1        → INVALID_URI（a 是条目字母，段数也不对）
✓ ppp://a/pub/1      → 条目：peerId=pub, itemId=1`}</Code>
          </li>
        </ol>
      </Sec>

      <Sec id="errors" title="四、错误码 14 个（不新增码）" specId="37-解析错误码表稳定可枚举" specLabel="§3.7">
        <p className="q-note">
          解析器<strong>只允许</strong>返回下列枚举内 14 个码，禁止 <code>INTERNAL</code> / <code>UNKNOWN</code> 冒充、禁止 <code>HASH_MISMATCH</code> 等别名；v0.6 起码集不变，v1.0 不增不减。
        </p>
        <div className="q-tbl"><table className="q-table q-err">
          <thead>
            <tr><th>码</th><th>触发条件（一句）</th></tr>
          </thead>
          <tbody>
            {ERRORS.map(([code, why]) => (
              <tr key={code}>
                <td>
                  <code>{code}</code>
                </td>
                <td>
                  <Mono>{why}</Mono>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Sec>

      <Sec id="hash" title="五、哈希校验三条硬口径" specId="39-发行方内容哈希sha256" specLabel="§3.9">
        <ol className="q-inv">
          <li>
            <strong>对「响应体原始字节」算 SHA-256</strong>——交给 JSON 解析器之前、Content-Encoding 解压之后的那份字节，不改键序、不重排空白、<strong>不重序列化</strong>；输出 64 位小写 hex，比对不区分大小写。
          </li>
          <li>
            <strong>前置三检（顺序固定，禁止颠倒）</strong>：① HTTP 状态 2xx ② <code>content-type</code> 为 JSON 类（<code>application/json</code>、<code>+json</code> 后缀…） ③ 长度未超限（超限中止、禁止截断后再算）。任一不满足 → <strong><code>UPSTREAM_ERROR</code></strong>（带具体原因），<strong>不得</strong>进入比对、<strong>不得</strong>蹭 <code>SHA256_MISMATCH</code>。
          </li>
          <li>
            <strong>不符 → 默认阻断 + 逐条显式确认可覆盖 + 留痕</strong>：不匹配即返回 <code>SHA256_MISMATCH</code>，不解析、不预览、不安装、不落盘；覆盖须同时满足——展示两组哈希前 12 位、<strong>逐条确认</strong>（禁止一键全选）、记日志（两组哈希 + 时间 + URL）、覆盖后不再自动重试校验。
          </li>
        </ol>
        <Code>{`✓ 顺序：抓取 → 三检 → 先算哈希 → 比对 → 再解析 → 再预览/安装
✗ 断网返回 HTML 错误页 → 报 SHA256_MISMATCH「内容被篡改」（应为 UPSTREAM_ERROR）
✗ 先解析/先安装再补算哈希；把不匹配降级为「仅警告」`}</Code>
        <p className="q-note">
          发行侧：必须对<strong>不可变引用</strong>（git tag / commit SHA）发布哈希；对 <code>@main</code> 等可变引用发布哈希属缺陷，提示「发布引用可变，哈希可能已过期」，<strong>不得</strong>表述为「内容被篡改」。<code>sha256</code> 防传输篡改与意外变更，<strong>不提供身份认证</strong>。
        </p>
      </Sec>

      <Sec id="import-safety" title="六、导入安全" specId="38-导入地址12-个导入字母" specLabel="§3.8">
        <ul className="q-list">
          <li>
            <strong>不得自动导入、不得自动激活</strong>：打开导入地址只进入预览，禁止直接写注册表、禁止 <code>enabled=true</code>、禁止自动加载 L1 模块；写入后仍 <code>enabled=false</code>，等用户显式启用（L1 另需二次确认）。
          </li>
          <li>
            <strong>预览必须显示来源域名</strong>（媒体源原始地址 / 最终 URL 的 <code>host</code>）——L1 导入等于远程代码安装，<code>name</code>/<code>label</code> 可伪造而域名不能；未展示域名不得提供「确认导入」。同时须展示名称、协议/档位、评级（<code>rate</code> 字母及类）、风险等级、来源 URL 与内容哈希。
          </li>
          <li>
            <strong><code>forbidden</code> 风险级直接 <code>PEER_DISABLED</code></strong>：任一条目 <code>riskLevel = forbidden</code> → 拒绝该条目、不进入可确认状态；<code>gray</code> 仍须成人开关 + 二次确认。
          </li>
          <li>
            批量 <code>src</code>（1–5 条）<strong>逐源独立</strong>：每条单独预览确认，单条失败不回滚其他条；禁止因批量跳过预览或静默安装。
          </li>
        </ul>
      </Sec>

      <Sec id="sources-json" title="七、站点清单 /api/sources.json 字段" specId="310-只读源清单站点实现约定" specLabel="§3.10">
        <div className="q-tbl"><table className="q-table">
          <thead>
            <tr><th>字段</th><th>语义</th></tr>
          </thead>
          <tbody>
            {LIST_FIELDS.map(([f, d]) => (
              <tr key={f}>
                <td>
                  <code>{f}</code>
                </td>
                <td>
                  <Mono>{d}</Mono>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <p className="q-note">
          另有必填 <code>generatedAt</code>、<code>sources[]</code> 与可选 <code>srcPpp</code>、<code>ratingLabel</code>、<code>description</code>、<code>homepage</code>；只读、无鉴权、<code>Access-Control-Allow-Origin: *</code>、<code>Cache-Control: public, max-age=60</code>。
          <strong>同一 URL 重复提交 → HTTP 409 <code>DUPLICATE_SOURCE</code></strong>（按 <code>addressIdentity</code> 查重，文案须带「已存在，当前分级为 X」；不同字母提交不得产生第二条记录）。
        </p>
      </Sec>

      <Sec id="deprecated" title="八、旧形态全废（一行清单 + 一行结论）" specId="31-可解析地址语法" specLabel="§3.1">
        <Code>{`裸条目 ppp://<peer>/<item>、ppp://a?src=…、ppp://i/<host>/<path>、ppp://x/<peer>/<item>、ppp://add?…、ppp://import?url=…
→ 一律 INVALID_URI，客户端不得识别、不得生成；?mature=1 从未定义、禁止实现。`}</Code>
      </Sec>

      <Sec id="short-link" title="九、源短链（根路径直达）" specId="310-只读源清单站点实现约定" specLabel="§3.10">
        <Code>{`形态  https://love3p.com/<sourceId>      ; sourceId 直接顶在域名后（不是 /s/<id>）
跳转  302 → 该源当前的 ppp:// 导入地址（含 &id=<sourceId>）；不存在 / 非 active → 404
缓存  每次访问现查现发 Cache-Control: no-store（地址会因备域 / 重发而变，绝不用 301、不缓存）`}</Code>
      </Sec>

      <Sec id="mirror" title="十、备用域名 m=（容灾）" specId="32-参数表" specLabel="§3.2">
        <Code>{`形态  ppp://<导入字母>?src=<主地址>&m=<备1>&m=<备2>&sha256=<hex64>&id=<sourceId>
顺序  src（全部）→ m（按声明序）→ sha256 → id   ；生成侧固定，解析侧不得因顺序拒绝
硬线  m 必须与 sha256 同现（否则无法证明是同一份内容）；每个 m 必须是绝对 https、禁 fragment
身份  加 / 删 m 不改变 addressIdentity —— 仍是同一个源，不会多出一条记录、不分裂缓存`}</Code>
        <ul className="q-list">
          <li>
            <strong>加域后地址会变</strong>：导入地址里多了 <code>&amp;m=…</code>，所以<strong>要重新导入一次</strong>播放器；
            已导入的旧地址仍指向同一源（不带新备域），不会失效。
          </li>
          <li>
            <strong>回退顺序</strong>：主 <code>src</code> → 各 <code>m</code>（按声明序）；每个候选独立跑前置三检 + 哈希校验，
            主 <code>src</code> 不符即 <code>SHA256_MISMATCH</code> 且不回退，备选不符只作废该候选。
          </li>
          <li>
            <strong>站点侧计价</strong>：第 1/2/3/5/8… 条按斐波那契扣 FUEL，<b>扣了不退</b>；
            任何登录用户都可加；**只校验域名格式，不校验镜像内容**（风险自担），提交时只会自动补 `https://`。
          </li>
          <li>
            <strong>长度双限</strong>：生成方整串编码后 ≤2048（超长不得输出）；本站只在 ≤800 时出二维码，
            更长的地址只给「复制」与短链。
          </li>
        </ul>
      </Sec>

      <p className="q-foot">
        本页只是索引与速查，<strong>规范全文以 <Link href="/spec">/spec</Link> 顶部标明的版本为准</strong>；冲突时以全文为准。
      </p>
    </div>
  );
}
