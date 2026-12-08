// FUEL 计价（阶段 A，2026-12-08）——**纯函数，零本地 import**。
//
// 规则（Kevin 已定）：
//   · 提交媒体源：固定 `SUBMIT_FEE` = 1 FUEL/次；
//   · 每条备用地址（mirror）：第 n 条 = `mirrorFee(n)` = fib(n+1) → 1, 2, 3, 5, 8, 13, 21, 34…
//     无定价上限（真正的硬线是链接长度，属后一阶段）；`totalMirrorFee(count)` = 累加；
//   · **扣了就扣**：删备域 / 删源一律不退（账本没有退款路径）。
//
// 本文件刻意不 import 任何本地模块（不碰 db / stars / pg）：这样 `node --test`
// 可以直接 import 这个 .ts 跑单测（scripts/fuel-selftest.mjs），不需要打包器。
// 需要事务的扣费实现在 `@/lib/fuel-ledger`（chargeFee / assertBalance）。

/** 提交一个媒体源的固定费用（FUEL）。 */
export const SUBMIT_FEE = 1;

/**
 * 第 `position` 条备用地址的价格（FUEL）。
 * fib(1)=1、fib(2)=1，本题要的是 fib(n+1)：position 1..8 → 1,2,3,5,8,13,21,34。
 * position 不是 ≥1 的整数 → RangeError。超过 Number.MAX_SAFE_INTEGER → RangeError
 * （整数溢出护栏，不是定价上限；真实场景受链接长度硬线约束，远到不了这里）。
 */
export function mirrorFee(position: number): number {
  if (!Number.isInteger(position) || position < 1) {
    throw new RangeError("position 必须是 ≥1 的整数");
  }
  let a = BigInt(1); // fib(1)
  let b = BigInt(1); // fib(2)
  for (let i = 2; i <= position; i += 1) {
    const next = a + b;
    a = b;
    b = next;
  }
  if (b > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError("备用地址数量超出精确计价范围");
  }
  return Number(b);
}

/** 一次加满 `count` 条备用地址的总价（= mirrorFee(1) + … + mirrorFee(count)）。 */
export function totalMirrorFee(count: number): number {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError("count 必须是 ≥0 的整数");
  }
  let sum = 0;
  for (let i = 1; i <= count; i += 1) sum += mirrorFee(i);
  return sum;
}
