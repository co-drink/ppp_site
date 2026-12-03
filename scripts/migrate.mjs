// npm run migrate — applies db/schema.sql to the Neon Postgres referenced by
// DATABASE_URL. The connection string is read from the environment or from
// ~/.config/ppp/neon.env and is NEVER printed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";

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

const url = loadDatabaseUrl();
const schemaPath = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "db", "schema.sql");
const sql = fs.readFileSync(schemaPath, "utf8");

const client = new Client({ connectionString: url });
await client.connect();

const existing = new Set();
const res = await client.query(
  "select to_regclass('public.sources') s, to_regclass('public.posts') p, to_regclass('public.replies') r"
);
const row = res.rows[0];
if (row.s) existing.add("sources");
if (row.p) existing.add("posts");
if (row.r) existing.add("replies");

const statements = sql
  .split(";")
  .map((s) =>
    s
      .split("\n")
      .filter((line) => !line.trim().startsWith("--"))
      .join("\n")
      .trim()
  )
  .filter((s) => s.length > 0);

for (const stmt of statements) {
  await client.query(stmt);
}

for (const t of ["sources", "posts", "replies"]) {
  console.log(`表 ${t}: ${existing.has(t) ? "已存在（幂等跳过建表，索引已确保存在）" : "已创建"}`);
}

for (const t of ["sources", "posts", "replies"]) {
  const c = await client.query(`select count(*)::int as n from ${t}`);
  console.log(`select count(*) from ${t} => ${c.rows[0].n}`);
}

await client.end();
console.log("migrate 完成");
