/**
 * `ppp://` 深链——**站点侧本地实现**。当前站点使用的导入深链是保留字形式：
 *
 *     ppp://i/<host>[:port]/<path>[?query]   ← buildImportUri / parseImportUri（页面只用这个）
 *
 * 旧的「https 只换 scheme」形式（`toPppUri` / `fromPppUri`）仅保留实现与自检，
 * 页面不再生成：
 *
 *     ppp://<host>[:port]/<path>[?query]   ≡   https://<host>[:port]/<path>[?query]
 *
 * 为什么不用 `@ppp/core`：本站点的 Vercel Root Directory 是 `site/`，`../packages`
 * 不会随构建上传，任何 `file:../packages/*` 的 workspace 依赖都会在构建期
 * `module_not_found`。因此这里独立实现一份**契约相同**的最小逻辑（只换 scheme +
 * 主机校验），与 `packages/core/src/uri.ts` 保持逐字节一致的行为。
 *
 * 校验（不通过一律抛错，绝不静默修复）：
 * - scheme 必须是 https / http（`toPppUri`）或 ppp（`fromPppUri`）
 * - 空 host、无 path、authority 含 userinfo（`@`）、任何 `#fragment`
 * - 回环 / 内网 / 链路本地 / 保留主机、单标签主机名
 *
 * 注意：path 里的 `@` 合法（jsDelivr 的 `/gh/user/repo@main/...`），只有 authority
 * 里的 `@` 是 userinfo。
 */

const RAW_SPACE_RE = /[\u0000-\u0020\u007f]/;
const PORT_RE = /^\d{1,5}$/;
const IPV6_LITERAL_RE = /^\[[0-9A-Fa-f:.]+\]$/;

/** 必须按 IPv4 网段拦下的保留地址（base, prefix）。 */
const BLOCKED_V4: Array<[number, number]> = [
  [0x00000000, 8], // 0.0.0.0/8
  [0x0a000000, 8], // 10/8
  [0x64400000, 10], // 100.64/10
  [0x7f000000, 8], // 127/8
  [0xa9fe0000, 16], // 169.254/16
  [0xac100000, 12], // 172.16/12
  [0xc0a80000, 16], // 192.168/16
  [0xc6120000, 15], // 198.18/15
  [0xe0000000, 4], // 224/4 multicast
  [0xf0000000, 4], // 240/4 reserved
];

const BLOCKED_SUFFIXES = ['.local', '.internal', '.localhost', '.home.arpa', '.localdomain'];

function throwInvalid(detail: string): never {
  throw new Error(`ppp:// 地址非法：${detail}`);
}

function ipv4ToInt(host: string): number | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return null;
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function v4Blocked(value: number): boolean {
  return BLOCKED_V4.some(([base, prefix]) => {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return ((value & mask) >>> 0) === ((base & mask) >>> 0);
  });
}

/** IPv6 只拦回环 / 链路本地 / 唯一本地 / 组播与 IPv4 映射（够站点用）。 */
function v6Blocked(raw: string): boolean {
  const host = raw.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === '::' || host === '::1') return true;
  if (/^::ffff:/.test(host)) return true;
  if (/^fe[89ab]/.test(host)) return true; // fe80::/10
  if (/^f[cd]/.test(host)) return true; // fc00::/7
  if (/^ff/.test(host)) return true; // 组播
  return false;
}

function hostRejectReason(hostname: string): string | null {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return '主机名为空';
  if (host.startsWith('[') || host.includes(':')) {
    return v6Blocked(host) ? 'IPv6 回环 / 内网 / 链路本地地址' : null;
  }
  const v4 = ipv4ToInt(host);
  if (v4 !== null) return v4Blocked(v4) ? '内网 / 回环 / 保留 IPv4' : null;
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return '整数 / 十六进制 IP 写法';
  if (host === 'localhost' || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return '回环 / 内网主机名';
  }
  if (!host.includes('.')) return '单标签主机名';
  return null;
}

/** 拆 authority → hostname（去端口；IPv6 保留方括号），并校验主机黑名单。 */
function checkAuthority(authority: string): void {
  if (authority.includes('@')) throwInvalid('禁止 userinfo（authority 含「@」）');
  let hostname = authority;
  if (authority.startsWith('[')) {
    const end = authority.indexOf(']');
    if (end < 0) throwInvalid('IPv6 字面量缺少「]」');
    hostname = authority.slice(0, end + 1);
    if (!IPV6_LITERAL_RE.test(hostname)) throwInvalid('IPv6 字面量非法');
    const rest = authority.slice(end + 1);
    if (rest) {
      if (!rest.startsWith(':')) throwInvalid('authority 非法（「]」后只能是「:port」）');
      checkPort(rest.slice(1));
    }
  } else {
    const colon = authority.indexOf(':');
    if (colon >= 0) {
      if (authority.indexOf(':', colon + 1) >= 0) throwInvalid('IPv6 字面量必须加方括号');
      checkPort(authority.slice(colon + 1));
      hostname = authority.slice(0, colon);
      if (!hostname) throwInvalid('主机名为空');
    }
  }
  const reason = hostRejectReason(hostname);
  if (reason) throwInvalid(reason);
}

function checkPort(port: string): void {
  if (!PORT_RE.test(port)) throwInvalid('端口非法（仅允许 1-5 位数字）');
  const value = Number(port);
  if (value < 1 || value > 65535) throwInvalid('端口超出 1-65535');
}

/** 校验并拆分 scheme 之后的部分（两处入口共用）。 */
function splitRest(rest: string): { host: string; path: string } {
  if (!rest) throwInvalid('空地址：scheme 之后没有 host');
  if (rest.includes('#')) throwInvalid('禁止 fragment（「#」必须编码为 %23）');
  const qAt = rest.indexOf('?');
  const head = qAt >= 0 ? rest.slice(0, qAt) : rest;
  const slashAt = head.indexOf('/');
  if (slashAt < 0) throwInvalid('缺少 path（必须形如 ppp://<host>/<path>）');
  const authority = head.slice(0, slashAt);
  const path = head.slice(slashAt);
  if (!authority) throwInvalid('主机名为空');
  if (RAW_SPACE_RE.test(authority) || RAW_SPACE_RE.test(path)) {
    throwInvalid('含未编码的空白 / 控制字符');
  }
  checkAuthority(authority);
  return { host: authority, path };
}

/** https 源地址 → `ppp://` 深链（只换 scheme，其余原样）。 */
export function toPppUri(httpsUrl: string): string {
  if (typeof httpsUrl !== 'string') throwInvalid('需要 https 地址字符串');
  const scheme = /^(https?):\/\//i.exec(httpsUrl);
  if (!scheme) throwInvalid('只接受 http(s):// 绝对地址');
  splitRest(httpsUrl.slice(scheme[0].length));
  return `ppp://${httpsUrl.slice(scheme[0].length)}`;
}

/** `ppp://` 深链 → 等价 https 地址（只换 scheme，其余原样）。 */
export function fromPppUri(pppUri: string): string {
  if (typeof pppUri !== 'string') throwInvalid('需要 ppp:// 地址字符串');
  const scheme = /^ppp:\/\//i.exec(pppUri);
  if (!scheme) throwInvalid('scheme 必须是 ppp://');
  const rest = pppUri.slice(scheme[0].length);
  splitRest(rest);
  return `https://${rest}`;
}

/* ------------------------------------------------------------------ */
/* `ppp://i/<host>/<path>` 导入深链（保留字是一个字母 `i`）              */
/* ------------------------------------------------------------------ */

/** 导入深链前缀（保留路由 `i`，不是 `import`，也不带 `?url=` 参数）。 */
const IMPORT_PREFIX = 'ppp://i/';

/**
 * 成人导入**唯一形态**（v0.8.1 §3.8）：`ppp://x?src=…[&sha256=…][&label=…]` ——
 * authority 恰为 `x`、**无 path（或仅 `/`）**、只有 query；校验与 `ppp://a?…` 完全一致。
 * v0.8 的 `ppp://x/a?…` / `ppp://x/i/…` 已废止（v0.8.1 删除，不做兼容），遇到即抛错。
 * **禁止**生成 `?mature=1` 查询参数（§3.2 否定条款：`mature` 属未知参数）。
 */
export const ADULT_IMPORT_PREFIX = 'ppp://x?';

/** 已废止的成人旧写法（v0.8.1 删除）：只用于识别并抛错，禁止生成也禁止接受。 */
const DEPRECATED_ADULT_I_PREFIX = 'ppp://x/i/';
const DEPRECATED_ADULT_A_PREFIX = 'ppp://x/a?';

/** 成人导入 URL → 深链：`ppp://x?src=<百分号编码>`（无 path，不套 `x/`）。 */
function buildAdultImportUri(httpsUrl: string): string {
  return `${ADULT_IMPORT_PREFIX}src=${encodeURIComponent(httpsUrl)}`;
}

/** 遇到已删除的成人旧写法 → 抛错（v0.8.1 不做兼容层）。 */
function rejectDeprecatedAdult(uri: string): void {
  if (uri.startsWith(DEPRECATED_ADULT_I_PREFIX) || uri.startsWith(DEPRECATED_ADULT_A_PREFIX)) {
    throwInvalid('ppp://x/i/… 与 ppp://x/a?… 已废止（v0.8.1），成人导入必须写作 ppp://x?src=…');
  }
}

/**
 * 校验 scheme 之后的 `<host>[:port]/<path>[?query]`（结构 + 主机黑名单）。
 * 与 `splitRest` 的差别：path 里的原始空白 / 控制字符**不拦** ——
 * `buildImportUri` 会先编码再输出，`parseImportUri` 还原回来时允许它们存在。
 * authority 里的空白 / 控制字符仍然一律拒绝。
 */
function validateImportRest(rest: string): void {
  if (!rest) throwInvalid('空地址：scheme 之后没有 host');
  if (rest.includes('#')) throwInvalid('禁止 fragment（「#」必须编码为 %23）');
  const qAt = rest.indexOf('?');
  const head = qAt >= 0 ? rest.slice(0, qAt) : rest;
  const slashAt = head.indexOf('/');
  if (slashAt < 0) throwInvalid('缺少 path（必须形如 ppp://i/<host>/<path>）');
  const authority = head.slice(0, slashAt);
  if (!authority) throwInvalid('主机名为空');
  if (RAW_SPACE_RE.test(authority)) throwInvalid('authority 含未编码的空白 / 控制字符');
  checkAuthority(authority);
}

/**
 * https 源地址 → `ppp://i/<host>/<path>` 导入深链。
 *
 * 形态：`"ppp://i/" + httpsUrl 去掉 https:// 前缀`；
 * `:` `/` `@` `?` `&` `=` 等**不额外编码**，只对 path 里的非法字符
 * （空格、非 ASCII、控制字符等）做标准百分号编码 —— 所以比
 * `ppp://import?url=<百分号编码>` 短得多。
 *
 * 校验（不通过一律抛错）：只收 `https://` 绝对地址、必须有 path、
 * 禁 fragment、authority 禁空白 / userinfo、主机黑名单
 * （回环 / 内网 / 链路本地 / 保留地址 / 单标签主机名）。
 *
 * **（v0.8.1）`mature === true`** → 一律成人导入 `ppp://x?src=<百分号编码>`
 * （无 path、不套 `x/`；校验与 `ppp://a?…` 一致）；其余情况仍是 `ppp://i/…`。
 * 禁止 `?mature=1` 查询参数，也禁止再生成 `ppp://x/i/…`。
 */
export function buildImportUri(httpsUrl: string, mature?: boolean): string {
  if (typeof httpsUrl !== 'string') throwInvalid('需要 https 地址字符串');
  const scheme = /^https:\/\//i.exec(httpsUrl);
  if (!scheme) throwInvalid('只接受 https:// 绝对地址（拒绝 http / 相对路径）');
  const rest = httpsUrl.slice(scheme[0].length);
  validateImportRest(rest); // 先按原文校验（host 黑名单必须看原始 authority）
  if (mature === true) return buildAdultImportUri(httpsUrl);
  let encoded: string;
  try {
    encoded = encodeURI(rest); // 只编码空格 / 非 ASCII 等非法字符；`:/@?=&` 原样
  } catch {
    throwInvalid('地址含无法编码的字符（孤立代理项）');
  }
  return IMPORT_PREFIX + encoded;
}

/**
 * `ppp://i/<host>/<path>` 导入深链 → https 源地址（解码一次，逐字节还原）。
 *
 * 校验：path 为空 / 含 fragment / 百分号编码非法 /
 * 解码后不是合法 https 主机（回环、10.x、192.168.x、[::1]、单标签主机等）→ 抛错。
 */
export function parseImportUri(pppUri: string): string {
  if (typeof pppUri !== 'string') throwInvalid('需要 ppp://i/ 导入深链字符串');
  rejectDeprecatedAdult(pppUri); // ppp://x/i/… / ppp://x/a?… 已废止，一律抛错
  if (!pppUri.startsWith(IMPORT_PREFIX)) {
    throwInvalid('必须形如 ppp://i/<host>/<path>（保留字是一个字母 i）');
  }
  const rest = pppUri.slice(IMPORT_PREFIX.length);
  if (!rest) throwInvalid('path 为空（必须形如 ppp://i/<host>/<path>）');
  if (rest.includes('#')) throwInvalid('禁止 fragment（「#」必须编码为 %23）');
  let decoded: string;
  try {
    decoded = decodeURIComponent(rest); // 解码一次
  } catch {
    throwInvalid('百分号编码非法（如孤立的 %）');
  }
  validateImportRest(decoded);
  return `https://${decoded}`;
}

/** 是否是 `ppp://i/…` 导入深链（只做前缀 + 非空判断，不校验主机）。 */
export function isImportUri(value: string): boolean {
  return typeof value === 'string' && value.startsWith(IMPORT_PREFIX) && value.length > IMPORT_PREFIX.length;
}

/* ------------------------------------------------------------------ */
/* `ppp://a?src=…[&sha256=…][&label=…]` 批量 / 带哈希导入深链        */
/* （v0.7.1 主形式；原 `add` 形式已废止，禁止生成也禁止接受）          */
/* ------------------------------------------------------------------ */

/** `a` 形式前缀（保留路由 `a`，参数以 `src=` 开头，无 path）。 */
const BATCH_PREFIX = "ppp://a?";

/** 已废止的旧前缀：`ppp://add?` 一行 —— v0.7.1 起不再生成、不再接受，仅用于识别并抛错。 */
const DEPRECATED_ADD_PREFIX = "ppp://add?"; // 已废止

/** `src` 数量上限：1–5 条（0 条与超过 5 条一律抛错）。 */
const BATCH_MAX_SRCS = 5;

/** sha256 必须是 64 位小写 hex。 */
const BATCH_SHA256_RE = /^[0-9a-f]{64}$/;

/** `buildBatchUri` / `parseBatchUri` 的入参与解析结果。 */
export type BatchUriParts = {
  srcs: string[];
  sha256?: string;
  label?: string;
  /** （v0.8）成人标记：`true` → 最外层加 `ppp://x/` 前缀；其余（缺省 / false）不加。 */
  mature?: boolean;
};

/** @deprecated 已废止的旧名，等价于 `BatchUriParts`（保留以免外部脚本立即断）。 */
export type AddUriParts = BatchUriParts;

/**
 * https 源地址（1–5 条）→ `ppp://a?src=…[&sha256=…][&label=…]` 导入深链。
 *
 * 契约：
 * - 每个 `src` 用 `encodeURIComponent` 编码；参数顺序固定
 *   `src…（按数组顺序）&sha256&label`，缺省项整段省略；
 * - `srcs` 必须 1–5 条，超出抛错；
 * - 只收 `https://` 绝对地址（http / 相对路径抛错）；
 * - `sha256` 若给必须是 64 位小写 hex（否则抛错）；
 * - **（v0.8.1）`mature === true`** → 成人导入 `ppp://x?src=…[&sha256=…][&label=…]`
 *   （authority 恰为 `x`、无 path；校验与 `a` 形式完全一致）；**禁止**生成
 *   `mature` 查询参数，也**不再**生成 `ppp://x/a?…` / `ppp://x/i/…`。
 *
 * 不通过一律抛错，绝不静默修复（与本文件其余实现一致）。
 */
export function buildBatchUri(parts: BatchUriParts): string {
  const { srcs, sha256, label, mature } = parts ?? {};
  if (!Array.isArray(srcs) || srcs.length < 1 || srcs.length > BATCH_MAX_SRCS) {
    throwInvalid(`a 形式 src 必须是 1-${BATCH_MAX_SRCS} 条`);
  }
  const query: string[] = [];
  for (const src of srcs) {
    if (typeof src !== "string" || !/^https:\/\//i.test(src)) {
      throwInvalid("a 形式 src 只接受 https:// 绝对地址");
    }
    query.push(`src=${encodeURIComponent(src)}`);
  }
  if (sha256 !== undefined && sha256 !== null) {
    if (typeof sha256 !== "string" || !BATCH_SHA256_RE.test(sha256)) {
      throwInvalid("sha256 必须是 64 位小写 hex");
    }
    query.push(`sha256=${sha256}`);
  }
  if (label !== undefined && label !== null) {
    if (typeof label !== "string") throwInvalid("label 必须是字符串");
    query.push(`label=${encodeURIComponent(label)}`);
  }
  // 成人标记只走地址形态（v0.8.1：ppp://x?…），query 里绝不出现 mature 参数。
  const prefix = mature === true ? ADULT_IMPORT_PREFIX : BATCH_PREFIX;
  return prefix + query.join("&");
}

/**
 * `ppp://a?src=…[&sha256=…][&label=…]`（或成人 `ppp://x?src=…`）→ `{ srcs, sha256?, label? }`。
 *
 * 非法一律抛错：不是 `ppp://a?` / `ppp://x?` 前缀 / 已废止的旧前缀（见下）/ 0 条或超过 5 条 src /
 * src 非 https / sha256 非 64 位小写 hex / 空 src / fragment（「#」）。
 * 百分号编码非法同样抛错。`sha256`、`label` 缺省时结果里不带这两个键；
 * `ppp://x?…` 解析结果带 `mature: true`（地址形态即成人标记）。
 *
 * **旧 `add` 形式已废止**：`ppp://add?…` 一律抛错（禁止接受，不做兼容层）。
 * **成人旧写法已废止（v0.8.1）**：`ppp://x/i/…` 与 `ppp://x/a?…` 一律抛错。
 */
export function parseBatchUri(input: string): BatchUriParts {
  if (typeof input !== "string") throwInvalid("需要 ppp://a? 或 ppp://x? 导入深链字符串");
  if (input.startsWith(DEPRECATED_ADD_PREFIX)) {
    // `ppp://add?` 已废止：不识别、不生成，见到即抛错（Kevin 2026-12-05 裁定，不做兼容层）
    throwInvalid("ppp://add? 已废止，必须改用 ppp://a?src=…");
  }
  rejectDeprecatedAdult(input); // ppp://x/i/… / ppp://x/a?… 已废止（v0.8.1），一律抛错
  // 成人导入 ppp://x?src=… 与 ppp://a?src=… 共用同一套校验（v0.8.1）。
  const isAdult = input.startsWith(ADULT_IMPORT_PREFIX);
  const prefix = isAdult ? ADULT_IMPORT_PREFIX : BATCH_PREFIX;
  if (!input.startsWith(prefix)) {
    throwInvalid("必须形如 ppp://a?src=<百分号编码>[&sha256=…][&label=…] 或成人 ppp://x?src=…");
  }
  const query = input.slice(prefix.length);
  if (!query) throwInvalid("a 形式缺少查询参数（至少一个 src）");
  if (query.includes("#")) throwInvalid("禁止 fragment（「#」必须编码为 %23）");

  const params = new URLSearchParams(query);
  const srcs = params.getAll("src");
  if (srcs.length < 1 || srcs.length > BATCH_MAX_SRCS) {
    throwInvalid(`a 形式 src 必须是 1-${BATCH_MAX_SRCS} 条`);
  }
  for (const src of srcs) {
    if (!/^https:\/\//i.test(src)) throwInvalid("a 形式 src 只接受 https:// 绝对地址");
  }

  const result: BatchUriParts = { srcs };
  if (isAdult) result.mature = true; // 地址形态即成人标记（无 mature 查询参数）
  const sha256 = params.get("sha256");
  if (sha256 !== null) {
    if (!BATCH_SHA256_RE.test(sha256)) throwInvalid("sha256 必须是 64 位小写 hex");
    result.sha256 = sha256;
  }
  const label = params.get("label");
  if (label !== null) result.label = label;
  return result;
}

/** @deprecated 已废止的旧名，等价于 `buildBatchUri`（输出 `ppp://a?…`，不再生成旧前缀）。 */
export const buildAddUri = buildBatchUri;

/** @deprecated 已废止的旧名，等价于 `parseBatchUri`（旧前缀一律抛错）。 */
export const parseAddUri = parseBatchUri;
