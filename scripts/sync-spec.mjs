#!/usr/bin/env node
// 把 PPP 规范真源同步到 <site>/content/PPP.spec.md（构建输入副本）。
//
// 用法：
//   node scripts/sync-spec.mjs            # 复制（默认）
//   node scripts/sync-spec.mjs --check    # 只比对：不一致则退出码 1
//
// 本仓已从 co-drink/ppp 拆出（仓内不再有 ../docs），故真源**跨仓取**，两级：
//   1. 环境变量：PPP_SPEC_SRC=/abs/path/PPP.spec.md
//   2. GitHub：raw.githubusercontent.com 的 docs/PPP.spec.md（拿不到再回退
//      API contents；私有仓用环境变量或 ~/.config/git/co-drink.env 里的
//      GITHUB_TOKEN 加 `Authorization: Bearer` —— **token 只在内存里读，
//      不打印、不写进本仓任何文件**）。
//   3. 两级都拿不到：打印「未取得上游规范，仅保留已提交副本（未同步）」；
//      同步模式在 content/ 副本存在时退出 0（构建不受影响），
//      **--check 一律退出 1**（取不到上游 = 未知，不得假绿）。
//
// 约定：上游 docs/ 是真源（本脚本永不写它）；content/ 是入库的构建副本。

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(scriptDir, "..");
const target = path.join(siteDir, "content", "PPP.spec.md");

const checkOnly = process.argv.includes("--check");

const UPSTREAM_RAW =
  "https://raw.githubusercontent.com/co-drink/ppp/main/docs/PPP.spec.md";
const UPSTREAM_API =
  "https://api.github.com/repos/co-drink/ppp/contents/docs/PPP.spec.md?ref=main";
const TOKEN_FILE = path.join(os.homedir(), ".config", "git", "co-drink.env");

const NO_SOURCE_MSG = "[sync-spec] 未取得上游规范，仅保留已提交副本（未同步）";

function readOrNull(p) {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

// 只读 token：环境变量优先，其次 ~/.config/git/co-drink.env。绝不落盘、绝不打印。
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

// 两级取源；都拿不到返回 null（并已打印原因）。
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
        (token ? "" : "（无 GITHUB_TOKEN，私有仓需 ~/.config/git/co-drink.env）")
    );
  } catch (err) {
    console.error(
      `[sync-spec] 上游获取失败：raw=${rawStatus}，api=${err?.name || "Error"}`
    );
  }
  return null;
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

if (checkOnly) {
  if (dstText == null) {
    console.error("[sync-spec] 错误：content/PPP.spec.md 不存在，无法比对。");
    process.exit(1);
  }
  if (dstText === srcText) {
    console.log(`[sync-spec] OK：content/PPP.spec.md 与 ${source.label} 一致。`);
    process.exit(0);
  }
  console.error("spec 已变更，请跑 npm run sync-spec");
  process.exit(1);
}

if (dstText == null) {
  console.error("[sync-spec] 错误：content/PPP.spec.md 不存在，无法获得已提交副本。");
  process.exit(1);
}

if (dstText === srcText) {
  console.log(
    `[sync-spec] 已是最新：${path.relative(siteDir, target)}（源 ${source.label}）。`
  );
  process.exit(0);
}

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, srcText, "utf8");
console.log(
  `[sync-spec] 已同步 ${source.label} -> ${target}（${Buffer.byteLength(srcText)} bytes）。`
);
process.exit(0);
