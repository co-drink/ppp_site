// npm run migrate — applies db/schema.sql to the Neon Postgres referenced by
// DATABASE_URL. The connection string is read from the environment or from
// ~/.config/ppp/neon.env and is NEVER printed.
//
// 语句切分支持单引号、双引号与 $tag$...$tag$（dollar-quoting）——
// schema.sql 里的 DO $ppp_migrate$ ... $ppp_migrate$ 块内含 ';'，不能裸按 ';' 切。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";
import { normalizeSourceUrl } from "../src/lib/url-norm.ts";
import { rateForSource } from "../src/lib/source-hash.ts";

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

/** 把 SQL 切成语句：尊重 '…'、"…" 与 $tag$…$tag$ 内的 ';'。 */
function splitStatements(sql) {
  const out = [];
  let cur = "";
  let dollarTag = null;
  let inSingle = false;
  let inDouble = false;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    if (dollarTag) {
      if (sql.startsWith(dollarTag, i)) {
        cur += dollarTag;
        i += dollarTag.length;
        dollarTag = null;
        continue;
      }
      cur += ch;
      i += 1;
      continue;
    }
    if (inSingle) {
      cur += ch;
      if (ch === "'") {
        if (sql[i + 1] === "'") {
          cur += "'";
          i += 2;
          continue;
        }
        inSingle = false;
      }
      i += 1;
      continue;
    }
    if (inDouble) {
      cur += ch;
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      cur += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      cur += ch;
      i += 1;
      continue;
    }
    if (ch === "$") {
      const m = /^\$[A-Za-z_]*\$/.exec(sql.slice(i));
      if (m) {
        dollarTag = m[0];
        cur += dollarTag;
        i += dollarTag.length;
        continue;
      }
    }
    if (ch === ";") {
      out.push(cur);
      cur = "";
      i += 1;
      continue;
    }
    cur += ch;
    i += 1;
  }
  if (cur.trim()) out.push(cur);

  return out.filter((s) => s.trim().length > 0);
}

/** 整行注释先行剥离（注释里可能出现引号 / dollar-quote 标记，先剥再切才不会打乱状态机）。 */
function stripLineComments(sql) {
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");
}

const TABLES = [
  "sources",
  "posts",
  "replies",
  "users",
  "wallet_auth_challenge",
  "star_ledger",
  "star_deposits",
  "source_stakes",
  "players",
  "player_votes",
];

const url = loadDatabaseUrl();
const schemaPath = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "db", "schema.sql");
const sql = fs.readFileSync(schemaPath, "utf8");

const client = new Client({ connectionString: url });
await client.connect();

const existing = new Set();
const res = await client.query(
  "select tablename from pg_tables where schemaname = 'public'"
);
for (const r of res.rows) existing.add(String(r.tablename));

for (const stmt of splitStatements(stripLineComments(sql))) {
  await client.query(stmt);
}

// ── 源文档内容哈希（§3.9）：sources.sha256 —— 幂等加列，再跑一次不报错。──
// 回填：node scripts/backfill-sha256.mjs（对 sha256 IS NULL 的 active 源补算）。
await client.query("ALTER TABLE sources ADD COLUMN IF NOT EXISTS sha256 text;");
const shaCol = await client.query(
  "select column_name from information_schema.columns " +
    "where table_schema = 'public' and table_name = 'sources' and column_name = 'sha256'"
);
if (!shaCol.rows.length) throw new Error("sources.sha256 缺失");
console.log("sources.sha256 列：存在（ALTER IF NOT EXISTS 幂等执行）");

// ── 自动识别（2026-12-06）：sources.protocol / sources.content_type 放宽为可空。──
// 只读 information_schema 打印，不改任何数据；连跑两次 npm run migrate 输出逐字一致。
const autoCols = await client.query(
  "select column_name, is_nullable from information_schema.columns " +
    "where table_schema = 'public' and table_name = 'sources' " +
    "and column_name in ('protocol', 'content_type') order by column_name"
);
for (const r of autoCols.rows) {
  console.log(
    `sources.${r.column_name} 列：${r.is_nullable === "YES" ? "可空（NULL = 自动识别失败）" : "NOT NULL（未放宽！）"}`
  );
}
const protoCheck = await client.query(
  "select pg_get_constraintdef(oid) as def from pg_constraint " +
    "where conrelid = 'sources'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%protocol%'"
);
for (const r of protoCheck.rows) console.log(`sources.protocol CHECK：保留（${r.def}）`);

// ── 成人标记（v0.8 §3.10）：sources.mature —— 列已存在，**v1.0 起 deprecated（保留但不再写入）**。
//    成人标记改为 `rating_class = 'nc17'` 派生；这里只做存在性校验 + 打印，再跑一次不报错。──
const matureCol = await client.query(
  "select column_name from information_schema.columns " +
    "where table_schema = 'public' and table_name = 'sources' and column_name = 'mature'"
);
if (!matureCol.rows.length) throw new Error("sources.mature 缺失");
console.log("sources.mature 列：存在（deprecated，保留但不再写入）");

// ── 内容评级（v1.0 字母表）：sources.rating_class ∈ {g,pg,pg13,r,nc17} | NULL（未分级）。
//    **v1.0.4 起 deprecated**：列与约束保留但**不再写入**（评级唯一来源是 `sources.rate`）。
//    历史回填（mature=true → 'nc17'）保持幂等；输出不含会变的计数，连跑两次一致。──
await client.query("ALTER TABLE sources ADD COLUMN IF NOT EXISTS rating_class text;");
const ratingCol = await client.query(
  "select column_name from information_schema.columns " +
    "where table_schema = 'public' and table_name = 'sources' and column_name = 'rating_class'"
);
if (!ratingCol.rows.length) throw new Error("sources.rating_class 缺失");
await client.query(
  "update sources set rating_class = 'nc17' where rating_class is null and mature = true"
);
console.log("sources.rating_class 列：存在（deprecated，保留但不再写入）");

// ── 评级唯一来源（v1.0.4）：sources.rate = 评级字母（a–x，值即字母、类由它推导）。
//    回填规则：原 `rating_class`（NULL = 未分级）→ 该类的宽字母，再按 `sha256(源 URL) % 2`
//    选宽 / 严（与 core `pickLetter` 同公式，实现共用 src/lib/source-hash.ts#rateForSource）。
//    幂等：只回填 `rate IS NULL` 的行；输出只打印列存在性与分布，连跑两次逐字一致。──
await client.query("ALTER TABLE sources ADD COLUMN IF NOT EXISTS rate text;");
const rateCol = await client.query(
  "select column_name from information_schema.columns " +
    "where table_schema = 'public' and table_name = 'sources' and column_name = 'rate'"
);
if (!rateCol.rows.length) throw new Error("sources.rate 缺失");
const pendingRate = await client.query(
  "select id, url, rating_class from sources where rate is null order by id"
);
for (const row of pendingRate.rows) {
  const rating = row.rating_class == null ? null : String(row.rating_class);
  const rate = rateForSource(String(row.url), rating);
  await client.query("update sources set rate = $1 where id = $2 and rate is null", [rate, row.id]);
}
const rateDist = await client.query(
  "select coalesce(rate, '(null)') as k, count(*)::int as n from sources group by 1 order by 1"
);
console.log("sources.rate 列：存在（v1.0.4 评级唯一字段，值 = 字母 a–x）");
console.log("sources.rate 分布：" + rateDist.rows.map((r) => `${r.k}=${r.n}`).join(", "));


// ── 同 URL 去重（v0.8.1）：sources.url_norm + 唯一索引 uq_sources_url_norm。──
// 顺序固定：加列 → 用 url-norm.ts 的同一函数回填 → 查重 → 建唯一索引；连跑两次不报错。
await client.query("ALTER TABLE sources ADD COLUMN IF NOT EXISTS url_norm text;");
const pendingNorm = await client.query(
  "select id, url from sources where url_norm is null order by id"
);
let backfilled = 0;
for (const row of pendingNorm.rows) {
  const norm = normalizeSourceUrl(String(row.url));
  try {
    await client.query("update sources set url_norm = $1 where id = $2", [norm, row.id]);
    backfilled += 1;
  } catch (err) {
    if (err && err.code === "23505") {
      throw new Error(
        `url_norm 回填冲突：源 id=${row.id} 规范化后与已有源重复（${norm}），请先人工处理`
      );
    }
    throw err;
  }
}
const dupNorm = await client.query(
  "select url_norm, count(*)::int as n, array_agg(id order by id) as ids " +
    "from sources where url_norm is not null group by url_norm having count(*) > 1"
);
if (dupNorm.rows.length) {
  for (const r of dupNorm.rows) {
    console.log(`  重复 url_norm: ${r.url_norm} → ids ${r.ids.join(",")}`);
  }
  throw new Error("sources.url_norm 存在重复值，唯一索引无法建立");
}
await client.query("CREATE UNIQUE INDEX IF NOT EXISTS uq_sources_url_norm ON sources (url_norm);");
const idx = await client.query(
  "select indexname from pg_indexes where schemaname = 'public' and indexname = 'uq_sources_url_norm'"
);
if (!idx.rows.length) throw new Error("uq_sources_url_norm 索引缺失");
console.log(
  `sources.url_norm 列：存在；本次回填 ${backfilled} 行；uq_sources_url_norm 唯一索引：存在`
);

// ── 稳定源标识（v1.1 §0.1 / §3.2 / §3.9）：sources.source_id —— 列 / 默认值 / 唯一索引在建表段
//    （db/schema.sql）里幂等确保；这里只做**只读**校验并打印，不改任何数据。
//    连跑两次 npm run migrate：NULL 数恒 0、distinct = 总数（第二次不新增、不重生成已有值）。
const sidCol = await client.query(
  "select column_name, is_nullable, column_default from information_schema.columns " +
    "where table_schema = 'public' and table_name = 'sources' and column_name = 'source_id'"
);
if (!sidCol.rows.length) throw new Error("sources.source_id 缺失");
const sidStats = await client.query(
  "select count(*)::int as total, count(*) filter (where source_id is null)::int as nulls, " +
    "count(distinct source_id)::int as distincts from sources"
);
const sidIdx = await client.query(
  "select indexname from pg_indexes where schemaname = 'public' and indexname = 'uq_sources_source_id'"
);
if (!sidIdx.rows.length) throw new Error("uq_sources_source_id 索引缺失");
const s = sidStats.rows[0];
if (s.nulls !== 0) throw new Error(`sources.source_id 仍有 ${s.nulls} 行 NULL`);
if (s.distincts !== s.total) throw new Error("sources.source_id 存在重复值");
console.log(
  `sources.source_id 列：存在（NOT NULL，GENERATED ALWAYS AS ppp_source_id(id) STORED；${
    sidCol.rows[0].is_nullable === "NO" ? "已置 NOT NULL" : "未置 NOT NULL！"
  }）`
);
console.log(
  `sources.source_id 校验：total=${s.total} null=${s.nulls} distinct=${s.distincts}；uq_sources_source_id 唯一索引：存在`
);

// ── 播放器种子（幂等，Kevin 2026-12-06）：LunaBox 首条社区播放器。──
// ON CONFLICT DO NOTHING（无冲突目标 = 任何唯一键都不覆盖已有行）：连跑两次 npm run migrate
// 只插一次，已有人工修改过的行**一字不改**；下载地址不入库（派生 = repo_url + '/releases'）。
await client.query(
  `insert into players (slug, name, platforms, repo_url, version, status)
   values ('lunabox', 'LunaBox', array['macOS','Android','iOS'],
           'https://github.com/cloud-cottage/lunabox', '1.0.0', 'active')
   on conflict do nothing`
);
const lunabox = await client.query(
  "select id, slug, name, platforms, repo_url, version, status from players where slug = 'lunabox'"
);
if (!lunabox.rows.length) throw new Error("players 种子缺失：lunabox 未写入");
{
  const r = lunabox.rows[0];
  console.log(
    `players 种子：lunabox 已就位（id=${r.id} name=${r.name} platforms={${r.platforms.join(",")}} ` +
      `repo_url=${r.repo_url} version=${r.version} status=${r.status}；ON CONFLICT 不覆盖已有行）`
  );
}

for (const t of TABLES) {
  console.log(`表 ${t}: ${existing.has(t) ? "已存在（幂等跳过建表，索引/列改名已确保存在）" : "已创建"}`);
}

for (const t of TABLES) {
  const c = await client.query(`select count(*)::int as n from ${t}`);
  console.log(`select count(*) from ${t} => ${c.rows[0].n}`);
}

const renamed = await client.query(
  "select table_name, column_name from information_schema.columns " +
    "where table_schema='public' and column_name in ('author_address','submitted_by_address') " +
    "order by table_name, column_name"
);
console.log(
  "地址列：" +
    (renamed.rows.length
      ? renamed.rows.map((r) => `${r.table_name}.${r.column_name}`).join(", ")
      : "（无）")
);

const stars = await client.query(
  "select table_name, column_name, data_type from information_schema.columns " +
    "where table_schema='public' and (column_name = 'trust_weight' or table_name in ('star_ledger','star_deposits','source_stakes')) " +
    "order by table_name, column_name"
);
console.log("Star 表/列：");
for (const r of stars.rows) {
  console.log(`  ${r.table_name}.${r.column_name} (${r.data_type})`);
}
if (!stars.rows.some((r) => r.table_name === "sources" && r.column_name === "trust_weight")) {
  throw new Error("sources.trust_weight 缺失");
}

// ── 阶段 A（2026-12-08）：settings / star_deposits.rate / source_mirrors —— 只读校验。──
// **只读不写**：连跑两次 npm run migrate 输出逐字一致；`fuel_usdc_rate` 的种子是
// ON CONFLICT DO NOTHING，人工改过的值这里打印的仍是改后的值（硬验收 2：不被重置）。
const fuelRateSeed = await client.query("select value from settings where key = $1", [
  "fuel_usdc_rate",
]);
if (!fuelRateSeed.rows.length) throw new Error("settings.fuel_usdc_rate 种子缺失");
console.log(
  `settings.fuel_usdc_rate：存在（当前值=${fuelRateSeed.rows[0].value}；种子 ON CONFLICT DO NOTHING，不覆盖人工值）`
);
const depRateCol = await client.query(
  "select column_name, is_nullable from information_schema.columns " +
    "where table_schema = 'public' and table_name = 'star_deposits' and column_name = 'rate'"
);
if (!depRateCol.rows.length) throw new Error("star_deposits.rate 缺失");
console.log(
  `star_deposits.rate 列：存在（${depRateCol.rows[0].is_nullable === "YES" ? "可空" : "NOT NULL"},记录入账当时的兑换率）`
);
const mirrorTbl = await client.query(
  "select tablename from pg_tables where schemaname = 'public' and tablename = 'source_mirrors'"
);
if (!mirrorTbl.rows.length) throw new Error("source_mirrors 缺失");
const mirrorUq = await client.query(
  "select indexname from pg_indexes where schemaname = 'public' and tablename = 'source_mirrors' " +
    "and indexdef like '%UNIQUE%'"
);
if (!mirrorUq.rows.length) throw new Error("source_mirrors 唯一索引缺失");
console.log(
  `source_mirrors 表：存在（${mirrorUq.rows.map((r) => r.indexname).join(", ")}；fee_paid = 该条实付 FUEL）`
);

await client.end();
console.log("migrate 完成");
