// `ppp://i/<host>/<path>` 导入深链自检（保留字是一个字母 `i`，不带 `?url=` 参数）：
//   https://<host>/<path>[?query]  →  ppp://i/<host>/<path>[?query]  →  逐字节还原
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
