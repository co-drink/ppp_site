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
 *  4. 流式读取，累计 **> 1 MiB 立即中止**（默认上限；`maxBytes` 可选覆盖，站点统计读取源文档时放宽到 2 MiB）；
 *     整体 **8s 超时**（超时当失败）。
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
  /**
   * 抓到的**响应正文**（utf-8，同一份用于算 sha256 的字节）。
   * 协议 / 内容类型自动识别复用这一份，**禁止二次抓取**；失败为 null。
   */
  body: string | null;
};

type Addr = { address: string; family: number };

const MAX_BYTES = 1024 * 1024; // 1 MiB：流式累计上限（默认）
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

/**
 * 流式读取并增量哈希：累计 > 1 MiB 立即断开。
 * 同时把**原始字节**攒下来当 `body` 返回 —— 哈希与自动识别共用这一次抓取。
 */
function readBody(res: IncomingMessage, maxBytes: number): Promise<{ sha256: string; body: string }> {
  return new Promise((resolve, reject) => {
    const rawCl = res.headers["content-length"];
    const declared = typeof rawCl === "string" ? Number(rawCl) : Number.NaN;
    const tooBig = `内容超过 ${maxBytes / (1024 * 1024)}MiB`;
    if (Number.isFinite(declared) && declared > maxBytes) {
      res.destroy();
      reject(hashErr(tooBig));
      return;
    }
    const hash = createHash("sha256");
    const chunks: Buffer[] = [];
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
      if (size > maxBytes) {
        res.destroy();
        done(() => reject(hashErr(tooBig)));
        return;
      }
      hash.update(chunk);
      chunks.push(chunk);
    });
    res.on("end", () =>
      done(() =>
        resolve({ sha256: hash.digest("hex"), body: Buffer.concat(chunks).toString("utf8") })
      )
    );
    res.on("aborted", () => done(() => reject(hashErr("响应中断"))));
    res.on("error", (err) => done(() => reject(err)));
  });
}

/**
 * 抓一个源并算哈希：https-only、**手动**处理重定向（最多 2 跳、每跳重新校验）、
 * 非 2xx / 超限 / 被拒一律抛带短原因的错误。
 */
async function fetchHash(
  rawUrl: string,
  signal: AbortSignal,
  maxBytes: number
): Promise<{ sha256: string; body: string }> {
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
    if (current.protocol !== "https:") fail("仅允许 https 媒体源原始地址");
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
    return await readBody(res, maxBytes);
  }
}

/**
 * 计算源文档 SHA-256。**任何失败都不抛**：返回 `{ sha256: null, reason, body: null }`。
 * 整体 8s 硬超时（含 DNS / 重定向 / 读体），保证提交接口不会被慢抓取拖住。
 * 成功时 `body` = 这次抓取的正文（识别协议 / 内容类型直接用它，**不再发第二次请求**）。
 *
 * `opts.maxBytes`：响应体上限（默认 1 MiB）。站点统计（`src/lib/source-stats.ts`）读源文档时
 * 传 2 MiB —— 统计只要文档正文，口径见 CR-源统计stats §3.1（https-only / 8s / ≤2MB 不变）。
 */
export async function computeSourceSha256(
  rawUrl: string,
  opts: { maxBytes?: number } = {}
): Promise<SourceHashResult> {
  const maxBytes =
    typeof opts.maxBytes === "number" && opts.maxBytes > 0 ? opts.maxBytes : MAX_BYTES;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const work = (async (): Promise<SourceHashResult> => {
      try {
        const r = await fetchHash(rawUrl, controller.signal, maxBytes);
        return { sha256: r.sha256, reason: null, body: r.body };
      } catch (err) {
        return { sha256: null, reason: reasonOf(err), body: null };
      }
    })();
    // DNS 不可中止：与超时信号赛跑；被放弃的 work 已 catch 成结果，不会产生未处理拒绝
    const raced = await Promise.race([
      work,
      new Promise<SourceHashResult>((resolve) => {
        controller.signal.addEventListener(
          "abort",
          () => resolve({ sha256: null, reason: `抓取超时(${TIMEOUT_MS / 1000}s)`, body: null }),
          { once: true }
        );
      }),
    ]);
    return raced;
  } finally {
    clearTimeout(timer);
  }
}

/* ─────────────────────────── 导入深链（v1.0 字母表，任务 3/4 共用） ─────────────────────────── */

/**
 * v1.0 字母表（Kevin 定稿，**与 `src/lib/ppp-uri.ts` 逐项一致**）：
 * 每类两个子级（宽 → 严），导入字母与条目字母互不重叠。
 * **v1.0.4：评级字段只有一个 `rate`（值就是字母 a–x）**，本文件同样只按 `rate` 推导。
 *
 * | 评级                | 条目字母 | 导入字母 |
 * | ------------------- | -------- | -------- |
 * | 未分级（null）      | a → b    | c → d    |
 * | G                   | e → f    | g → h    |
 * | PG                  | i → j    | k → l    |
 * | PG-13               | m → n    | o → p    |
 * | R                   | q → r    | s → t    |
 * | NC-17               | u → v    | w → x    |
 *
 * 本文件独立实现一份（不能 import `ppp-uri.ts`：scripts/*.mjs 的 Node 类型剥离
 * 只认显式扩展名，而 Next 构建又不允许 `.ts` 扩展名导入）。**两处输出必须一致**，
 * 自检 `scripts/ppp-uri-selftest.mjs` 逐条比对。
 */
const IMPORT_LETTERS = {
  unrated: ["c", "d"],
  g: ["g", "h"],
  pg: ["k", "l"],
  pg13: ["o", "p"],
  r: ["s", "t"],
  nc17: ["w", "x"],
} as const satisfies Record<string, readonly [string, string]>;

/** 条目字母（只用于把 `rate` 字母反查回评级类；本站生成的一律是导入字母）。 */
const ENTRY_LETTERS = {
  unrated: ["a", "b"],
  g: ["e", "f"],
  pg: ["i", "j"],
  pg13: ["m", "n"],
  r: ["q", "r"],
  nc17: ["u", "v"],
} as const satisfies Record<string, readonly [string, string]>;

type ImportTier = keyof typeof IMPORT_LETTERS;

/** `rate` 字母（24 个已分配 a–x）→ 评级类。 */
const TIER_BY_LETTER: Record<string, ImportTier> = (() => {
  const map: Record<string, ImportTier> = {};
  for (const tier of Object.keys(IMPORT_LETTERS) as ImportTier[]) {
    for (const letter of IMPORT_LETTERS[tier]) map[letter] = tier;
    for (const letter of ENTRY_LETTERS[tier]) map[letter] = tier;
  }
  return map;
})();

const HEX64_RE = /^[0-9a-f]{64}$/;

/**
 * `sourceId`（v1.2 §0.1 / §3.2）：源登记侧分配的**稳定不透明标识**，
 * `^[a-z0-9]{8}$`（8 位小写字母 / 数字、无前缀）。
 * 库里 `sources.source_id` 是唯一真相源（`GENERATED ALWAYS AS ppp_source_id(id)`，
 * 由主键确定性派生，跨 URL / 内容版本变化稳定）；
 * **MUST NOT** 由 URL / 域名 / 路径 / 内容哈希 / 提交者地址派生。
 *
 * v1.1 的 `ppp_` + 10 位形态已随整列回填作废（生产库实测 5/5 行为 8 位）。
 */
export const SOURCE_ID_RE = /^[a-z0-9]{8}$/;

/** 值是否是合法的 `sourceId`（8 位 `[a-z0-9]`，无前缀）。 */
export function isSourceId(value: unknown): value is string {
  return typeof value === "string" && SOURCE_ID_RE.test(value);
}

/**
 * 评级输入（`rate` 字母 a–x / 五选一类 `g|pg|pg13|r|nc17` / null）→ 表内档位；
 * 非法值抛错（与站点实现同口径，**不静默降级**）。
 */
function importTierOf(rating: string | null | undefined): ImportTier {
  if (rating === null || rating === undefined) return "unrated";
  const raw = String(rating).trim().toLowerCase();
  if (!raw) {
    throw new Error(`ppp:// 地址非法：未知评级「${rating}」（rate 不能是空字符串）`);
  }
  if (raw.length === 1) {
    const tier = TIER_BY_LETTER[raw];
    if (!tier) {
      throw new Error(`ppp:// 地址非法：未知评级字母「${rating}」（rate 只能是 a–x）`);
    }
    return tier;
  }
  const key = raw.replace(/-/g, "");
  if (key === "unrated" || key === "none") return "unrated";
  if (key in IMPORT_LETTERS && key !== "unrated") return key as ImportTier;
  throw new Error(
    `ppp:// 地址非法：未知评级「${rating}」（rate 必须是字母 a–x，或 g / pg / pg13 / r / nc17）`
  );
}

/**
 * 源 → `rate` 字母（**唯一口径**，与 core `pickLetter(src, 'import', classKey)` 逐字节一致）：
 * 先按评级类取宽 / 严两个导入字母，再 `sha256(源 URL) % 2` 定子级（0 → 宽，1 → 严）。
 *
 * 迁移回填 `sources.rate` 与构建 `importUri` 都走这里，保证「rate = importUri 首段字母」。
 */
export function rateForSource(url: string, rating: string | null = null): string {
  const tier = importTierOf(rating);
  const pair = IMPORT_LETTERS[tier];
  // sha256(identity) % 2 = 摘要末位十六进制数字的奇偶（与站点实现的取模完全等价）。
  const digest = createHash("sha256").update(String(url), "utf8").digest("hex");
  return parseInt(digest.slice(-1), 16) % 2 === 0 ? pair[0] : pair[1];
}

/**
 * 源 → 导入深链（v1.2 形态，参数顺序固定 `src` → `m`… → `sha256` → `id`）：
 * `ppp://<rate>?src=<enc>[&m=<enc>…][&sha256=<hex>][&id=<sourceId>]`。
 *
 * - 字母 = `rateForSource(url, rating)`（`sha256(url) % 2` 在评级类的两个子字母里取）；
 * - `sha256` 为 64 位小写 hex 才追加，否则省略（**绝不**生成占位值）；
 * - `id` = 库里的 `sources.source_id`（v1.2），**必须**是 `^[a-z0-9]{8}$`；
 * - `mirrors` = `source_mirrors` 里按 position 升序的备用域名，非空时必须与 `sha256` 同现；
 * - 只收 https 绝对地址、禁 fragment（与 `buildImportUri` 同口径）。
 */
/** 生成侧硬线（规范 §3.8）：`encodeURIComponent` 后整串 >2048 不得输出（为二维码预留）。 */
export const IMPORT_URI_MAX = 2048;

/**
 * 站点侧的备用域名条数上限（Kevin 定：斐波那契计价、**最多 20 条**）。
 * 协议层不设上限（只受整串 ≤2048 约束），这条是站点策略，防「付了钱却拼不出地址」。
 */
export const MAX_MIRRORS = 20;

/**
 * 备用域名参数串（v1.1 §3.2：`&m=` 可重复、按声明顺序、**排在 `sha256` 之前**）。
 *
 * 库里存的是**裸域名**（`hm75.iddprxiou.cc`，见 `normalizeMirrorHost`）⇒ 这里统一补
 * `https://` 再编码；已经是绝对 https 的历史值原样使用。
 */
function mirrorParams(mirrors: string[] | null | undefined): string {
  if (!mirrors || mirrors.length === 0) return "";
  let out = "";
  for (const raw of mirrors) {
    if (typeof raw !== "string" || !raw.trim()) {
      throw new Error("ppp:// 地址非法：备用域名为空");
    }
    const value = raw.trim();
    const abs = /^https:\/\//i.test(value) ? value : `https://${value}`;
    if (!/^https:\/\/[^\s/?#@]+(\/|$)/i.test(abs)) {
      throw new Error(`ppp:// 地址非法：备用域名不是合法主机（「${value}」）`);
    }
    if (abs.includes("#")) {
      throw new Error("ppp:// 地址非法：备用域名禁止 fragment");
    }
    out += `&m=${encodeURIComponent(abs)}`;
  }
  return out;
}

/**
 * 生成导入深链（v1.2 形态，参数顺序固定）：
 * `ppp://<letter>?src=<enc>&m=<enc>[&m=…]&sha256=<hex>[&id=<sourceId>]`
 *
 * - `mirrors` 非空时 **必须**有 `sha256`（§3.2：`m` 与 `sha256` 同现，否则无法证明是同一份内容）；
 * - 整串编码后 >2048 → 抛错（生成侧硬线，不静默截断）；
 * - 字母 = `rateForSource(url, rating)`；`id` 必须是 8 位 `sourceId`。
 */
export function buildSourceImportUri(
  url: string,
  sha256: string | null,
  rate: string | null,
  id: string,
  mirrors: string[] = []
): string {
  if (typeof url !== "string" || !/^https:\/\//i.test(url)) {
    throw new Error("ppp:// 地址非法：只接受 https:// 绝对地址（拒绝 http / 相对路径）");
  }
  if (url.includes("#")) {
    throw new Error("ppp:// 地址非法：禁止 fragment（「#」必须编码为 %23）");
  }
  if (!isSourceId(id)) {
    throw new Error(
      `ppp:// 地址非法：id 必须是源登记侧分配的 sourceId（^[a-z0-9]{8}$，实际「${id}」）`
    );
  }
  const letter = rateForSource(url, rate);
  const src = encodeURIComponent(url);
  const hash = typeof sha256 === "string" && HEX64_RE.test(sha256) ? `&sha256=${sha256}` : "";
  const mirror = mirrorParams(mirrors);
  if (mirror && !hash) {
    throw new Error("ppp:// 地址非法：带备用域名时必须同时带内容哈希（sha256）");
  }
  const uri = `ppp://${letter}?src=${src}${mirror}${hash}&id=${id}`;
  if (uri.length > IMPORT_URI_MAX) {
    throw new Error(`导入地址过长（${uri.length} > ${IMPORT_URI_MAX}），请减少备用域名`);
  }
  return uri;
}


/**
 * 「永不 500」版构建：备用域名可能把整串顶过 2048（或库里有历史脏值），
 * 渲染层（首页卡片 / 短链落地页 / 清单 API）不能因此整页报错。
 *
 * 策略：先按 `MAX_MIRRORS` 截断，再**从尾部逐条退**，直到整串能被 `buildSourceImportUri`
 * 接受；返回实际采用的镜像列表（`dropped` = 退掉的条数，调用方可据此提示）。
 * 只有「连 0 条镜像都构建失败」（源地址 / id 本身非法）才返回 `null`。
 */
export function buildSourceImportUriSafe(
  url: string,
  sha256: string | null,
  rate: string | null,
  id: string,
  mirrors: string[] = []
): { uri: string; mirrors: string[]; dropped: number } | null {
  const capped = mirrors.slice(0, MAX_MIRRORS);
  for (let n = capped.length; n >= 0; n -= 1) {
    try {
      return {
        uri: buildSourceImportUri(url, sha256, rate, id, capped.slice(0, n)),
        mirrors: capped.slice(0, n),
        dropped: mirrors.length - n,
      };
    } catch {
      /* 继续减少，直到能拼出来 */
    }
  }
  return null;
}
