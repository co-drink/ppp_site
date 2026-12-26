/**
 * `ppp://` 深链 —— v1.0 字母表（Kevin 2026-12 定稿）。**站点侧唯一实现**，
 * `src/lib/source-hash.ts` 的 `buildSourceImportUri` 必须与这里逐字节一致。
 *
 * 每个字母同时编码「评级」与「形态」，每类两个子级（宽 → 严）：
 *
 * | 评级        | 条目字母 | 导入字母 |
 * | ----------- | -------- | -------- |
 * | 未分级 null | a → b    | c → d    |
 * | G           | e → f    | g → h    |
 * | PG          | i → j    | k → l    |
 * | PG-13       | m → n    | o → p    |
 * | R           | q → r    | s → t    |
 * | NC-17       | u → v    | w → x    |
 *
 * 合法形态只有三种：
 *
 *     ppp://<条目字母>/<peer>/<item>        ← 条目（裸 ppp://<peer>/<item> 已废除）
 *     ppp://<导入字母>?src=<enc>[&sha256=…] ← 导入（query，主形态）
 *     ppp://<导入字母>/<host>/<path>        ← 导入（path，等价形态）
 *
 * 子字母选择**确定性可复现**：`pick = sha256(identity) % 2`，0 → 宽字母、1 → 严字母；
 * identity 对导入用源 URL，对条目用 `peerId/itemId`。
 *
 * **v1.0.4：评级字段只有一个 —— `rate`（值就是字母 `a`–`x`）**。类由 `rate` 推导，
 * 不再输出 `ratingClass` / `ratingLetter` 两个字段；`mature` 由 `rate` 派生（u/v/w/x）。
 *
 * 已废止、遇到一律抛错（不做兼容层）：裸条目、`ppp://a?src=`（a 现在是条目字母）、
 * `ppp://i/…`（i 现在是条目字母）、`ppp://add?…`、`ppp://x/<peer>/<item>`、`y` / `z`。
 *
 * 本文件不依赖 node 内置模块（`SubmitForm` 是客户端组件），SHA-256 自带纯 JS 实现。
 */

const RAW_SPACE_RE = /[\u0000-\u0020\u007f]/;
const PORT_RE = /^\d{1,5}$/;
const IPV6_LITERAL_RE = /^\[[0-9A-Fa-f:.]+\]$/;
const HEX64_RE = /^[0-9a-f]{64}$/;
/** 生成侧硬线（规范 §3.8）：编码后整串 >2048 不得输出（为二维码预留）。 */
export const IMPORT_URI_MAX = 2048;

/** 分享海报二维码「显示态」上限（字符）：整串超过就从尾部丢 `m=` 备用域名压缩。 */
export const SHARE_URI_MAX = 512;

/**
 * 分享二维码的**显示态**压缩：把导入地址尾部的 `m=` 备用域名逐条丢掉，
 * 直到整串长度不大于 `limit`（默认 `SHARE_URI_MAX` = 512）。
 *
 * 口径（Kevin 2026-12-26 裁定）：ppp 导入地址参数顺序固定 `src` → `m` → `sha256` → `id`，
 * `m` 按声明顺序即优先级（越靠前越优先），且 `m` 不进 addressIdentity —— 加删 `m`
 * 不改身份、不产生第二条源记录。因此只允许**从尾部**逐条删 `m=`，绝不碰
 * `src` / `sha256` / `id`，不重编码、不改写任何段的内容；删到没有 `m=` 为止，
 * 此时长度可能仍超限，但一个核心参数不少（不要抛错，返回当前能拼出的版本）。
 *
 * **不静默**：调用方必须把 `droppedMirrors`（被丢弃的备用域名条数）告知用户。
 *
 * 纯函数、无 import，客户端可用。禁止字符串硬截断。
 */
export function compactImportUri(
  uri: string,
  limit: number = SHARE_URI_MAX
): { uri: string; droppedMirrors: number } {
  if (uri.length <= limit) return { uri, droppedMirrors: 0 };
  const parts = uri.split('&');
  let droppedMirrors = 0;
  for (;;) {
    if (parts.join('&').length <= limit) break;
    // 找到数组里最后一个 `m=` 段（尾部优先：m 的声明顺序即优先级，越靠前越优先）。
    let last = -1;
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      if (parts[i].startsWith('m=')) {
        last = i;
        break;
      }
    }
    if (last < 0) break; // 已无 m= 段：停（长度可能仍大于 limit，但 src / sha256 / id 一个不少）
    parts.splice(last, 1);
    droppedMirrors += 1;
  }
  return { uri: parts.join('&'), droppedMirrors };
}
/** v1.2 `sourceId`（§0.1 / §3.2）：8 位小写字母 + 数字、无前缀（v1.1 旧形态已整列回填作废）。 */
const SOURCE_ID_RE = /^[a-z0-9]{8}$/;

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

/* ------------------------------------------------------------------ */
/* 评级 ↔ 字母表：`rate` 是唯一评级字段（v1.0.4，Kevin 定稿）           */
/* ------------------------------------------------------------------ */

/**
 * 提交侧五选一的评级类（G / PG / PG-13 / R / NC-17）。
 * **落库的评级只有 `rate`**（字母 a–x）：类由 `rate` 推导，不独立存储、不并列输出。
 */
export const RATING_CLASSES = ['g', 'pg', 'pg13', 'r', 'nc17'] as const;
export type RatingClass = (typeof RATING_CLASSES)[number];

/** 字母档位：`unrated` = 未分级（不是一种评级，而是 `rate` 落在 a–d 的那一档）。 */
type TierKey = 'unrated' | RatingClass;

/** `rate` 的规范类型：单个小写字母 `a`–`x`（24 个已分配字母之一）。 */
export type Rate = string;

type LetterPair = readonly [wide: string, strict: string];

/**
 * v1.0 字母表：条目 a–x、导入 c–x，每类「宽 → 严」两个子级。
 * 未分级不是一种评级，而是 `rate` 落在 `a`–`d` 的那一档。
 */
const LETTER_TABLE: Record<TierKey, { entry: LetterPair; import: LetterPair }> = {
  unrated: { entry: ['a', 'b'], import: ['c', 'd'] },
  g: { entry: ['e', 'f'], import: ['g', 'h'] },
  pg: { entry: ['i', 'j'], import: ['k', 'l'] },
  pg13: { entry: ['m', 'n'], import: ['o', 'p'] },
  r: { entry: ['q', 'r'], import: ['s', 't'] },
  nc17: { entry: ['u', 'v'], import: ['w', 'x'] },
};

/** 中文类名（展示用；由 `rate` 推导，不落库）。 */
export const RATING_LABELS: Record<TierKey, string> = {
  unrated: '未分级',
  g: 'G 大众级',
  pg: 'PG 辅导级',
  pg13: 'PG-13 家长指导',
  r: 'R 限制级',
  nc17: 'NC-17 仅限成人',
};

/** 提交表单的五个必选项（评级类 → 中文名）；落库时转成 `rate` 字母。 */
export const RATING_OPTIONS: ReadonlyArray<{ value: RatingClass; label: string }> = [
  { value: 'g', label: 'G 大众' },
  { value: 'pg', label: 'PG 辅导' },
  { value: 'pg13', label: 'PG-13' },
  { value: 'r', label: 'R 限制' },
  { value: 'nc17', label: 'NC-17 仅限成人' },
];

type LetterInfo = { kind: 'entry' | 'import'; tier: TierKey };

const LETTER_INDEX: Record<string, LetterInfo> = (() => {
  const index: Record<string, LetterInfo> = {};
  for (const tier of Object.keys(LETTER_TABLE) as TierKey[]) {
    for (const letter of LETTER_TABLE[tier].entry) index[letter] = { kind: 'entry', tier };
    for (const letter of LETTER_TABLE[tier].import) index[letter] = { kind: 'import', tier };
  }
  return index;
})();

/** v1.0 已分配字母（a–x 中的 24 个；y / z 未分配）。 */
export const ALL_LETTERS = Object.keys(LETTER_INDEX).sort();

/** 字母 → { 形态, 评级档 }；未分配 / 非单字母返回 null。 */
export function letterInfo(letter: string): LetterInfo | null {
  if (typeof letter !== 'string' || !/^[a-z]$/.test(letter)) return null;
  return LETTER_INDEX[letter] ?? null;
}

/** `rate` 字母 → 评级档位；未分配 / 非单字母 → null。 */
export function rateClass(rate: unknown): TierKey | null {
  if (typeof rate !== 'string' || rate.length !== 1) return null;
  return LETTER_INDEX[rate]?.tier ?? null;
}

/** 是否 24 个已分配 `rate` 字母之一（a–x）；y / z 与大写一律 false。 */
export function isRateLetter(value: unknown): value is string {
  return rateClass(value) !== null;
}

/**
 * 评级输入归一：`rate` 字母（a–x）/ 五选一类（`g|pg|pg13|r|nc17`）/ null。
 * 非法值返回 null（由调用方报 400 / 抛错，**不静默降级**）。
 */
export function parseRatingInput(value: unknown): TierKey | null {
  if (value === undefined || value === null) return 'unrated';
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;
  if (raw.length === 1) return rateClass(raw);
  const key = raw.replace(/-/g, '');
  if (key === 'unrated' || key === 'none') return 'unrated';
  return (RATING_CLASSES as readonly string[]).includes(key) ? (key as RatingClass) : null;
}

/** 严格归一（构建侧）：接受 `rate` 字母 / 五选一类 / null；其余抛错。 */
function tierOf(value: unknown): TierKey {
  const tier = parseRatingInput(value ?? null);
  if (tier === null) {
    throwInvalid(
      `未知评级「${String(value)}」（rate 必须是字母 a–x，或五选一类 g / pg / pg13 / r / nc17）`
    );
  }
  return tier;
}

/** `rate` → 中文类名（字母 → 类；null / 非法按「未分级」）。 */
export function rateLabel(rate: unknown): string {
  return RATING_LABELS[rateClass(rate) ?? 'unrated'];
}

/** `mature` 由 `rate` 派生：u / v / w / x → true，其余 → false（唯一真相源是 rate）。 */
export function matureFromRate(rate: unknown): boolean {
  return typeof rate === 'string' && (rate === 'u' || rate === 'v' || rate === 'w' || rate === 'x');
}

/** 徽标文案：`字母 · 类名`（如 `w · NC-17 仅限成人`、`c · 未分级`）。 */
export function ratingBadge(rate: string): string {
  const tier = rateClass(rate);
  if (!tier) return RATING_LABELS.unrated;
  return `${rate} · ${RATING_LABELS[tier]}`;
}

/** 同 URL 查重命中的既有记录摘要（`rate` = 库内唯一评级字母）。 */
export type DuplicateExisting = { id: number; name: string; rate: string | null };

/**
 * 同 URL 重复提交 → **一律 409**（v1.0.4 §3.3 步骤 5 第 2 条）：
 * 文案带出**库内既有**分级 ——「已存在，当前分级为 X（字母 y）」；
 * **不采信本次提交的分级**，也**不因分级不同而新增第二条**。
 */
export function duplicateSourceResponse(existing: DuplicateExisting): Response {
  const letter = typeof existing.rate === 'string' && existing.rate ? existing.rate : null;
  const grading = letter ? `${rateLabel(letter)}（字母 ${letter}）` : '未分级（历史源无 rate）';
  return new Response(
    JSON.stringify({
      error: `该源已存在，当前分级为 ${grading}，请勿重复提交`,
      code: 'DUPLICATE_SOURCE',
      existing: { id: existing.id, name: existing.name, rate: letter },
    }),
    { status: 409, headers: { 'content-type': 'application/json' } }
  );
}


/* ------------------------------------------------------------------ */
/* SHA-256（纯 JS：客户端组件可用，与 node:crypto 逐字节一致）          */
/* ------------------------------------------------------------------ */

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

/** SHA-256 → 64 位小写 hex。纯 JS，浏览器与 Node 结果相同。 */
export function sha256Hex(input: string): string {
  const msg = new TextEncoder().encode(input);
  const len = msg.length;
  const total = (((len + 9) + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, Math.floor(len / 0x20000000));
  view.setUint32(total - 4, (len << 3) >>> 0);

  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Uint32Array(64);

  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h[0];
    let b = h[1];
    let c = h[2];
    let d = h[3];
    let e = h[4];
    let f = h[5];
    let g = h[6];
    let hh = h[7];

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return h.map((x) => x.toString(16).padStart(8, '0')).join('');
}

/** 子字母：`sha256(identity) % 2` —— 0 → 宽字母，1 → 严字母（确定性）。
 *  sha256 是 256 位整数，取模 2 等价于末位十六进制数字的奇偶（免 BigInt / 免精度问题）。 */
function pickLetter(pair: LetterPair, identity: string): string {
  const digest = sha256Hex(identity);
  const odd = parseInt(digest.slice(-1), 16) % 2;
  return odd === 0 ? pair[0] : pair[1];
}

/* ------------------------------------------------------------------ */
/* 源地址校验                                                          */
/* ------------------------------------------------------------------ */

/** 校验 https 源地址：scheme / 空 host / fragment / userinfo / 主机黑名单（不要求 path）。 */
function validateSourceUrl(url: string): void {
  if (typeof url !== 'string') throwInvalid('需要 https 地址字符串');
  const scheme = /^https:\/\//i.exec(url);
  if (!scheme) throwInvalid('只接受 https:// 绝对地址（拒绝 http / 相对路径）');
  const rest = url.slice(scheme[0].length);
  if (!rest) throwInvalid('主机名为空');
  if (rest.includes('#')) throwInvalid('禁止 fragment（「#」必须编码为 %23）');
  const qAt = rest.indexOf('?');
  const head = qAt >= 0 ? rest.slice(0, qAt) : rest;
  const slashAt = head.indexOf('/');
  const authority = slashAt >= 0 ? head.slice(0, slashAt) : head;
  if (!authority) throwInvalid('主机名为空');
  if (RAW_SPACE_RE.test(authority)) throwInvalid('authority 含未编码的空白 / 控制字符');
  checkAuthority(authority);
}

/* ------------------------------------------------------------------ */
/* 导入深链：ppp://<导入字母>?src=…[&sha256=…] / ppp://<导入字母>/<host>/<path> */
/* ------------------------------------------------------------------ */

export type BuildImportOptions = {
  /** 内容哈希（64 位小写 hex）；给了才追加 `&sha256=`。 */
  sha256?: string | null;
  /**
   * 稳定源标识 `sourceId`（v1.2 §3.2，`^[a-z0-9]{8}$`）：给了才追加 `&id=`。
   * 只用于**已登记源**发链；站点外的协议形态示例不要编造值。
   */
  id?: string | null;
  /**
   * 备用镜像地址（v1.1 §3.2，可重复）：按数组顺序输出 `&m=`，**排在 `sha256` 之前**。
   * 非空时必须同时有 `sha256`（否则无法证明是同一份内容）。
   */
  mirrors?: string[] | null;
  /**
   * 评级：`rate` 字母（a–x）或五选一类（`g|pg|pg13|r|nc17`）；null / 缺省 = 未分级。
   * 字母由 `sha256(源 URL) % 2` 在该类的两个子字母里确定性选出（宽 → 严）。
   */
  rate?: string | null;
};

export type ParsedImportUri = {
  /** 还原出的 https 源地址。 */
  url: string;
  /** 评级字母 —— **清单唯一的评级字段 `rate`**（值就是本次链接用的导入字母）。 */
  rate: string;
  /** 中文类名（由 `rate` 推导）。 */
  ratingLabel: string;
  /** 内容哈希（无则 null）。 */
  sha256: string | null;
  /**
   * 稳定源标识 `sourceId`（v1.2，`^[a-z0-9]{8}$`；无则 null）。
   * 只用于播放器本地「新增 / 更新」判定，**不参与**信任 / 评级 / 风险判定。
   */
  id: string | null;
  /** 形态：query（ppp://<letter>?src=…）或 path（ppp://<letter>/<host>/<path>）。 */
  form: 'query' | 'path';
};

/**
 * 该源 + 评级 → 本次应使用的 `rate` 字母（**唯一口径**）。
 *
 * `rate = sha256(源 URL) % 2` 在该评级类的两个导入字母里选（0 → 宽，1 → 严），
 * 与 core `pickLetter(identity, 'import', classKey)` 同一公式、同一实现（末位十六进制奇偶）。
 */
export function rateFor(url: string, rating?: string | null): string {
  if (typeof url !== 'string' || url === '') throwInvalid('rateFor 需要源 URL');
  const tier = tierOf(rating ?? null);
  return pickLetter(LETTER_TABLE[tier].import, url);
}

/**
 * https 源地址 → 导入深链（v1.0 唯一主形态）：
 * `ppp://<导入字母>?src=<百分号编码>[&sha256=<hex>]`。
 * 字母由 `sha256(url) % 2` 在该评级的两个子级里确定。
 */
export function buildImportUri(httpsUrl: string, opts: BuildImportOptions = {}): string {
  const { sha256 = null, rate = null, id = null, mirrors = null } = opts ?? {};
  validateSourceUrl(httpsUrl);
  if (sha256 !== null && sha256 !== undefined) {
    if (typeof sha256 !== 'string' || !HEX64_RE.test(sha256)) {
      throwInvalid('sha256 必须是 64 位小写 hex');
    }
  }
  const letter = rateFor(httpsUrl, rate);
  let encoded: string;
  try {
    encoded = encodeURIComponent(httpsUrl);
  } catch {
    throwInvalid('地址含无法编码的字符（孤立代理项）');
  }
  const hash = typeof sha256 === 'string' && HEX64_RE.test(sha256) ? `&sha256=${sha256}` : '';
  // 备用镜像（v1.1 §3.2）：可重复、按声明序、排在 `sha256` 之前；必须与 `sha256` 同现。
  let mirrorStr = '';
  if (Array.isArray(mirrors) && mirrors.length > 0) {
    if (!hash) throwInvalid('带备用域名时必须同时带内容哈希（sha256）');
    for (const raw of mirrors) {
      const value = typeof raw === 'string' ? raw.trim() : '';
      if (!value) throwInvalid('备用域名为空');
      const abs = /^https:\/\//i.test(value) ? value : `https://${value}`;
      if (!/^https:\/\/[^\s/?#@]+(\/|$)/i.test(abs)) {
        throwInvalid('备用域名不是合法主机');
      }
      if (abs.includes('#')) throwInvalid('备用域名禁止 fragment');
      mirrorStr += `&m=${encodeURIComponent(abs)}`;
    }
  }
  // 参数顺序固定（v1.2 §3.2）：`src` 全部 → `m`（按序）→ `sha256` → `label`（本站暂无）→ `id`。
  let srcId = '';
  if (id !== null && id !== undefined) {
    if (typeof id !== 'string' || !SOURCE_ID_RE.test(id)) {
      throwInvalid('id 必须是源登记侧分配的 sourceId（^[a-z0-9]{8}$）');
    }
    srcId = `&id=${id}`;
  }
  const uri = `ppp://${letter}?src=${encoded}${mirrorStr}${hash}${srcId}`;
  // 生成侧硬线（§3.8）：编码后整串 >2048 不得输出（为二维码预留），不静默截断。
  if (uri.length > IMPORT_URI_MAX) {
    throwInvalid(`导入地址过长（${uri.length} > ${IMPORT_URI_MAX}），请减少备用域名`);
  }
  return uri;
}

/** 单字母检查 + 形态检查（导入）。未分配 / 条目字母 / 旧形态一律抛错。 */
function requireImportLetter(letter: string): TierKey {
  if (/^[A-Z]$/.test(letter)) throwInvalid(`字母「${letter}」必须小写（v1.0 字母表只用小写 a–x）`);
  if (!/^[a-z]$/.test(letter)) {
    throwInvalid('裸条目地址已废除：条目必须是 ppp://<条目字母>/<peer>/<item>');
  }
  const info = LETTER_INDEX[letter];
  if (!info) {
    throwInvalid(`字母「${letter}」未分配（v1.0 字母表只用 ${ALL_LETTERS.join('')}）`);
  }
  if (info.kind === 'entry') {
    if (letter === 'a' || letter === 'i') {
      throwInvalid(`ppp://${letter}/… 与 ppp://${letter}?… 旧导入形态已废止（${letter} 现在是条目字母），导入必须是 ppp://<导入字母>?src=…`);
    }
    throwInvalid(`字母「${letter}」是条目字母，不能用于导入（导入字母：c d g h k l o p s t w x）`);
  }
  return info.tier;
}

/** 条目字母检查（parseEntryUri / buildEntryUri 用）。 */
function requireEntryLetter(letter: string): TierKey {
  if (/^[A-Z]$/.test(letter)) throwInvalid(`字母「${letter}」必须小写（v1.0 字母表只用小写 a–x）`);
  if (!/^[a-z]$/.test(letter)) {
    throwInvalid('裸条目地址已废除：条目必须是 ppp://<条目字母>/<peer>/<item>');
  }
  const info = LETTER_INDEX[letter];
  if (!info) {
    throwInvalid(`字母「${letter}」未分配（v1.0 字母表只用 ${ALL_LETTERS.join('')}）`);
  }
  if (info.kind === 'import') {
    throwInvalid(`字母「${letter}」是导入字母，不能用于条目（条目字母：a b e f i j m n q r u v）`);
  }
  return info.tier;
}

/**
 * 导入深链 → `{ url, letter, ratingClass, ratingLabel, sha256 }`。
 *
 * 接受 `ppp://<导入字母>?src=…[&sha256=…][&id=…]` 与 `ppp://<导入字母>/<host>/<path>`。
 * `id`（v1.1 §3.2，可选）= 源登记侧分配的稳定 `sourceId`；格式非法 / 空值 / 同一深链内矛盾重复值 → BAD_PARAM。
 * 拒绝：裸条目、`ppp://a?src=`（a 现在是条目字母）、`ppp://i/…`、`ppp://add?…`、
 * 未分配字母（y / z 及未知字母）、fragment、非 https 源、内网主机。
 */
export function parseImportUri(pppUri: string): ParsedImportUri {
  if (typeof pppUri !== 'string') throwInvalid('需要 ppp:// 导入深链字符串');
  if (!/^ppp:\/\//i.test(pppUri)) throwInvalid('scheme 必须是 ppp://');
  const rest = pppUri.slice('ppp://'.length);
  if (!rest) throwInvalid('空地址：scheme 之后没有字母');
  if (rest.includes('#')) throwInvalid('禁止 fragment（「#」必须编码为 %23）');

  const qAt = rest.indexOf('?');
  const head = qAt >= 0 ? rest.slice(0, qAt) : rest;
  const query = qAt >= 0 ? rest.slice(qAt + 1) : null;

  // ── query 形态：ppp://<letter>?src=… ──
  if (!head.includes('/')) {
    if (head.startsWith('add')) {
      throwInvalid('ppp://add? 已废止，必须改用 ppp://<导入字母>?src=…');
    }
    const tier = requireImportLetter(head);
    if (query === null) {
      throwInvalid('缺少查询参数（导入必须形如 ppp://<导入字母>?src=…）');
    }
    if (!query) throwInvalid('缺少查询参数（至少一个 src）');
    const params = new URLSearchParams(query);
    for (const key of params.keys()) {
      if (key !== 'src' && key !== 'sha256' && key !== 'id') {
        throwInvalid(`未知查询参数「${key}」（导入只认 src / sha256 / id）`);
      }
    }
    const srcs = params.getAll('src');
    if (srcs.length !== 1) throwInvalid('导入链接必须恰有 1 个 src');
    const url = srcs[0];
    validateSourceUrl(url);
    let sha256: string | null = null;
    const rawHash = params.get('sha256');
    if (rawHash !== null) {
      if (!HEX64_RE.test(rawHash)) throwInvalid('sha256 必须是 64 位小写 hex');
      sha256 = rawHash;
    }
    // `id`（v1.2）：可选；格式非法 / 空值 / 同一深链内矛盾重复值 → BAD_PARAM（复用既有码）。
    const ids = params.getAll('id');
    let id: string | null = null;
    if (ids.length) {
      const first = ids[0];
      if (!SOURCE_ID_RE.test(first)) {
        throwInvalid(`id 必须是 ^[a-z0-9]{8}$（v1.2 稳定源标识 sourceId），实际「${first}」`);
      }
      if (ids.some((value) => value !== first)) {
        throwInvalid('同一深链内的 id 出现矛盾重复值');
      }
      id = first;
    }
    return {
      url,
      rate: head,
      ratingLabel: RATING_LABELS[tier],
      sha256,
      id,
      form: 'query',
    };
  }

  // ── path 形态：ppp://<letter>/<host>/<path>[?query] ──
  const slash = head.indexOf('/');
  const letter = head.slice(0, slash);
  const tier = requireImportLetter(letter);
  const remainder = head.slice(slash + 1);
  if (!remainder) throwInvalid('缺少 <host>/<path>');
  const rawRest = query === null ? remainder : `${remainder}?${query}`;
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawRest);
  } catch {
    throwInvalid('百分号编码非法（如孤立的 %）');
  }
  const hostEnd = decoded.indexOf('/');
  if (hostEnd <= 0) throwInvalid('缺少 path（必须形如 ppp://<导入字母>/<host>/<path>）');
  const authority = decoded.slice(0, hostEnd);
  if (RAW_SPACE_RE.test(authority)) throwInvalid('authority 含未编码的空白 / 控制字符');
  checkAuthority(authority);

  return {
    url: `https://${decoded}`,
    rate: letter,
    ratingLabel: RATING_LABELS[tier],
    sha256: null,
    id: null, // path 形态不带 id（§3.2：`id` 只在导入 query 形态）
    form: 'path',
  };
}

/** 是否是合法导入深链（完整校验，旧形态一律 false）。 */
export function isImportUri(value: string): boolean {
  if (typeof value !== 'string' || !value.startsWith('ppp://')) return false;
  try {
    parseImportUri(value);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* 条目深链：ppp://<条目字母>/<peer>/<item>（裸 ppp://<peer>/<item> 废除） */
/* ------------------------------------------------------------------ */

export type ParsedEntryUri = {
  /** 评级字母 `rate`（条目字母 a/b/e/f/i/j/m/n/q/r/u/v 之一）。 */
  rate: string;
  peerId: string;
  itemId: string;
  ratingLabel: string;
};

/** 条目 → 深链：`ppp://<条目字母>/<peer>/<item>`；字母由 `sha256(peerId/itemId) % 2` 定。 */
export function buildEntryUri(
  peerId: string,
  itemId: string,
  opts: { rate?: string | null } = {}
): string {
  if (typeof peerId !== 'string' || !peerId) throwInvalid('peerId 必填');
  if (peerId.includes('/') || RAW_SPACE_RE.test(peerId)) throwInvalid('peerId 不能含「/」或空白');
  if (typeof itemId !== 'string' || !itemId) throwInvalid('itemId 必填');
  if (itemId.includes('?') || itemId.includes('#') || RAW_SPACE_RE.test(itemId) || itemId.startsWith('/')) {
    throwInvalid('itemId 不能含「?」「#」、空白或以「/」开头');
  }
  const tier = tierOf(opts.rate ?? null);
  const letter = pickLetter(LETTER_TABLE[tier].entry, `${peerId}/${itemId}`);
  return `ppp://${letter}/${peerId}/${itemId}`;
}

/** 条目深链 → 拆分结果。裸条目 / 导入字母 / 未分配字母一律抛错。 */
export function parseEntryUri(pppUri: string): ParsedEntryUri {
  if (typeof pppUri !== 'string') throwInvalid('需要 ppp:// 条目深链字符串');
  if (!/^ppp:\/\//i.test(pppUri)) throwInvalid('scheme 必须是 ppp://');
  const rest = pppUri.slice('ppp://'.length);
  if (!rest) throwInvalid('空地址：scheme 之后没有条目字母');
  if (rest.includes('#')) throwInvalid('禁止 fragment（「#」必须编码为 %23）');
  if (rest.includes('?')) throwInvalid('条目地址不允许 query（导入才用 ?src=…）');

  const slash = rest.indexOf('/');
  const letter = slash < 0 ? rest : rest.slice(0, slash);
  const tier = requireEntryLetter(letter);
  if (slash < 0) throwInvalid('缺少 peer / item（条目必须是 ppp://<条目字母>/<peer>/<item>）');
  const tail = rest.slice(slash + 1);
  const next = tail.indexOf('/');
  if (next <= 0) throwInvalid('缺少 peer / item（条目必须是 ppp://<条目字母>/<peer>/<item>）');
  const peerId = tail.slice(0, next);
  const itemId = tail.slice(next + 1);
  if (!itemId) throwInvalid('item 为空（条目必须是 ppp://<条目字母>/<peer>/<item>）');
  return {
    rate: letter,
    peerId,
    itemId,
    ratingLabel: RATING_LABELS[tier],
  };
}
