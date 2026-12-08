// ppp:// v1.0.4 自检：评级字段合并为 `rate`（值 = 字母 a–x）+ 同 URL 查重 409。
//
//   | 评级 (类)      | 条目字母 | 导入字母 |
//   | 未分级 (null)  | a → b    | c → d    |
//   | G              | e → f    | g → h    |
//   | PG             | i → j    | k → l    |
//   | PG-13          | m → n    | o → p    |
//   | R              | q → r    | s → t    |
//   | NC-17          | u → v    | w → x    |
//
// 断言五件事：
//  1. 新字母表 round-trip：build → parse → build 逐字节相等（导入 query / path、条目）；
//     parse 出来的评级字段**只有 `rate`**（值就是字母），类名由它推导；
//  2. 子字母确定性：`sha256(identity) % 2`，同输入两次同结果，且 0/1 两档都真实出现；
//  3. 旧形态一律抛错：`ppp://a?src=`（a 现在是条目字母）、`ppp://i/…`、裸 `ppp://<peer>/<item>`、
//     `ppp://add?…`、`y` / `z` 未分配字母；
//  4. 两处实现一致：`src/lib/ppp-uri.ts#rateFor` ≡ `src/lib/source-hash.ts#rateForSource`
//     （之前只改一处导致线上仍发旧形态）；
//  5. 同 URL 不同分级提交**一律 409**（文案带出库内既有分级），且不产生第二条源记录。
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
  buildEntryUri,
  buildImportUri,
  duplicateSourceResponse,
  isImportUri,
  isRateLetter,
  letterInfo,
  matureFromRate,
  parseEntryUri,
  parseImportUri,
  parseRatingInput,
  rateClass,
  rateFor,
  rateLabel,
  ratingBadge,
  sha256Hex,
} from "../src/lib/ppp-uri.ts";
import { buildSourceImportUri, rateForSource } from "../src/lib/source-hash.ts";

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
/** 提交侧五选一的类；未分级用 null。 */
const ratingArg = (tier) => (tier === "unrated" ? null : tier);

const REAL = {
  "哔哩哔哩（未分级）": "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json",
  "fanmingming 直播源": "https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json",
  "黄果短剧（NC-17）": "https://cdn.jsdelivr.net/gh/brady2037/hghub-plugin@main/manifest.json",
};

const SHA = "39b127f2f334a2223afccf9265ff72cb80657e74273b5a953e9e58ef39074e67";
/** v1.1 稳定源标识（站点侧来自 `sources.source_id`，这里用固定值做逐字节断言）。 */
const SRC_ID = "ppp_0a1b2c3d4e";

/** `sha256(identity) % 2` → 宽 / 严（与实现同口径：摘要末位十六进制奇偶）。 */
const strictOf = (identity) => parseInt(createHash("sha256").update(identity, "utf8").digest("hex").slice(-1), 16) % 2;
const pickOf = (pair, identity) => pair[strictOf(identity)];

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
      eq(rateClass(letter), tier, `${letter} 的 rate 类必须是 ${tier}`);
      ok(isRateLetter(letter), `${letter} 必须是合法 rate 字母`);
    }
  }
  eq(letterInfo("y"), null, "y 未分配");
  eq(letterInfo("z"), null, "z 未分配");
  eq(letterInfo("yy"), null, "多字母不是字母");
  eq(rateClass("y"), null, "y 不是 rate");
  eq(rateClass("A"), null, "大写不是 rate");
});

/* ───────────────────────── 3. 导入 round-trip ───────────────────────── */

test("导入 round-trip：6 评级 × 3 真实源，rate 落表、parse 还原 URL、重建逐字节相等", () => {
  for (const [name, url] of Object.entries(REAL)) {
    for (const tier of TIERS) {
      const rating = ratingArg(tier);
      const uri = buildImportUri(url, { rate: rating, sha256: SHA });
      const m = /^ppp:\/\/([a-z])\?src=(.*)&sha256=([0-9a-f]{64})$/.exec(uri);
      ok(m !== null, `${name}/${tier}: 形态必须是 ppp://<letter>?src=…&sha256=…，实际 ${uri}`);
      const [, letter, encoded, hash] = m;
      eq(letter, pickOf(TABLE[tier].import, url), `${name}/${tier}: 字母必须由 sha256(url) % 2 定`);
      eq(decodeURIComponent(encoded), url, `${name}/${tier}: src 必须还原成原 URL`);
      eq(hash, SHA, `${name}/${tier}: sha256 必须原样保留`);

      const back = parseImportUri(uri);
      eq(back.url, url, `${name}/${tier}: parseImportUri 还原 URL`);
      eq(back.rate, letter, `${name}/${tier}: parse 的 rate 就是链接字母`);
      eq(rateClass(back.rate), tier, `${name}/${tier}: rate 推导出正确评级类`);
      eq(back.ratingLabel, RATING_LABELS[tier], `${name}/${tier}: 中文类名由 rate 推导`);
      eq(back.form, "query", `${name}/${tier}: 形态`);
      eq(back.sha256, SHA, `${name}/${tier}: parse sha256`);
      eq(buildImportUri(back.url, { rate: back.rate, sha256: back.sha256 }), uri, `${name}/${tier}: build→parse→build`);
      ok(!("ratingClass" in back) && !("ratingLetter" in back) && !("letter" in back), `${name}/${tier}: 解析结果只能有 rate，不得并列旧字段`);
    }
  }
});

test("导入无 sha256 时省略 &sha256，仍可往返；中文 / 空格走百分号编码", () => {
  const url = "https://cdn.example.com/路径 a/x.json?raw=1";
  const uri = buildImportUri(url, { rate: "pg13" });
  ok(!uri.includes("sha256"), uri);
  ok(!/[\u4e00-\u9fa5 ]/.test(uri), `不能出现原始中文 / 空格：${uri}`);
  eq(parseImportUri(uri).url, url);
  eq(buildImportUri(parseImportUri(uri).url, { rate: "pg13" }), uri);
});

test("v1.1 `id`：build 放在最后（src → sha256 → id）、parse 还原、非法 / 矛盾重复值抛错", () => {
  const url = "https://cdn.example.com/路径 a/x.json?raw=1";
  const uri = buildImportUri(url, { rate: "pg13", sha256: SHA, id: SRC_ID });
  ok(/^ppp:\/\/[a-z]\?src=[^&]+&sha256=[0-9a-f]{64}&id=ppp_[a-z0-9]{10}$/.test(uri), `参数顺序/形态：${uri}`);
  const back = parseImportUri(uri);
  eq(back.id, SRC_ID, "parse 必须还原 id");
  eq(back.url, url, "挂 id 不影响 src 还原");
  eq(buildImportUri(back.url, { rate: back.rate, sha256: back.sha256, id: back.id }), uri, "带 id 的 round-trip 逐字节相等");
  eq(parseImportUri(buildImportUri(url, { rate: "pg13" })).id, null, "不带 id → null");

  throws(() => buildImportUri(url, { rate: "pg13", id: "ppp_xyz" }), /非法/, "build 时 id 形态非法");
  const base = buildImportUri(url, { rate: "pg13" });
  throws(() => parseImportUri(`${base}&id=`), /非法/, "空 id");
  throws(() => parseImportUri(`${base}&id=ppp_ABCDEFGHIJ`), /非法/, "大写 id");
  throws(() => parseImportUri(`${base}&id=ppp_0123456789ab`), /非法/, "id 过长");
  throws(() => parseImportUri(`${base}&id=${SRC_ID}&id=ppp_ffffffffff`), /矛盾/, "矛盾重复值");
  eq(parseImportUri(`${base}&id=${SRC_ID}&id=${SRC_ID}`).id, SRC_ID, "同值重复不矛盾");
});

test("path 形态：ppp://<导入字母>/<host>/<path> 可解析（含 NC-17 的 x / R 的 s）", () => {
  const c = parseImportUri("ppp://c/cdn.example.com/gh/user/repo@main/manifest.json?raw=1");
  eq(c.url, "https://cdn.example.com/gh/user/repo@main/manifest.json?raw=1");
  eq(c.rate, "c");
  eq(rateClass(c.rate), "unrated");
  eq(c.form, "path");

  const w = parseImportUri("ppp://w/cdn.example.com/a.json");
  eq(w.rate, "w", "w 属于 NC-17");
  eq(rateClass(w.rate), "nc17");
  ok(isImportUri("ppp://x/cdn.example.com/a.json"), "x 是合法导入字母（NC-17 严）");
});

/* ───────────────────────── 4. 子字母确定性 ───────────────────────── */

test("子字母确定性：同 identity 两次同字母，且宽 / 严两档都真实出现（不是常数）", () => {
  const urls = Array.from({ length: 64 }, (_, i) => `https://cdn.example.com/src-${i}.json`);
  const seen = new Set();
  for (const url of urls) {
    const a = rateFor(url, "r");
    const b = rateFor(url, "r");
    eq(a, b, `同 URL 两次必须同字母：${url}`);
    eq(a, pickOf(TABLE.r.import, url), `% 2 取模必须与实现一致：${url}`);
    seen.add(a);
    eq(parseImportUri(buildImportUri(url, { rate: "r" })).rate, a, "链接里的字母必须与 rateFor 一致");
  }
  eq([...seen].sort().join(""), "st", "64 个不同 URL 必须同时出现宽 s 与严 t");
});

test("条目子字母确定性：sha256(peerId/itemId) % 2，同条目两次同字母", () => {
  const entries = Array.from({ length: 40 }, (_, i) => [`peer${i % 5}`, `item/${i}`]);
  const seen = new Set();
  for (const [peer, item] of entries) {
    const a = buildEntryUri(peer, item, { rate: "pg" });
    const b = buildEntryUri(peer, item, { rate: "pg" });
    eq(a, b, `同条目两次必须同字母：${peer}/${item}`);
    const rate = parseEntryUri(a).rate;
    const expected = pickOf(TABLE.pg.entry, `${peer}/${item}`);
    eq(rate, expected, `PG 条目字母必须由 sha256(peer/item) % 2 决定`);
    seen.add(rate);
  }
  eq([...seen].sort().join(""), "ij", "40 个条目必须同时出现宽 i 与严 j");
});

/* ───────────────────────── 5. 条目 round-trip ───────────────────────── */

test("条目 round-trip：ppp://<条目字母>/<peer>/<item>，6 评级逐项还原", () => {
  for (const tier of TIERS) {
    const rating = ratingArg(tier);
    const uri = buildEntryUri("peer-alice", "item/42", { rate: rating });
    const m = /^ppp:\/\/([a-z])\/peer-alice\/item\/42$/.exec(uri);
    ok(m !== null, `${tier}: 条目形态，实际 ${uri}`);
    ok(TABLE[tier].entry.includes(m[1]), `${tier}: ${m[1]} 必须属于条目字母 ${TABLE[tier].entry}`);
    const back = parseEntryUri(uri);
    eq(back.rate, m[1]);
    eq(back.peerId, "peer-alice");
    eq(back.itemId, "item/42");
    eq(rateClass(back.rate), tier, `${tier}: 条目 rate 推导评级类`);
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

test("导入输入校验：非 https / fragment / 内网主机 / 未知参数 / 坏 sha256 / 未知 rate", () => {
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
    throws(() => buildImportUri(url, { rate: "g" }), /非法/, url);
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

  throws(() => buildImportUri("https://cdn.example.com/a.json", { rate: "xxx" }), /非法/, "未知评级");
  throws(() => buildImportUri("https://cdn.example.com/a.json", { rate: "y" }), /非法/, "y 不是合法 rate");
  ok(rateFor("https://cdn.example.com/a.json", "PG-13") === "o" || rateFor("https://cdn.example.com/a.json", "PG-13") === "p", "PG-13 归一为 pg13 的字母");
  eq(parseRatingInput("PG-13"), "pg13", "PG-13 归一为 pg13");
  eq(parseRatingInput("nc17"), "nc17");
  eq(parseRatingInput("x"), "nc17", "rate 字母 x 属于 NC-17");
  eq(parseRatingInput(null), "unrated");
  eq(parseRatingInput("xxx"), null, "非法评级返回 null");
  eq(parseRatingInput("y"), null, "未分配字母返回 null");
});

/* ───────────────────────── 8. 展示 / 派生口径 ───────────────────────── */

test("评级徽标与派生：rate 查表出文案，mature 由 rate 派生", () => {
  eq(ratingBadge("r"), "r · R 限制级");
  eq(ratingBadge("x"), "x · NC-17 仅限成人");
  eq(ratingBadge("w"), "w · NC-17 仅限成人");
  eq(ratingBadge("c"), "c · 未分级");
  eq(ratingBadge("e"), "e · G 大众级");
  eq(ratingBadge("o"), "o · PG-13 家长指导");
  eq(rateLabel("k"), "PG 辅导级");
  eq(rateLabel(null), "未分级");
  for (const letter of ["u", "v", "w", "x"]) eq(matureFromRate(letter), true, `${letter} 必须派生 mature=true`);
  for (const letter of ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n", "o", "p", "q", "r", "s", "t"]) {
    eq(matureFromRate(letter), false, `${letter} 必须派生 mature=false`);
  }
  eq(matureFromRate(null), false);
});

test("全部 24 个 rate 字母：类名 / mature / 子字母自洽（无第二个真相源）", () => {
  for (const [tier, pair] of Object.entries(TABLE)) {
    for (const letter of [...pair.entry, ...pair.import]) {
      eq(rateClass(letter), tier, `${letter} 的类必须是 ${tier}`);
      eq(rateLabel(letter), RATING_LABELS[tier], `${letter} 的类名必须由 rate 推导`);
      eq(ratingBadge(letter), `${letter} · ${RATING_LABELS[tier]}`, `${letter} 徽标文案`);
      eq(matureFromRate(letter), tier === "nc17", `${letter} 的 mature 必须只由 rate 派生`);
    }
  }
});

/* ───────────────────────── 9. 两处实现一致 ───────────────────────── */

test("rateFor ≡ rateForSource（6 评级 × 3 源），buildImportUri ≡ buildSourceImportUri", () => {
  for (const [name, url] of Object.entries(REAL)) {
    for (const tier of TIERS) {
      const rating = ratingArg(tier);
      eq(rateFor(url, rating), rateForSource(url, rating), `${name}/${tier}/rate 口径`);
      eq(buildImportUri(url, { rate: rating }), buildSourceImportUri(url, null, rating, SRC_ID).replace(`&id=${SRC_ID}`, ""), `${name}/${tier}/无哈希`);
      eq(
        buildImportUri(url, { rate: rating, sha256: SHA, id: SRC_ID }),
        buildSourceImportUri(url, SHA, rating, SRC_ID),
        `${name}/${tier}/带哈希 + id`
      );
      // importUri 首段字母必须就是 rate 本身
      eq(buildImportUri(url, { rate: rating }).slice(6, 7), rateFor(url, rating), `${name}/${tier}/rate 与链接同位`);
      // 用库里存的 rate 字母反推：类不变、字母不变（回填幂等的前提）
      eq(rateForSource(url, rateForSource(url, rating)), rateForSource(url, rating), `${name}/${tier}/rate 回填幂等`);
    }
  }
  // 非法评级两处都抛
  throws(() => buildImportUri("https://cdn.example.com/a.json", { rate: "x-rated" }), /非法/);
  throws(() => buildSourceImportUri("https://cdn.example.com/a.json", null, "x-rated", SRC_ID), /非法/);
  // v1.1：id 必须是 sourceId 形态，乱给一律抛（绝不生成占位值）
  for (const bad of ["", "ppp_", "ppp_ABCDEFGHIJ", "ppp_012345678", "ppp_0123456789a", "abc0123456"]) {
    throws(() => buildSourceImportUri("https://cdn.example.com/a.json", SHA, null, bad), /非法/, `id=${bad}`);
  }
  throws(() => rateForSource("https://cdn.example.com/a.json", "y"), /非法/);
});

/* ───────────────────────── 10. 真实源落字母 ───────────────────────── */

test("三条真实源：未分级 → c/d，黄果短剧（nc17）→ w/x，且不含 ppp://a?", () => {
  const unrated = [REAL["哔哩哔哩（未分级）"], REAL["fanmingming 直播源"]];
  for (const url of unrated) {
    const uri = buildSourceImportUri(url, SHA, null, SRC_ID);
    ok(uri.endsWith(`&id=${SRC_ID}`), `id 必须是最后一个参数：${uri}`);
    ok(new RegExp("&id=ppp_[a-z0-9]{10}$").test(uri), `id 形态必须是 ppp_+10：${uri}`);
    ok(uri.startsWith("ppp://c?") || uri.startsWith("ppp://d?"), `未分级源必须是 c/d：${uri}`);
    ok(!uri.includes("ppp://a?"), `不得再生成 ppp://a?：${uri}`);
    ok(parseImportUri(uri).rate === uri.slice(6, 7), `rate 必须等于 importUri 首段字母：${uri}`);
  }
  const adult = buildSourceImportUri(REAL["黄果短剧（NC-17）"], SHA, "nc17", SRC_ID);
  ok(adult.startsWith("ppp://w?") || adult.startsWith("ppp://x?"), `NC-17 源必须是 w/x：${adult}`);
  eq(rateClass(parseImportUri(adult).rate), "nc17");
  eq(matureFromRate(parseImportUri(adult).rate), true);
  console.log(`PASS  真实源：${unrated[0]}\n   →  ${buildSourceImportUri(unrated[0], SHA, null, SRC_ID)}`);
  console.log(`PASS  真实源：${REAL["黄果短剧（NC-17）"]}\n   →  ${adult}`);
});

/* ───────────────────────── 11. 同 URL 不同分级 → 409 ───────────────────────── */

test("同 URL 不同分级提交返回 409（文案带出库内既有分级，且不产生第二条）", async () => {
  // 模拟 POST /api/sources 的查重步骤：按 URL 归一查重（url_norm 唯一），已存在即 409。
  const store = new Map(); // url_norm → { id, name, rate }
  const submit = (urlNorm, name, rating) => {
    const existing = store.get(urlNorm);
    if (existing) return duplicateSourceResponse(existing); // 与路由同一实现
    const id = store.size + 1;
    const rate = rateForSource(urlNorm, rating);
    store.set(urlNorm, { id, name, rate });
    return new Response(JSON.stringify({ ok: true, id, rate }), { status: 201 });
  };

  const url = REAL["黄果短剧（NC-17）"];
  const first = submit(url, "黄果短剧", "r"); // 首次：R
  eq(first.status, 201, "首次提交必须 201");
  eq(store.size, 1, "首次提交落一条");

  // 第二次：**同一个 URL，换一个分级**（G）——必须 409，且不得新增第二条。
  const second = submit(url, "黄果短剧", "g");
  eq(second.status, 409, "同 URL 换分级提交必须 409");
  eq(store.size, 1, "同 URL 不同分级 MUST NOT 产生第二条源记录");
  const body = await second.json();
  eq(body.code, "DUPLICATE_SOURCE");
  ok(typeof body.error === "string" && body.error.includes("已存在，当前分级为"), `文案必须带出既有分级：${body.error}`);
  ok(body.error.includes(`（字母 ${store.get(url).rate}）`), `文案必须带出既有字母：${body.error}`);
  eq(body.existing.rate, store.get(url).rate, "响应里的既有 rate 必须与库内一致");
  eq(body.existing.id, 1, "响应必须指向既有那条（不新建）");
  ok(!body.error.includes("（字母 g）"), "不得把本次提交的分级当成既有分级");
});

/* ───────────────────────── 汇总 ───────────────────────── */

test("汇总：断言总数", () => {
  console.log(`TOTAL  ${checks} 条断言全部通过`);
  ok(checks > 100, `断言数量应足够覆盖（实际 ${checks}）`);
});
