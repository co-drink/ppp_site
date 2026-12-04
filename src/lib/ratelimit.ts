// 按**钱包地址**限流（键 = 小写地址）：
//   · 写操作（发帖 / 回复 / 删帖 / 管理操作）：10 分钟内最多 10 次；
//   · 新源提交：24 小时内最多 3 次。
// ⚠️ 内存 Map —— 仅单实例有效：多进程/多实例部署时各自计数，不共享。

const WRITE_WINDOW_MS = 10 * 60 * 1000; // 10 分钟
const MAX_WRITES = 10; // 10 分钟内最多 10 次写操作

const SUBMIT_WINDOW_MS = 24 * 60 * 60 * 1000; // 24 小时
const MAX_SUBMITS = 3; // 24 小时内最多 3 次提交

const writeBuckets = new Map<string, number[]>();
const submitBuckets = new Map<string, number[]>();

function hit(
  buckets: Map<string, number[]>,
  address: string,
  windowMs: number,
  max: number
): { ok: boolean; retryAfterSec: number } {
  const key = address.trim().toLowerCase();
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);

  if (hits.length >= max) {
    const retryAfterSec = Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
    return { ok: false, retryAfterSec };
  }

  hits.push(now);
  buckets.set(key, hits);

  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
    }
  }
  return { ok: true, retryAfterSec: 0 };
}

/** 写操作限流：同一地址 10 分钟内最多 10 次。 */
export function checkRateLimit(address: string): { ok: boolean; retryAfterSec: number } {
  return hit(writeBuckets, address, WRITE_WINDOW_MS, MAX_WRITES);
}

/** 新源提交限流：同一地址 24 小时内最多 3 次。 */
export function checkSubmitLimit(address: string): { ok: boolean; retryAfterSec: number } {
  return hit(submitBuckets, address, SUBMIT_WINDOW_MS, MAX_SUBMITS);
}
