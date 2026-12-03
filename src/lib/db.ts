import { Pool } from "pg";

// Postgres (Neon) 连接池。连接串只从环境变量 DATABASE_URL 读取，绝不打印。
// 惰性创建 + globalThis 单例：dev 热重载不会泄漏连接。

type GlobalWithPool = typeof globalThis & { __pppPool?: Pool };
const g = globalThis as GlobalWithPool;

function getPool(): Pool {
  if (!g.__pppPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not configured");
    g.__pppPool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 30_000 });
  }
  return g.__pppPool;
}

export async function query<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  const res = await getPool().query(text, params as never[]);
  return res.rows as T[];
}

export async function queryOne<T = Record<string, unknown>>(
  text: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}
