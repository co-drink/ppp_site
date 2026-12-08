// FUEL 计价自检（纯函数，不连库、不起服务）。
//
// 断言：
//   ① `mirrorFee(1..8)` = [1, 2, 3, 5, 8, 13, 21, 34]（= fib(n+1)）；
//   ② `totalMirrorFee(3)` = 6（= 1 + 2 + 3）；`totalMirrorFee(0)` = 0；`totalMirrorFee(5)` = 19；
//   ③ 非法入参抛 RangeError（0 / 负数 / 小数）；
//   ④ 第 n 条价格严格等于前两条之和（fib 递推）—— 防止有人「顺手改成等差」。
//
// 用法（需要 Node ≥22：直接 import .ts 靠内置 type stripping；本仓其他 selftest 同此要求）：
//   node --test scripts/fuel-selftest.mjs   # 或 npm run fuel-selftest
import test from "node:test";
import assert from "node:assert/strict";
import { SUBMIT_FEE, mirrorFee, totalMirrorFee } from "../src/lib/fuel.ts";

test("SUBMIT_FEE = 1", () => {
  assert.equal(SUBMIT_FEE, 1);
});

test("mirrorFee 前 8 项 = [1,2,3,5,8,13,21,34]", () => {
  const first8 = Array.from({ length: 8 }, (_, i) => mirrorFee(i + 1));
  assert.deepEqual(first8, [1, 2, 3, 5, 8, 13, 21, 34]);
});

test("totalMirrorFee(3) = 6", () => {
  assert.equal(totalMirrorFee(3), 6);
});

test("totalMirrorFee(0) = 0、totalMirrorFee(5) = 19", () => {
  assert.equal(totalMirrorFee(0), 0);
  assert.equal(totalMirrorFee(5), 1 + 2 + 3 + 5 + 8);
});

test("mirrorFee 是 fib(n+1)：第 n 项 = 前两项之和（n ≥ 3）", () => {
  for (let n = 3; n <= 20; n += 1) {
    assert.equal(mirrorFee(n), mirrorFee(n - 1) + mirrorFee(n - 2), `n=${n}`);
  }
});

test("非法入参抛 RangeError（0 / 负数 / 小数）", () => {
  assert.throws(() => mirrorFee(0), RangeError);
  assert.throws(() => mirrorFee(-1), RangeError);
  assert.throws(() => mirrorFee(1.5), RangeError);
  assert.throws(() => totalMirrorFee(-1), RangeError);
  assert.throws(() => totalMirrorFee(2.5), RangeError);
});
