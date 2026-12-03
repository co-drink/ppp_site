// 简单限流：同邮箱 10 分钟内最多 5 次写入。
// ⚠️ 内存 Map —— 仅单实例有效：多进程/多实例部署时各自计数，不共享。

const WINDOW_MS = 10 * 60 * 1000; // 10 分钟
const MAX_WRITES = 5; // 最多 5 次写入

const buckets = new Map<string, number[]>();

export function checkRateLimit(email: string): { ok: boolean; retryAfterSec: number } {
  const key = email.trim().toLowerCase();
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < WINDOW_MS);

  if (hits.length >= MAX_WRITES) {
    const retryAfterSec = Math.max(1, Math.ceil((hits[0] + WINDOW_MS - now) / 1000));
    return { ok: false, retryAfterSec };
  }

  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= WINDOW_MS)) buckets.delete(k);
    }
  }
  return { ok: true, retryAfterSec: 0 };
}
