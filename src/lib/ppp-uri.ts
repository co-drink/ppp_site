/**
 * `ppp://` 深链（PPP v0.4 最简形式）——**站点侧本地实现**。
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
