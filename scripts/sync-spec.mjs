#!/usr/bin/env node
// 把 PPP 规范真源同步到 <site>/content/PPP.spec.md（构建输入副本），
// 并同步写 <site>/content/spec-meta.json（版本/日期/同步时间/取源/字节数/sha256）。
//
// 用法：
//   node scripts/sync-spec.mjs            # 复制（默认）+ 写元数据，幂等
//   node scripts/sync-spec.mjs --check    # 部署闸：正文或元数据任一不符则退出码 1
//
// 本仓已从 co-drink/ppp 拆出（仓内不再有 ../docs），故真源**跨仓取**，三级顺序：
//   1. 环境变量：PPP_SPEC_SRC=/abs/path/PPP.spec.md（本地路径，优先级最高，始终保留）
//   2. 公开镜像 raw：https://raw.githubusercontent.com/co-drink/pppig/main/PPP.spec.md
//      （co-drink/pppig 是**公开**镜像仓，无需 token、无需登录即可拉取）
//   3. GitHub API contents：.../repos/co-drink/pppig/contents/PPP.spec.md?ref=main
//      （公开仓不需要鉴权；GITHUB_TOKEN **仅作 API 限流兜底**，可从环境变量或
//        ~/.config/git/co-drink.env 读 —— 只在内存里读，不打印、不写进本仓任何文件）
//   三级都拿不到：打印「未取得上游规范，仅保留已提交副本（未同步）」；
//      同步模式在 content/ 副本存在时退出 0（构建不受影响），
//      **--check 一律退出 1**（取不到上游 = 未知，不得假绿）。
//
// 约定：上游 pppig 是真源（本脚本永不写它）；content/ 是入库的构建副本。
// 幂等：正文与元数据都没变时不重写任何文件、不刷新 syncedAt（否则每次构建都产生脏 diff）。

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(scriptDir, "..");
const target = path.join(siteDir, "content", "PPP.spec.md");
const metaTarget = path.join(siteDir, "content", "spec-meta.json");

const checkOnly = process.argv.includes("--check");

// 公开镜像仓 co-drink/pppig（public）：PPP.spec.md + README + schemas/ + LICENSE。
const UPSTREAM_RAW =
  "https://raw.githubusercontent.com/co-drink/pppig/main/PPP.spec.md";
const UPSTREAM_API =
  "https://api.github.com/repos/co-drink/pppig/contents/PPP.spec.md?ref=main";
const TOKEN_FILE = path.join(os.homedir(), ".config", "git", "co-drink.env");

const NO_SOURCE_MSG = "[sync-spec] 未取得上游规范，仅保留已提交副本（未同步）";

function readOrNull(p) {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

function sha256Of(text) {
  return crypto.createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex");
}

// UTC+8（Asia/Shanghai）的 ISO8601，形如 2026-12-06T20:15:00+08:00。
function isoNowUtc8() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace(/\.\d{3}Z$/, "+08:00");
}

// 从正文解析规范版本/日期；解析失败回退 "unknown"，绝不报错退出。
// 形如：| 规范版本 | `1.0.6`（…说明…） |   /   | 日期 | 2026-12-05 |
function parseVersionDate(text) {
  const v = text.match(/^\|\s*规范版本\s*\|\s*`([^`]+)`/m)
    || text.match(/^\|\s*规范版本\s*\|\s*([^|\s]+)/m);
  const d = text.match(/^\|\s*日期\s*\|\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/m);
  return {
    version: v ? v[1].trim() : "unknown",
    date: d ? d[1].trim() : "unknown",
  };
}

// 只读 token：环境变量优先，其次 ~/.config/git/co-drink.env。绝不落盘、绝不打印。
// 仅作 API 限流兜底 —— 公开仓 co-drink/pppig 无需 token。
function loadToken() {
  const fromEnv = (process.env.GITHUB_TOKEN || "").trim();
  if (fromEnv) return fromEnv;
  const txt = readOrNull(TOKEN_FILE);
  if (txt == null) return null;
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?GITHUB_TOKEN\s*=\s*(.*)$/);
    if (!m) continue;
    const v = m[1].trim().replace(/^(['"])([\s\S]*)\1$/, "$2").trim();
    if (v) return v;
  }
  return null;
}

async function fetchText(url, headers = {}) {
  const res = await fetch(url, {
    headers: { "User-Agent": "ppp-site-sync-spec", ...headers },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, text: await res.text() };
}

// 三级取源；都拿不到返回 null（并已打印原因）。
async function resolveSource() {
  const envPath = (process.env.PPP_SPEC_SRC || "").trim();
  if (envPath) {
    const abs = path.resolve(envPath);
    const text = readOrNull(abs);
    if (text == null) {
      console.error(`[sync-spec] 错误：PPP_SPEC_SRC=${abs} 读取失败（不存在或不可读）。`);
      return null;
    }
    return { label: abs, text };
  }

  let rawStatus = null;
  try {
    const r = await fetchText(UPSTREAM_RAW);
    if (r.ok) return { label: UPSTREAM_RAW, text: r.text };
    rawStatus = String(r.status);
  } catch (err) {
    rawStatus = `${err?.name || "Error"}`;
  }

  const token = loadToken();
  try {
    const headers = { Accept: "application/vnd.github.raw+json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetchText(UPSTREAM_API, headers);
    if (r.ok) return { label: UPSTREAM_API, text: r.text };
    console.error(
      `[sync-spec] 上游获取失败：raw=${rawStatus}，api=${r.status}` +
        (token ? "" : "（公开仓无需 token；GITHUB_TOKEN 仅作限流兜底）")
    );
  } catch (err) {
    console.error(
      `[sync-spec] 上游获取失败：raw=${rawStatus}，api=${err?.name || "Error"}`
    );
  }
  return null;
}

function readMetaOrNull() {
  const txt = readOrNull(metaTarget);
  if (txt == null) return null;
  try {
    const m = JSON.parse(txt);
    return m && typeof m === "object" ? m : null;
  } catch {
    return null;
  }
}

function metaCore(m) {
  if (!m) return null;
  return {
    version: m.version,
    date: m.date,
    source: m.source,
    bytes: m.bytes,
    sha256: m.sha256,
  };
}

const source = await resolveSource();
const dstText = readOrNull(target);

if (!source) {
  console.error(`${NO_SOURCE_MSG}。`);
  if (dstText == null) {
    console.error("[sync-spec] 错误：content/PPP.spec.md 也不存在，无法获得规范正文。");
    process.exit(1);
  }
  // 取不到上游：同步模式保留已提交副本（构建不受影响）；--check 一律非 0。
  process.exit(checkOnly ? 1 : 0);
}

const srcText = source.text;
const parsed = parseVersionDate(srcText);
const srcBytes = Buffer.byteLength(srcText);
const srcSha = sha256Of(srcText);

// ---------------------------------------------------------------- --check：部署闸
if (checkOnly) {
  const fail = (reason) => {
    console.error(`[sync-spec] check 失败：${reason}`);
    process.exit(1);
  };

  if (dstText == null) fail("content/PPP.spec.md 不存在，无法比对。");

  const dstSha = sha256Of(dstText);
  if (dstText !== srcText) {
    fail(
      `正文与上游不一致（副本 ${Buffer.byteLength(dstText)} B / sha256 ${dstSha}；` +
        `上游 ${srcBytes} B / sha256 ${srcSha}，源 ${source.label}），请跑 npm run sync-spec`
    );
  }

  const metaText = readOrNull(metaTarget);
  if (metaText == null) fail("content/spec-meta.json 不存在，请跑 npm run sync-spec");
  let meta;
  try {
    meta = JSON.parse(metaText);
  } catch (err) {
    fail(`content/spec-meta.json 不是合法 JSON（${err?.message || err}），请跑 npm run sync-spec`);
  }
  if (!meta || typeof meta !== "object") {
    fail("content/spec-meta.json 不是对象，请跑 npm run sync-spec");
  }

  if (typeof meta.sha256 !== "string" || meta.sha256 !== dstSha) {
    fail(
      `元数据 sha256=${meta.sha256 ?? "（缺）"} 与副本实际 sha256=${dstSha} 不一致，` +
        "请跑 npm run sync-spec"
    );
  }

  const dstParsed = parseVersionDate(dstText);
  if (typeof meta.version !== "string" || meta.version !== dstParsed.version) {
    fail(
      `元数据 version=${meta.version ?? "（缺）"} 与副本解析出的版本=${dstParsed.version} 不一致，` +
        "请跑 npm run sync-spec"
    );
  }

  if (Number(meta.bytes) !== Buffer.byteLength(dstText)) {
    fail(
      `元数据 bytes=${meta.bytes ?? "（缺）"} 与副本实际字节数=${Buffer.byteLength(dstText)} 不一致，` +
        "请跑 npm run sync-spec"
    );
  }

  console.log(
    `[sync-spec] OK：正文与元数据均一致（v${dstParsed.version}，${dstSha.slice(0, 12)}…，源 ${source.label}）。`
  );
  process.exit(0);
}

// ---------------------------------------------------------------- 同步（默认模式）
if (dstText == null) {
  console.error("[sync-spec] 错误：content/PPP.spec.md 不存在，无法获得已提交副本。");
  process.exit(1);
}

const existingMeta = readMetaOrNull();
const contentChanged = dstText !== srcText;
const core = { version: parsed.version, date: parsed.date, source: source.label, bytes: srcBytes, sha256: srcSha };
const sameCore =
  existingMeta != null &&
  JSON.stringify(metaCore(existingMeta)) === JSON.stringify(core) &&
  typeof existingMeta.syncedAt === "string";

// 正文与元数据都没变：什么都不写，也不刷新 syncedAt（幂等）。
if (!contentChanged && sameCore) {
  console.log(
    `[sync-spec] 已是最新：${path.relative(siteDir, target)}（源 ${source.label}，v${core.version}，元数据未变）。`
  );
  process.exit(0);
}

const desired = {
  version: core.version,
  date: core.date,
  syncedAt: sameCore ? existingMeta.syncedAt : isoNowUtc8(),
  source: core.source,
  bytes: core.bytes,
  sha256: core.sha256,
};

fs.mkdirSync(path.dirname(target), { recursive: true });

if (contentChanged) {
  fs.writeFileSync(target, srcText, "utf8");
  console.log(
    `[sync-spec] 已同步 ${source.label} -> ${path.relative(siteDir, target)}（${srcBytes} bytes）。`
  );
}

const metaNeedsWrite =
  readOrNull(metaTarget) !== JSON.stringify(desired, null, 2) + "\n";
if (metaNeedsWrite) {
  fs.writeFileSync(metaTarget, JSON.stringify(desired, null, 2) + "\n", "utf8");
  console.log(
    `[sync-spec] 已写 ${path.relative(siteDir, metaTarget)}（v${desired.version}，${desired.date}，syncedAt ${desired.syncedAt}）。`
  );
}

process.exit(0);
