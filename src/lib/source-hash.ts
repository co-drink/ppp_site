/**
 * 源文档内容哈希（§3.9）：**提交时服务端计算** 与 `scripts/backfill-sha256.mjs` 回填共用。
 *
 * 安全硬要求（SSRF 防护，逐条落实）：
 *  1. **只允许 https**；重定向按 `redirect: 'manual'` 语义手动处理 —— 最多跟 **2 跳**，
 *     **每一跳都重新校验**（scheme + 主机名 + 解析出的地址，一并重查）；
 *  2. **发请求之前**先校验目标，任一命中即拒绝且**零网络请求**（拒绝时不发请求）：
 *     - 主机名黑名单：`localhost`、`.local`、`.internal`、**单标签主机名**；
 *     - IP 字面量直接判；域名走 `dns.lookup(host, { all: true })` 取**全部**地址逐个判：
 *       环回 `127/8` 与 `::1`、私网 `10/8` · `172.16/12` · `192.168/16`、CGNAT `100.64/10`、
 *       链路本地 `169.254/16`（含 `169.254.169.254`）、IPv6 ULA `fc00::/7`、
 *       IPv6 链路本地 `fe80::/10`、`0.0.0.0/8`、组播 `224/4` 与 `ff00::/8`、广播 `255.255.255.255`；
 *  3. 连接时把**校验通过的地址钉进** `lookup`，杜绝二次解析（DNS rebinding）；
 *  4. 流式读取，累计 **> 1 MiB 立即中止**；整体 **8s 超时**（超时当失败）。
 *
 * **失败绝不抛给调用方**：一律返回 `{ sha256: null, reason: '<短原因>' }`，
 * 由调用方决定是否阻塞提交（提交路径：失败照常建源，`sha256 = null`）。
 *
 * 哈希对象 = 拿到的**原始响应字节**（请求带 `accept-encoding: identity`，
 * 故原始字节 == 解压后正文，与 `curl <url> | shasum -a 256` 逐字节一致）。
 *
 * 本文件零交叉依赖（只用 node 内置模块），以便 `scripts/*.mjs` 直接 import ——
 * Node 类型剥离只认**显式扩展名**，跨文件 import 写不了 `./xxx`（Next 侧也开不了
 * `allowImportingTsExtensions`），所以导入深链构造也放在这里独立实现，
 * 与 `src/lib/ppp-uri.ts` 的 `buildImportUri` 保持同口径。
 */
import { createHash } from "node:crypto";
import { promises as dns } from "node:dns";
import type { IncomingMessage } from "node:http";
import https from "node:https";
import net from "node:net";

export type SourceHashResult = {
  /** 小写 hex（64 字符）；失败为 null */
  sha256: string | null;
  /** 短失败原因；成功为 null */
  reason: string | null;
};

type Addr = { address: string; family: number };

const MAX_BYTES = 1024 * 1024; // 1 MiB：流式累计上限
const TIMEOUT_MS = 8000; // 抓取总超时（含 DNS / 重定向 / 读体）
const MAX_REDIRECTS = 2; // 最多跟 2 跳，且每跳重新校验

/* ─────────────────────────── 错误（带短原因，绝不外抛） ─────────────────────────── */

function hashErr(reason: string): Error {
  const err = new Error(reason) as Error & { hashReason?: string };
  err.hashReason = reason;
  return err;
}

function fail(reason: string): never {
  throw hashErr(reason);
}

function reasonOf(err: unknown): string {
  if (err instanceof Error) {
    const tagged = (err as Error & { hashReason?: unknown }).hashReason;
    if (typeof tagged === "string") return tagged;
    const code = (err as Error & { code?: unknown }).code;
    if (
      err.name === "AbortError" ||
      err.name === "TimeoutError" ||
      code === "ABORT_ERR"
    ) {
      return `抓取超时(${TIMEOUT_MS / 1000}s)`;
    }
  }
  return "抓取失败";
}

/* ─────────────────────────── IP 黑名单（不发任何请求） ─────────────────────────── */

/** [网段基址, 前缀长度, 标签] —— 覆盖任务要求的全部保留网段。 */
const V4_RULES: Array<[string, number, string]> = [
  ["0.0.0.0", 8, "0.0.0.0/8 保留地址"], // 含 0.0.0.0 本身
  ["10.0.0.0", 8, "私网 10/8"],
  ["100.64.0.0", 10, "CGNAT 100.64/10"],
  ["127.0.0.0", 8, "环回 127/8"],
  ["169.254.0.0", 16, "链路本地 169.254/16"], // 含 169.254.169.254 元数据地址
  ["172.16.0.0", 12, "私网 172.16/12"],
  ["192.168.0.0", 16, "私网 192.168/16"],
  // 注：198.18/15（基准测试段）**故意不拦** —— 本机 DNS 走 fake-IP 代理，
  // 公网域名会解析到 198.18.x.x，拦了会把所有正常源全打死（且不在必拦清单内）。
  ["224.0.0.0", 4, "组播 224/4"],
  ["240.0.0.0", 4, "保留/广播 240/4"], // 含广播 255.255.255.255
];

function ipv4ToInt(host: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((n) => n > 255)) return null;
  return (((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0);
}

/** IPv4 字面量命中黑名单 → 短标签；合法公网 / 非 IPv4 字面量 → null。 */
function v4Reason(host: string): string | null {
  const value = ipv4ToInt(host);
  if (value === null) return null;
  for (const [base, prefix, label] of V4_RULES) {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    const baseInt = ipv4ToInt(base) as number;
    if (((value & mask) >>> 0) === ((baseInt & mask) >>> 0)) return `${label} ${host}`;
  }
  return null;
}

/** 展开 IPv6（支持 `::` 压缩与尾部 IPv4 写法）→ 16 字节；解析不了返回 null。 */
function parseIPv6(input: string): number[] | null {
  let s = input.toLowerCase();
  const pct = s.indexOf("%");
  if (pct >= 0) s = s.slice(0, pct); // 去 zone id（fe80::1%eth0）
  if (s.includes(".")) {
    const idx = s.lastIndexOf(":");
    if (idx < 0) return null;
    const v = ipv4ToInt(s.slice(idx + 1));
    if (v === null) return null;
    s =
      s.slice(0, idx + 1) +
      (((v >>> 16) & 0xffff).toString(16)) +
      ":" +
      (v & 0xffff).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 ? (halves[1] ? halves[1].split(":") : []) : null;
  const groups: string[] = [...head];
  if (tail) {
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    for (let i = 0; i < fill; i++) groups.push("0");
    groups.push(...tail);
  } else if (head.length !== 8) {
    return null;
  }
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    const n = parseInt(g, 16);
    bytes.push((n >> 8) & 0xff, n & 0xff);
  }
  return bytes;
}

/** IPv6 字面量命中黑名单 → 短标签；合法公网 / 解析不了 → null。 */
function v6Reason(host: string): string | null {
  const b = parseIPv6(host);
  if (!b) return null;
  if (b.every((x) => x === 0)) return `未指定地址 :: ${host}`;
  if (b.slice(0, 15).every((x) => x === 0) && b[15] === 1) return `环回 ::1 ${host}`;
  const mapped = b.slice(0, 10).every((x) => x === 0) && b[10] === 0xff && b[11] === 0xff;
  const compat = !mapped && b.slice(0, 12).every((x) => x === 0);
  if (mapped || compat) {
    const v4 = `${b[12]}.${b[13]}.${b[14]}.${b[15]}`;
    const r = v4Reason(v4);
    if (r) return r;
    if (compat) return `IPv4 兼容地址 ${host}`; // ::a.b.c.d 已废弃，一并拒绝
  }
  if (b[0] === 0xff) return `组播 ${host}`; // ff00::/8
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return `链路本地 fe80::/10 ${host}`;
  if (b[0] === 0xfe && (b[1] & 0xc0) === 0xc0) return `站点本地 fec0::/10 ${host}`;
  if ((b[0] & 0xfe) === 0xfc) return `IPv6 ULA fc00::/7 ${host}`;
  return null;
}

/** 主机名黑名单（不发任何请求）。 */
function nameReason(host: string): string | null {
  if (!host) return "主机名为空";
  if (host === "localhost" || host.endsWith(".localhost")) return "localhost 主机名";
  if (host.endsWith(".local")) return ".local 主机名";
  if (host.endsWith(".internal")) return ".internal 主机名";
  if (!host.includes(".")) return "单标签主机名";
  return null;
}

/* ─────────────────────────── 校验 + 解析（请求之前） ─────────────────────────── */

/**
 * 解析并校验目标主机，**发请求之前**完成：
 * IP 字面量直接判（零 DNS）；域名先过主机名黑名单，再 `dns.lookup(all)` 取全部地址逐个判。
 * 命中即 `fail('SSRF 拒绝：…')` —— 此时**一个网络包都没发**。
 */
async function resolveTarget(target: URL): Promise<Addr[]> {
  let host = target.hostname.toLowerCase(); // WHATWG：IPv6 带 []、host 小写
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  host = host.replace(/\.$/, ""); // 尾点根域
  if (!host) fail("SSRF 拒绝：主机名为空");

  if (net.isIPv4(host)) {
    const r = v4Reason(host);
    if (r) fail(`SSRF 拒绝：${r}`);
    return [{ address: host, family: 4 }];
  }
  if (net.isIPv6(host)) {
    const r = v6Reason(host);
    if (r) fail(`SSRF 拒绝：${r}`);
    return [{ address: host, family: 6 }];
  }

  const nr = nameReason(host);
  if (nr) fail(`SSRF 拒绝：${nr}`);

  let addrs: Addr[] | null = null;
  try {
    addrs = await dns.lookup(host, { all: true });
  } catch {
    addrs = null;
  }
  if (addrs === null) fail("DNS 解析失败");
  if (addrs.length === 0) fail("DNS 无结果");
  for (const a of addrs) {
    const r = a.family === 4 ? v4Reason(a.address) : v6Reason(a.address);
    if (r) fail(`SSRF 拒绝：${r}`);
  }
  return addrs;
}

/* ─────────────────────────── 抓取（手动重定向 + 流式上限） ─────────────────────────── */

function requestOnce(target: URL, addr: Addr, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const hostname = target.hostname.replace(/^\[|\]$/g, "");
    const options: Record<string, unknown> = {
      protocol: "https:",
      hostname,
      port: target.port ? Number(target.port) : 443,
      path: `${target.pathname}${target.search}`,
      method: "GET",
      headers: {
        "user-agent": "ppp-site/0.6 source-hash",
        accept: "*/*",
        // 请求不压缩：原始字节 == 解压后正文（§3.9 口径），且与 `curl <url>` 逐字节一致
        "accept-encoding": "identity",
        connection: "close",
      },
      signal,
      // 连接阶段只用**已校验通过**的地址，杜绝二次 DNS（DNS rebinding）
      lookup: (
        _hostname: string,
        lookupOptions: unknown,
        callback: (...args: unknown[]) => void
      ) => {
        const wantsAll =
          typeof lookupOptions === "object" &&
          lookupOptions !== null &&
          (lookupOptions as { all?: boolean }).all === true;
        if (wantsAll) callback(null, [{ address: addr.address, family: addr.family }]);
        else callback(null, addr.address, addr.family);
      },
    };
    if (!net.isIP(hostname)) options.servername = hostname; // IP 字面量不发 SNI
    const req = https.request(options as unknown as https.RequestOptions, (res) =>
      resolve(res)
    );
    req.on("error", reject); // 连接层错误由上层换地址重试
    req.end();
  });
}

/** 逐地址尝试连接（校验通过的地址里换到能连上的那个）；全部失败 → 短原因。 */
async function openResponse(
  target: URL,
  addrs: Addr[],
  signal: AbortSignal
): Promise<IncomingMessage> {
  let lastErr: unknown = null;
  for (const addr of addrs.slice(0, 4)) {
    if (signal.aborted) fail(`抓取超时(${TIMEOUT_MS / 1000}s)`);
    try {
      return await requestOnce(target, addr, signal);
    } catch (err) {
      lastErr = err;
    }
  }
  const code =
    lastErr && typeof lastErr === "object" && "code" in lastErr
      ? String((lastErr as { code?: unknown }).code ?? "")
      : "";
  fail(`连接失败${code ? `(${code})` : ""}`);
}

/** 流式读取并增量哈希：累计 > 1 MiB 立即断开。 */
function hashBody(res: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const rawCl = res.headers["content-length"];
    const declared = typeof rawCl === "string" ? Number(rawCl) : Number.NaN;
    if (Number.isFinite(declared) && declared > MAX_BYTES) {
      res.destroy();
      reject(hashErr("内容超过 1MiB"));
      return;
    }
    const hash = createHash("sha256");
    let size = 0;
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      fn();
    };
    res.on("data", (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BYTES) {
        res.destroy();
        done(() => reject(hashErr("内容超过 1MiB")));
        return;
      }
      hash.update(chunk);
    });
    res.on("end", () => done(() => resolve(hash.digest("hex"))));
    res.on("aborted", () => done(() => reject(hashErr("响应中断"))));
    res.on("error", (err) => done(() => reject(err)));
  });
}

/**
 * 抓一个源并算哈希：https-only、**手动**处理重定向（最多 2 跳、每跳重新校验）、
 * 非 2xx / 超限 / 被拒一律抛带短原因的错误。
 */
async function fetchHash(rawUrl: string, signal: AbortSignal): Promise<string> {
  let current: URL | null = null;
  try {
    current = new URL(rawUrl);
  } catch {
    current = null;
  }
  if (!current) fail("URL 非法");

  let follows = 0;
  for (;;) {
    // 每一跳都从头校验：scheme + SSRF（主机名 + 解析地址）
    if (current.protocol !== "https:") fail("仅允许 https 源地址");
    if (current.username || current.password) fail("禁止带凭据的 URL");
    const addrs = await resolveTarget(current);
    const res = await openResponse(current, addrs, signal);
    const status = res.statusCode ?? 0;
    const location = res.headers.location;

    if (status >= 300 && status < 400 && location) {
      res.destroy(); // 重定向体不需要
      if (follows >= MAX_REDIRECTS) fail("重定向超过 2 跳");
      follows += 1;
      let next: URL | null = null;
      try {
        next = new URL(location, current);
      } catch {
        next = null;
      }
      if (!next) fail("重定向地址非法");
      current = next;
      continue;
    }
    if (status < 200 || status >= 300) {
      res.destroy();
      fail(`HTTP ${status}`);
    }
    return await hashBody(res);
  }
}

/**
 * 计算源文档 SHA-256。**任何失败都不抛**：返回 `{ sha256: null, reason }`。
 * 整体 8s 硬超时（含 DNS / 重定向 / 读体），保证提交接口不会被慢抓取拖住。
 */
export async function computeSourceSha256(rawUrl: string): Promise<SourceHashResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const work = (async (): Promise<SourceHashResult> => {
      try {
        return { sha256: await fetchHash(rawUrl, controller.signal), reason: null };
      } catch (err) {
        return { sha256: null, reason: reasonOf(err) };
      }
    })();
    // DNS 不可中止：与超时信号赛跑；被放弃的 work 已 catch 成结果，不会产生未处理拒绝
    const raced = await Promise.race([
      work,
      new Promise<SourceHashResult>((resolve) => {
        controller.signal.addEventListener(
          "abort",
          () => resolve({ sha256: null, reason: `抓取超时(${TIMEOUT_MS / 1000}s)` }),
          { once: true }
        );
      }),
    ]);
    return raced;
  } finally {
    clearTimeout(timer);
  }
}

/* ─────────────────────────── 导入深链（§3.8，任务 3/4 共用） ─────────────────────────── */

/**
 * 成人标记**最外层前缀**（v0.8 §3.8，与 `@ppp/core` 的 `buildAdultAddress` 同口径，
 * 但本站零 workspace 依赖、独立实现）：`mature === true` 时在 `i` / `a` 形式外面
 * 套一层 `ppp://x/` —— `ppp://x/a?src=…&sha256=…`、`ppp://x/i/<host>/<path>`。
 *
 * **禁止**把成人标记写成查询参数（`?mature=1` / `&mature=1` 属未知参数，§3.2 否定条款）。
 */
export const ADULT_PREFIX = "ppp://x/";

/** 内层 `ppp://…` 地址 → 成人地址：剥掉内层 scheme 再拼（与 core `buildAdultAddress` 同口径）。 */
function withAdultPrefix(uri: string): string {
  return ADULT_PREFIX + uri.slice("ppp://".length);
}

/**
 * 源 → 导入深链（与 `src/lib/ppp-uri.ts` 的 `buildImportUri` 同口径，独立实现）：
 * - 有 `sha256` → `ppp://a?src=<百分号编码>&sha256=<hex>`（批量 / 带哈希主形态，
 *   §3.9：**只有 `a` 形式携带 sha256**；原 `add` 形式已废止，禁止生成）；
 * - 无（null）→ `ppp://i/<host>/<path>[?query]`（单源主形式；`?query` 全属源地址）；
 * - **（v0.8）`mature === true`** → 上述两种形式剥掉内层 `ppp://` 后整体套最外层前缀
 *   `ppp://x/`（`ppp://x/a?…` / `ppp://x/i/<host>/<path>`），**不生成** `?mature=1`。
 */
export function buildSourceImportUri(
  url: string,
  sha256: string | null,
  mature?: boolean
): string {
  let uri: string;
  if (typeof sha256 === "string" && /^[0-9a-f]{64}$/.test(sha256)) {
    uri = `ppp://a?src=${encodeURIComponent(url)}&sha256=${sha256}`;
  } else {
    const m = /^https:\/\/(.+)$/i.exec(url);
    if (!m) {
      uri = `ppp://i/${encodeURIComponent(url)}`;
    } else {
      const rest = m[1].split("#")[0]; // §3.8：i 形式没有 fragment 位
      let encoded: string;
      try {
        encoded = encodeURI(rest); // 只编码空格 / 非 ASCII 等；`:/@?=&` 原样
      } catch {
        encoded = encodeURIComponent(rest);
      }
      uri = `ppp://i/${encoded}`;
    }
  }
  return mature === true ? withAdultPrefix(uri) : uri;
}
