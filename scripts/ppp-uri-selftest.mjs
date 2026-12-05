// `ppp://i/<host>/<path>` 导入深链自检（保留字是一个字母 `i`，不带 `?url=` 参数）：
//   https://<host>/<path>[?query]  →  ppp://i/<host>/<path>[?query]  →  逐字节还原
// 以及 `ppp://a?src=…[&sha256=…][&label=…]` 形式（1–5 个 src、可带 64 位 hex sha256）：
//   buildBatchUri → parseBatchUri → buildBatchUri 逐字节相等，非法输入一律抛错。
// 直接复用站点实现 site/src/lib/ppp-uri.ts（Node ≥ 22 原生剥离 TS 类型）。
//
//   node --test scripts/ppp-uri-selftest.mjs
//   node scripts/ppp-uri-selftest.mjs      # 也能跑（node:test 自带 runner）
import test from "node:test";
import assert from "node:assert/strict";
import {
  buildImportUri,
  parseImportUri,
  isImportUri,
  toPppUri,
  fromPppUri,
  buildBatchUri,
  parseBatchUri,
} from "../src/lib/ppp-uri.ts";

const REAL = {
  "jsDelivr bilibili": "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json",
  "jsDelivr fanmingming": "https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json",
  "jsDelivr bilibili ?raw=1": "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json?raw=1",
};

test("三条真实地址 round-trip 逐字节相等", () => {
  for (const [name, url] of Object.entries(REAL)) {
    const ppp = buildImportUri(url);
    assert.ok(ppp.startsWith("ppp://i/"), `${name}: 必须是 ppp://i/ 前缀，实际 ${ppp}`);
    assert.equal(parseImportUri(ppp), url, name);
    console.log(`PASS  ${name}\n      ${url}\n   →  ${ppp}`);
  }
});

test("契约形态：ppp://i/ + 去掉 https:// 的原地址（不编码 : / @ ? =）", () => {
  assert.equal(
    buildImportUri("https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json"),
    "ppp://i/cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json"
  );
  assert.equal(
    buildImportUri("https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json?raw=1"),
    "ppp://i/cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json?raw=1"
  );
});

test("生成长度明显短于 ppp://import?url=<百分号编码> 形式", () => {
  for (const [name, url] of Object.entries(REAL)) {
    const imp = buildImportUri(url);
    const urlForm = `ppp://import?url=${encodeURIComponent(url)}`;
    assert.ok(
      imp.length < urlForm.length * 0.8,
      `${name}: ${imp.length} 应明显短于 ${urlForm.length}`
    );
    console.log(`PASS  长度 ${name}: ppp://i/ 形式 ${imp.length} < ?url= 形式 ${urlForm.length}`);
  }
});

test("path 含空格 / 非 ASCII 时做标准百分号编码且仍可还原", () => {
  const url = "https://cdn.example.com/路径 a/x.json";
  const ppp = buildImportUri(url);
  assert.ok(ppp.includes("%20") && !/[一-龥]/.test(ppp), ppp);
  assert.equal(parseImportUri(ppp), url);
});

test("isImportUri：只认 ppp://i/ 前缀", () => {
  assert.equal(isImportUri("ppp://i/cdn.jsdelivr.net/a.json"), true);
  assert.equal(isImportUri("ppp://i/"), false);
  assert.equal(isImportUri("ppp://import?url=https%3A%2F%2Fa"), false);
  assert.equal(isImportUri("https://cdn.example.com/a.json"), false);
});

test("非法输入一律抛错（http / 相对路径 / fragment / 内网主机 / 空 path / 坏编码）", () => {
  const badHttps = [
    "http://cdn.example.com/x.json",
    "ftp://cdn.example.com/x.json",
    "/x.json",
    "cdn.example.com/x.json",
    "https://cdn.example.com/x.json#frag",
    "https://user:pass@cdn.example.com/x.json",
    "https:///x.json",
    "https://cdn.example.com",
    "https://localhost/x.json",
    "https://127.0.0.1/x.json",
    "https://10.0.0.1/x.json",
    "https://192.168.1.1/x.json",
    "https://[::1]/x.json",
    "https://myhost/x.json",
  ];
  for (const url of badHttps) assert.throws(() => buildImportUri(url), /非法/, url);

  const badPpp = [
    "ppp://i/", // path 为空
    "ppp://i/cdn.example.com", // 缺 path
    "ppp://i/cdn.example.com/x.json#frag", // fragment
    "ppp://i/localhost/x.json", // 回环
    "ppp://i/127.0.0.1/x.json", // 回环
    "ppp://i/10.1.2.3/x.json", // 内网
    "ppp://i/192.168.1.1/x.json", // 内网
    "ppp://i/[::1]/x.json", // IPv6 回环
    "ppp://i/singlehost/x.json", // 单标签主机
    "ppp://i/cdn.example.com/a%zz", // 非法百分号编码
    "ppp://import?url=https%3A%2F%2Fa", // 不是 i 保留字
    "https://cdn.example.com/x.json", // 不是深链
  ];
  for (const uri of badPpp) assert.throws(() => parseImportUri(uri), /非法/, uri);
});

test("旧「只换 scheme」形式 toPppUri / fromPppUri 仍可用（页面已不用）", () => {
  const url = "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json";
  const ppp = toPppUri(url);
  assert.equal(ppp, `ppp://${url.slice("https://".length)}`);
  assert.equal(fromPppUri(ppp), url);
  assert.throws(() => toPppUri("https://cdn.example.com/x.json#frag"), /非法/);
});

/* ─────────────── ppp://a?src=…[&sha256=…][&label=…] 形式 ─────────────── */

const SHA = "39b127f2f334a2223afccf9265ff72cb80657e74273b5a953e9e58ef39074e67";
const ONE_SRC = "https://cdn.example.com/a.json";

test("a 形式 build→parse→build 逐字节相等（中文 label / 多 src / 带 sha256）", () => {
  const cases = [
    { srcs: ["https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json"], sha256: SHA },
    {
      srcs: [
        "https://a.example.com/x.json",
        "https://b.example.com/路径 y/tv.json?raw=1",
        "https://c.example.com/m/manifest.json",
      ],
      sha256: SHA,
      label: "中文标签 · 批量源&100%",
    },
    { srcs: [ONE_SRC] },
    { srcs: [ONE_SRC], label: "只有标签、没有哈希" },
  ];
  for (const parts of cases) {
    const uri = buildBatchUri(parts);
    assert.ok(uri.startsWith("ppp://a?src="), `必须是 ppp://a?src= 开头，实际 ${uri}`);
    const back = parseBatchUri(uri);
    assert.deepEqual(back, parts, "parseBatchUri 应还原出同一组参数");
    assert.equal(buildBatchUri(back), uri, "build→parse→build 必须逐字节相等");
    console.log(`PASS  a 往返（${uri.length} 字节）\n      ${uri}`);
  }
  // 参数顺序固定：src…（数组顺序）→ sha256 → label，缺省项整段省略。
  assert.equal(
    buildBatchUri({ srcs: ["https://a.example.com/x.json", "https://b.example.com/y.json"], sha256: SHA, label: "顺序" }),
    `ppp://a?src=${encodeURIComponent("https://a.example.com/x.json")}` +
      `&src=${encodeURIComponent("https://b.example.com/y.json")}` +
      `&sha256=${SHA}&label=${encodeURIComponent("顺序")}`
  );
});

test("a 形式 src 数量 0 条 / 超过 5 条抛错（5 条合法）", () => {
  const six = Array.from({ length: 6 }, (_, i) => `https://cdn.example.com/${i}.json`);
  const five = six.slice(0, 5);
  assert.throws(() => buildBatchUri({ srcs: six }), /非法/, "6 条必须抛错");
  assert.throws(() => buildBatchUri({ srcs: [] }), /非法/, "0 条必须抛错");
  const ok = buildBatchUri({ srcs: five });
  assert.equal((ok.match(/[?&]src=/g) ?? []).length, 5, "5 条应生成 5 个 src 参数");

  const sixUri = "ppp://a?" + six.map((u) => `src=${encodeURIComponent(u)}`).join("&");
  assert.throws(() => parseBatchUri(sixUri), /非法/, "解析 6 条也必须抛错");
  const zeroUri = `ppp://a?sha256=${SHA}`;
  assert.throws(() => parseBatchUri(zeroUri), /非法/, "解析 0 条也必须抛错");
  console.log("PASS  a 形式 src 数量：0/6 抛错、5 条合法");
});

test("a 形式只收 https：http src 一律抛错（build 与 parse）", () => {
  const http = "http://cdn.example.com/x.json";
  assert.throws(() => buildBatchUri({ srcs: [http] }), /非法/, "build http src");
  assert.throws(() => parseBatchUri(`ppp://a?src=${encodeURIComponent(http)}`), /非法/, "parse http src");
  assert.throws(() => parseBatchUri(`ppp://a?src=${encodeURIComponent("cdn.example.com/x.json")}`), /非法/, "相对路径");
  console.log("PASS  a 形式 http / 非绝对地址 src 抛错");
});

test("a 形式 sha256 必须 64 位小写 hex：63 位 / 65 位 / 非 hex 抛错", () => {
  const bad = [SHA.slice(0, 63), SHA + "0", SHA.slice(0, 63) + "g", SHA.toUpperCase()];
  for (const h of bad) {
    assert.throws(() => buildBatchUri({ srcs: [ONE_SRC], sha256: h }), /非法/, `build sha256=${h}`);
    assert.throws(
      () => parseBatchUri(`ppp://a?src=${encodeURIComponent(ONE_SRC)}&sha256=${h}`),
      /非法/,
      `parse sha256=${h}`
    );
  }
  // 合法 64 位 hex 正常通过
  assert.ok(buildBatchUri({ srcs: [ONE_SRC], sha256: SHA }).endsWith(`&sha256=${SHA}`));
  console.log("PASS  a 形式 sha256：63 / 65 位、非 hex、大写一律抛错");
});

test("服务端真实 importUri 可用 parseBatchUri 还原为同一个 https 地址", () => {
  // 取自本机 GET /api/sources 的真实返回（哔哩哔哩源）。
  const real =
    "ppp://a?src=https%3A%2F%2Fcdn.jsdelivr.net%2Fgh%2Fco-drink%2Fppp_bilibili%40main%2Fmanifest.json" +
    `&sha256=${SHA}`;
  const { srcs, sha256 } = parseBatchUri(real);
  assert.equal(srcs.length, 1);
  assert.equal(srcs[0], "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json");
  assert.equal(sha256, SHA);
  console.log(
    `PASS  真实 importUri 解析\n      ${real}\n   →  src=${srcs[0]}\n   →  sha256=${sha256}`
  );
});

/* ─────────── 成人导入（v0.8.1）：ppp://x?src=…；x/a? 与 x/i/ 必须抛错 ─────────── */

test("成人导入单条：buildImportUri(url,true) → ppp://x?src=…（无 path），build→parse→build 逐字节相等", () => {
  for (const [name, url] of Object.entries(REAL)) {
    const uri = buildImportUri(url, true);
    assert.ok(uri.startsWith("ppp://x?src="), `${name}: 必须是 ppp://x?src= 开头，实际 ${uri}`);
    // authority 恰为 x、无 path（`ppp://x?` 之后不能再出现 `/`）
    const afterScheme = uri.slice("ppp://".length);
    assert.equal(afterScheme.split("?")[0], "x", `${name}: authority 必须恰为 x，实际 ${afterScheme}`);
    const back = parseBatchUri(uri);
    assert.deepEqual(back, { srcs: [url], mature: true }, name);
    assert.equal(buildBatchUri(back), uri, `${name}: build→parse→build 必须逐字节相等`);
    assert.ok(!uri.includes("mature="), `${name}: 禁止 mature 查询参数`);
    console.log(`PASS  成人单条（${uri.length} 字节）\n      ${uri}`);
  }
});

test("成人批量：buildBatchUri(mature) → ppp://x?…&sha256=…，round-trip 逐字节相等（含中文 label）", () => {
  const parts = {
    srcs: ["https://a.example.com/x.json", "https://b.example.com/路径 y/tv.json?raw=1"],
    sha256: SHA,
    label: "成人 · 批量&100%",
    mature: true,
  };
  const uri = buildBatchUri(parts);
  assert.ok(uri.startsWith("ppp://x?src="), uri);
  assert.ok(!uri.includes("mature="), "禁止 mature 查询参数");
  const back = parseBatchUri(uri);
  assert.deepEqual(back, parts);
  assert.equal(buildBatchUri(back), uri, "build→parse→build 必须逐字节相等");
  // 与 ppp://a?… 校验完全一致：src 超 5 条 / 非 https / sha256 非法同样抛错
  assert.throws(() => buildBatchUri({ srcs: [ONE_SRC], mature: true, sha256: "abc" }), /非法/);
  console.log(`PASS  成人批量往返（${uri.length} 字节）\n      ${uri}`);
});

test("已废止的 ppp://x/i/… 与 ppp://x/a?… 解析必须抛错（不做兼容）", () => {
  const deprecated = [
    `ppp://x/i/cdn.example.com/a.json`,
    `ppp://x/i/cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json`,
    `ppp://x/a?src=${encodeURIComponent(ONE_SRC)}&sha256=${SHA}`,
    `ppp://x/a?src=${encodeURIComponent(ONE_SRC)}`,
  ];
  for (const uri of deprecated) {
    assert.throws(() => parseBatchUri(uri), /已废止/, uri);
    assert.throws(() => parseImportUri(uri), /已废止/, uri);
    console.log(`PASS  已废止形态抛错  ${uri}`);
  }
});
