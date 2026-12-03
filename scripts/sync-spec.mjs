#!/usr/bin/env node
// 把 <repo>/docs/PPP.spec.md 同步到 site/content/PPP.spec.md（构建输入副本）。
//
// 用法：
//   node scripts/sync-spec.mjs            # 复制（默认）
//   node scripts/sync-spec.mjs --check    # 只比对：不一致则退出码 1
//
// 约定：
//   - docs/ 是真源（永远不被本脚本修改）；content/ 是入库的构建副本。
//   - 源文件不存在时**不报错**（例如 Vercel 只上传 site/），打印提示后
//     继续使用已提交的 content/ 副本，退出码 0。

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const siteDir = path.resolve(scriptDir, ".."); // site/
const target = path.join(siteDir, "content", "PPP.spec.md");

const checkOnly = process.argv.includes("--check");

// 真源候选：脚本相对路径优先（<repo>/docs），再兜底 cwd 相关路径。
const rootCandidates = [
  path.resolve(scriptDir, "..", "..", "docs", "PPP.spec.md"), // <repo>/docs
  path.join(process.cwd(), "docs", "PPP.spec.md"),
  path.join(process.cwd(), "..", "docs", "PPP.spec.md"),
  path.join(process.cwd(), "..", "..", "docs", "PPP.spec.md"),
];

const source = rootCandidates.find((p) => fs.existsSync(p)) ?? null;

function readOrNull(p) {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

if (!source) {
  console.log(
    "[sync-spec] 未找到真源 docs/PPP.spec.md（可能只上传了 site/），" +
      "使用已提交的 content/ 副本。"
  );
  if (!fs.existsSync(target)) {
    console.error(
      "[sync-spec] 错误：content/PPP.spec.md 也不存在，无法获得规范正文。"
    );
    process.exit(1);
  }
  process.exit(0);
}

const srcText = readOrNull(source);
const dstText = readOrNull(target);

if (checkOnly) {
  if (dstText === srcText) {
    console.log(`[sync-spec] OK：content/PPP.spec.md 与 ${path.relative(process.cwd(), source)} 一致。`);
    process.exit(0);
  }
  console.error("spec 已变更，请跑 npm run sync-spec");
  process.exit(1);
}

if (dstText === srcText) {
  console.log(`[sync-spec] 已是最新：${path.relative(siteDir, target)}（源 ${source}）。`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, srcText, "utf8");
console.log(
  `[sync-spec] 已同步 ${source} -> ${target}（${Buffer.byteLength(srcText)} bytes）。`
);
process.exit(0);
