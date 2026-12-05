// ppp:// v1.0 字母表自检（Kevin 2026-12 定稿）：
//
//   | 评级           | 条目字母 | 导入字母 |
//   | 未分级 (null)  | a → b    | c → d    |
//   | G              | e → f    | g → h    |
//   | PG             | i → j    | k → l    |
//   | PG-13          | m → n    | o → p    |
//   | R              | q → r    | s → t    |
//   | NC-17          | u → v    | w → x    |
//
// 断言四件事：
//  1. 新字母表 round-trip：build → parse → build 逐字节相等（导入 query / path、条目）；
//  2. 子字母确定性：`sha256(identity) % 2`，同输入两次同结果，且 0/1 两档都真实出现；
//  3. 旧形态一律抛错：`ppp://a?src=`（a 现在是条目字母）、`ppp://i/…`、裸 `ppp://<peer>/<item>`、
//     `ppp://add?…`、`y` / `z` 未分配字母；
//  4. 两处实现一致：`src/lib/ppp-uri.ts#buildImportUri` ≡ `src/lib/source-hash.ts#buildSourceImportUri`。
//
// 直接复用站点实现（Node ≥ 22 原生剥离 TS 类型）。
//
//   node scripts/ppp-uri-selftest.mjs        # node:test 自带 runner
//   node --test scripts/ppp-uri-selftest.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  ALL_LETTERS,
  RATING_LABELS,
  asRatingClass,
  buildEntryUri,
  buildImportUri,
  importLetterFor,
  isImportUri,
  letterInfo,
  parseEntryUri,
  parseImportUri,
  ratingBadge,
  sha256Hex,
} from "../src/lib/ppp-uri.ts";
import { buildSourceImportUri } from "../src/lib/source-hash.ts";

/* ───────────────────────── 计数（最终贴总断言数） ───────────────────────── */

let checks = 0;
function ok(cond, msg) {
  checks += 1;
  assert.ok(cond, msg);
}
function eq(actual, expected, msg) {
  checks += 1;
  assert.equal(actual, expected, msg);
}
function throws(fn, pattern, msg) {
  checks += 1;
  assert.throws(fn, pattern, msg);
}

/* ───────────────────────── 字母表基准 ───────────────────────── */

const TABLE = {
  unrated: { entry: ["a", "b"], import: ["c", "d"] },
  g: { entry: ["e", "f"], import: ["g", "h"] },
  pg: { entry: ["i", "j"], import: ["k", "l"] },
  pg13: { entry: ["m", "n"], import: ["o", "p"] },
  r: { entry: ["q", "r"], import: ["s", "t"] },
  nc17: { entry: ["u", "v"], import: ["w", "x"] },
};

const TIERS = Object.keys(TABLE);
const ratingArg = (tier) => (tier === "unrated" ? null : tier);

const REAL = {
  "哔哩哔哩（未分级）": "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json",
  "fanmingming 直播源": "https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json",
  "黄果短剧（NC-17）": "https://cdn.jsdelivr.net/gh/brady2037/hghub-plugin@main/manifest.json",
};

const SHA = "39b127f2f334a2223afccf9265ff72cb80657e74273b5a953e9e58ef39074e67";

/* ───────────────────────── 1. 纯 JS sha256 与 node:crypto 一致 ───────────────────────── */

test("sha256 纯 JS 实现与 node:crypto 逐字节一致（含分块边界）", () => {
  const cases = ["", "abc", "中文·源", "a".repeat(55), "a".repeat(56), "b".repeat(64), "c".repeat(119), "d".repeat(120), "e".repeat(1000)];
  for (const s of cases) {
    const expected = createHash("sha256").update(s, "utf8").digest("hex");
    eq(sha256Hex(s), expected, `sha256(${JSON.stringify(s.slice(0, 12))}…)`);
  }
});

/* ───────────────────────── 2. 字母表完整性 ───────────────────────── */

test("字母表：a–x 共 24 个全部有归属，条目 / 导入互不重叠，y / z 未分配", () => {
  const seen = new Map();
  for (const tier of TIERS) {
    for (const letter of TABLE[tier].entry) {
      ok(!seen.has(letter), `字母 ${letter} 重复分配`);
      seen.set(letter, { kind: "entry", tier });
    }
    for (const letter of TABLE[tier].import) {
      ok(!seen.has(letter), `字母 ${letter} 重复分配`);
      seen.set(letter, { kind: "import", tier });
    }
  }
  eq(seen.size, 24, "必须恰好 24 个已分配字母");
  eq(ALL_LETTERS.join(""), "abcdefghijklmnopqrstuvwx", "已分配字母必须恰为 a–x");
  for (const tier of TIERS) {
    const pair = TABLE[tier].import;
    for (const letter of pair) {
      const info = letterInfo(letter);
      eq(info?.kind, "import", `${letter} 必须是导入字母`);
      eq(info?.tier, tier, `${letter} 必须属于 ${tier}`);
    }
  }
  eq(letterInfo("y"), null, "y 未分配");
  eq(letterInfo("z"), null, "z 未分配");
  eq(letterInfo("yy"), null, "多字母不是字母");
});

/* ───────────────────────── 3. 导入 round-trip ───────────────────────── */

test("导入 round-trip：6 评级 × 3 真实源，字母落表、parse 还原 URL、重建逐字节相等", () => {
  for (const [name, url] of Object.entries(REAL)) {
    for (const tier of TIERS) {
      const rating = ratingArg(tier);
      const uri = buildImportUri(url, { ratingClass: rating, sha256: SHA });
      const m = /^ppp:\/\/([a-z])\?src=(.*)&sha256=([0-9a-f]{64})$/.exec(uri);
      ok(m !== null, `${name}/${tier}: 形态必须是 ppp://<letter>?src=…&sha256=…，实际 ${uri}`);
      const [, letter, encoded, hash] = m;
      ok(TABLE[tier].import.includes(letter), `${name}/${tier}: ${letter} 必须属于 ${TABLE[tier].import}`);
      eq(decodeURIComponent(encoded), url, `${name}/${tier}: src 必须还原成原 URL`);
      eq(hash, SHA, `${name}/${tier}: sha256 必须原样保留`);

      const back = parseImportUri(uri);
      eq(back.url, url, `${name}/${tier}: parseImportUri 还原 URL`);
      eq(back.letter, letter, `${name}/${tier}: parseImportUri 字母`);
      eq(back.ratingClass, rating, `${name}/${tier}: parseImportUri 评级`);
      eq(back.ratingLabel, RATING_LABELS[tier], `${name}/${tier}: 中文类名`);
      eq(back.form, "query", `${name}/${tier}: 形态`);
      eq(back.sha256, SHA, `${name}/${tier}: parse sha256`);
      eq(buildImportUri(back.url, { ratingClass: back.ratingClass, sha256: back.sha256 }), uri, `${name}/${tier}: build→parse→build`);
    }
  }
});

test("导入无 sha256 时省略 &sha256，仍可往返；中文 / 空格走百分号编码", () => {
  const url = "https://cdn.example.com/路径 a/x.json?raw=1";
  const uri = buildImportUri(url, { ratingClass: "pg13" });
  ok(!uri.includes("sha256"), uri);
  ok(!/[\u4e00-\u9fa5 ]/.test(uri), `不能出现原始中文 / 空格：${uri}`);
  eq(parseImportUri(uri).url, url);
  eq(buildImportUri(parseImportUri(uri).url, { ratingClass: "pg13" }), uri);
});

test("path 形态：ppp://<导入字母>/<host>/<path> 可解析（含 NC-17 的 x / R 的 s）", () => {
  const c = parseImportUri("ppp://c/cdn.example.com/gh/user/repo@main/manifest.json?raw=1");
  eq(c.url, "https://cdn.example.com/gh/user/repo@main/manifest.json?raw=1");
  eq(c.letter, "c");
  eq(c.ratingClass, null);
  eq(c.form, "path");

  const w = parseImportUri("ppp://w/cdn.example.com/a.json");
  eq(w.ratingClass, "nc17", "w 属于 NC-17");
  eq(w.letter, "w");
  ok(isImportUri("ppp://x/cdn.example.com/a.json"), "x 是合法导入字母（NC-17 严）");
});

/* ───────────────────────── 4. 子字母确定性 ───────────────────────── */

test("子字母确定性：同 identity 两次同字母，且宽 / 严两档都真实出现（不是常数）", () => {
  const urls = Array.from({ length: 64 }, (_, i) => `https://cdn.example.com/src-${i}.json`);
  const seen = new Set();
  for (const url of urls) {
    const a = importLetterFor(url, "r");
    const b = importLetterFor(url, "r");
    eq(a, b, `同 URL 两次必须同字母：${url}`);
    eq(a, (parseInt(sha256Hex(url).slice(-1), 16) % 2 === 0 ? "s" : "t"), `% 2 取模必须与实现一致：${url}`);
    seen.add(a);
    eq(parseImportUri(buildImportUri(url, { ratingClass: "r" })).letter, a, "链接里的字母必须与 importLetterFor 一致");
  }
  eq([...seen].sort().join(""), "st", "64 个不同 URL 必须同时出现宽 s 与严 t");
});

test("条目子字母确定性：sha256(peerId/itemId) % 2，同条目两次同字母", () => {
  const entries = Array.from({ length: 40 }, (_, i) => [`peer${i % 5}`, `item/${i}`]);
  const seen = new Set();
  for (const [peer, item] of entries) {
    const a = buildEntryUri(peer, item, { ratingClass: "pg" });
    const b = buildEntryUri(peer, item, { ratingClass: "pg" });
    eq(a, b, `同条目两次必须同字母：${peer}/${item}`);
    const letter = parseEntryUri(a).letter;
    const expected = parseInt(sha256Hex(`${peer}/${item}`).slice(-1), 16) % 2 === 0 ? "i" : "j";
    eq(letter, expected, `PG 条目字母必须由 sha256(peer/item) % 2 决定`);
    seen.add(letter);
  }
  eq([...seen].sort().join(""), "ij", "40 个条目必须同时出现宽 i 与严 j");
});

/* ───────────────────────── 5. 条目 round-trip ───────────────────────── */

test("条目 round-trip：ppp://<条目字母>/<peer>/<item>，6 评级逐项还原", () => {
  for (const tier of TIERS) {
    const rating = ratingArg(tier);
    const uri = buildEntryUri("peer-alice", "item/42", { ratingClass: rating });
    const m = /^ppp:\/\/([a-z])\/peer-alice\/item\/42$/.exec(uri);
    ok(m !== null, `${tier}: 条目形态，实际 ${uri}`);
    ok(TABLE[tier].entry.includes(m[1]), `${tier}: ${m[1]} 必须属于条目字母 ${TABLE[tier].entry}`);
    const back = parseEntryUri(uri);
    eq(back.letter, m[1]);
    eq(back.peerId, "peer-alice");
    eq(back.itemId, "item/42");
    eq(back.ratingClass, rating, `${tier}: 条目评级`);
    eq(back.ratingLabel, RATING_LABELS[tier], `${tier}: 中文类名`);
  }
});

/* ───────────────────────── 6. 旧形态 / 未分配字母一律抛错 ───────────────────────── */

test("旧形态全部抛错：ppp://a?src= / ppp://i/ / 裸条目 / ppp://add?", () => {
  const encoded = encodeURIComponent("https://cdn.example.com/a.json");
  const deprecated = [
    `ppp://a?src=${encoded}`, // a 现在是条目字母（未分级宽）
    `ppp://a?src=${encoded}&sha256=${SHA}`,
    `ppp://i/cdn.example.com/a.json`, // i 现在是条目字母（PG 宽）
    `ppp://i/cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json`,
    "ppp://cdn.example.com/a.json", // 裸条目
    "ppp://peer123/item7",
    "ppp://peer123/item7?x=1",
    `ppp://add?src=${encoded}`,
    "ppp://x/peer123/item7", // x 是导入字母，不能当条目 —— parseEntryUri 必须拒绝
  ];
  for (const uri of deprecated) {
    const isEntry = uri === "ppp://x/peer123/item7";
    throws(() => (isEntry ? parseEntryUri(uri) : parseImportUri(uri)), /非法/, uri);
    if (!isEntry) throws(() => (isEntry ? parseEntryUri(uri) : parseImportUri(uri)), /已废止|裸条目|导入字母/, uri);
  }
  eq(isImportUri("ppp://a?src=x"), false, "isImportUri 必须拒绝 a 形态");
  eq(isImportUri("ppp://i/cdn.example.com/a.json"), false, "isImportUri 必须拒绝 i 形态");
  eq(isImportUri("ppp://cdn.example.com/a.json"), false, "isImportUri 必须拒绝裸地址");
});

test("未分配字母 y / z 与大写字母一律抛错（导入与条目两个入口）", () => {
  const encoded = encodeURIComponent("https://cdn.example.com/a.json");
  for (const uri of [
    `ppp://y?src=${encoded}`,
    `ppp://z?src=${encoded}`,
    "ppp://y/cdn.example.com/a.json",
    "ppp://z/cdn.example.com/a.json",
  ]) {
    throws(() => parseImportUri(uri), /未分配/, uri);
  }
  for (const uri of ["ppp://y/peer1/item1", "ppp://z/peer1/item1"]) {
    throws(() => parseEntryUri(uri), /未分配/, uri);
  }
  throws(() => parseImportUri(`ppp://C?src=${encoded}`), /小写/, "大写字母");
  throws(() => parseEntryUri("ppp://A/peer1/item1"), /小写/, "大写字母（条目）");
});

/* ───────────────────────── 7. 输入校验 ───────────────────────── */

test("导入输入校验：非 https / fragment / 内网主机 / 未知参数 / 坏 sha256", () => {
  for (const url of [
    "http://cdn.example.com/a.json",
    "/a.json",
    "cdn.example.com/a.json",
    "https://cdn.example.com/a.json#frag",
    "https://user:pass@cdn.example.com/a.json",
    "https://localhost/a.json",
    "https://127.0.0.1/a.json",
    "https://10.0.0.8/a.json",
    "https://[::1]/a.json",
    "https://myhost/a.json",
  ]) {
    throws(() => buildImportUri(url, { ratingClass: "g" }), /非法/, url);
  }

  const good = encodeURIComponent("https://cdn.example.com/a.json");
  for (const uri of [
    `ppp://c?src=${encodeURIComponent("http://cdn.example.com/a.json")}`,
    `ppp://c?src=${encodeURIComponent("https://localhost/a.json")}`,
    `ppp://c?src=${good}&mature=1`,
    `ppp://c?src=${good}&sha256=${SHA.toUpperCase()}`,
    `ppp://c?src=${good}&sha256=${SHA.slice(0, 63)}`,
    `ppp://c?src=${good}#frag`,
    "ppp://c",
    "ppp://c/",
    "ppp://c/cdn.example.com",
  ]) {
    throws(() => parseImportUri(uri), /非法/, uri);
  }

  throws(() => buildImportUri("https://cdn.example.com/a.json", { ratingClass: "xxx" }), /非法/, "未知评级");
  eq(parseImportUri(buildImportUri("https://cdn.example.com/a.json", { ratingClass: "PG-13" })).ratingClass, "pg13", "PG-13 归一为 pg13");
  eq(asRatingClass("NC-17"), null, "asRatingClass 只认规范值");
});

/* ───────────────────────── 8. 展示文案 ───────────────────────── */

test("评级徽标文案：字母 · 类名；未分级只写「未分级」", () => {
  eq(ratingBadge("r", "r"), "r · R 限制级");
  eq(ratingBadge("x", "nc17"), "x · NC-17 仅限成人");
  eq(ratingBadge("c", null), "未分级");
  eq(ratingBadge("e", "g"), "e · G 大众级");
  eq(ratingBadge("o", "pg13"), "o · PG-13 家长指导");
});

/* ───────────────────────── 9. 两处实现一致 ───────────────────────── */

test("buildImportUri ≡ buildSourceImportUri（6 评级 × 3 源 × 有/无 sha256）", () => {
  for (const [name, url] of Object.entries(REAL)) {
    for (const tier of TIERS) {
      const rating = ratingArg(tier);
      eq(buildImportUri(url, { ratingClass: rating }), buildSourceImportUri(url, null, rating), `${name}/${tier}/无哈希`);
      eq(buildImportUri(url, { ratingClass: rating, sha256: SHA }), buildSourceImportUri(url, SHA, rating), `${name}/${tier}/带哈希`);
      // importUri 与 ratingLetter 必须同源同位
      eq(buildImportUri(url, { ratingClass: rating }).slice(6, 7), importLetterFor(url, rating), `${name}/${tier}/ratingLetter`);
    }
  }
  // 非法评级两处都抛
  throws(() => buildImportUri("https://cdn.example.com/a.json", { ratingClass: "x-rated" }), /非法/);
  throws(() => buildSourceImportUri("https://cdn.example.com/a.json", null, "x-rated"), /非法/);
});

/* ───────────────────────── 10. 真实源落字母 ───────────────────────── */

test("三条真实源：未分级 → c/d，黄果短剧（nc17）→ w/x，且不含 ppp://a?", () => {
  const unrated = [REAL["哔哩哔哩（未分级）"], REAL["fanmingming 直播源"]];
  for (const url of unrated) {
    const uri = buildSourceImportUri(url, SHA, null);
    ok(uri.startsWith("ppp://c?") || uri.startsWith("ppp://d?"), `未分级源必须是 c/d：${uri}`);
    ok(!uri.includes("ppp://a?"), `不得再生成 ppp://a?：${uri}`);
  }
  const adult = buildSourceImportUri(REAL["黄果短剧（NC-17）"], SHA, "nc17");
  ok(adult.startsWith("ppp://w?") || adult.startsWith("ppp://x?"), `NC-17 源必须是 w/x：${adult}`);
  eq(parseImportUri(adult).ratingClass, "nc17");
  console.log(`PASS  真实源：${unrated[0]}\n   →  ${buildSourceImportUri(unrated[0], SHA, null)}`);
  console.log(`PASS  真实源：${REAL["黄果短剧（NC-17）"]}\n   →  ${adult}`);
});

/* ───────────────────────── 汇总 ───────────────────────── */

test("汇总：断言总数", () => {
  console.log(`TOTAL  ${checks} 条断言全部通过`);
  ok(checks > 100, `断言数量应足够覆盖（实际 ${checks}）`);
});
