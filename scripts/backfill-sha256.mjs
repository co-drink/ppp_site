// npm run migrate 之外的回填：对 `sha256 IS NULL` 的 active 源逐个用与提交时
// **完全相同**的逻辑（src/lib/source-hash.ts 的 computeSourceSha256：https-only +
// SSRF 防护 + 手动重定向 ≤2 跳 + 1 MiB 上限 + 8s 超时）补算内容哈希并写回。
//
// 用法: node scripts/backfill-sha256.mjs
// 输出: 每行 URL + 结果（sha256 或失败原因），最后汇总 ok/failed。
// 红线: **绝不打印 DATABASE_URL**（凭据只从环境 / ~/.config/ppp/neon.env 读入内存）。
//
// 直接 import .ts：Node ≥22.18 默认开启类型剥离（type stripping），
// source-hash.ts 只用可擦除语法 + node 内置模块，且无跨文件依赖。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";
import { computeSourceSha256 } from "../src/lib/source-hash.ts";

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const p = path.join(os.homedir(), ".config", "ppp", "neon.env");
  if (!fs.existsSync(p)) throw new Error("DATABASE_URL not set and " + p + " missing");
  const txt = fs.readFileSync(p, "utf8");
  for (const line of txt.split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && m[1] === "DATABASE_URL") {
      return m[2].trim().replace(/^["']|["']$/g, "");
    }
  }
  throw new Error("DATABASE_URL not found in " + p);
}

const url = loadDatabaseUrl(); // 不打印
const client = new Client({ connectionString: url });
await client.connect();

const { rows } = await client.query(
  "select id, name, url from sources where status = 'active' and sha256 is null order by id"
);

let ok = 0;
let failed = 0;
for (const row of rows) {
  const result = await computeSourceSha256(String(row.url));
  if (result.sha256) {
    await client.query("update sources set sha256 = $1 where id = $2", [result.sha256, row.id]);
    ok += 1;
    console.log(`OK     [${row.id}] ${row.url}  sha256=${result.sha256}`);
  } else {
    failed += 1;
    console.log(`FAILED [${row.id}] ${row.url}  reason=${result.reason ?? "未知"}`);
  }
}

console.log(`汇总: ok=${ok} failed=${failed} 待回填=${rows.length}`);
await client.end();
