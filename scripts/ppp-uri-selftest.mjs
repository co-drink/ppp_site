// ppp:// 深链自检（v0.4 最简形式：只换 scheme）：
//   https://<host>/<path>[?query]  →  ppp://<host>/<path>[?query]  →  逐字节还原
// 直接复用站点实现 site/src/lib/ppp-uri.ts（Node ≥ 22 原生剥离 TS 类型）。
//
//   node --test scripts/ppp-uri-selftest.mjs
//   node scripts/ppp-uri-selftest.mjs      # 也能跑（node:test 自带 runner）
import test from "node:test";
import assert from "node:assert/strict";
import { fromPppUri, toPppUri } from "../src/lib/ppp-uri.ts";

const REAL = {
  "jsDelivr bilibili": "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json",
  "jsDelivr fanmingming": "https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json",
  "GitHub raw": "https://raw.githubusercontent.com/co-drink/ppp_bilibili/main/manifest.json",
};

test("三条真实地址 round-trip 逐字节相等", () => {
  for (const [name, url] of Object.entries(REAL)) {
    const ppp = toPppUri(url);
    assert.equal(ppp, `ppp://${url.slice("https://".length)}`, name);
    assert.equal(fromPppUri(ppp), url, name);
    console.log(`PASS  ${name}\n      ${url}\n   →  ${ppp}`);
  }
});

test("特殊字符原样保留（%20 / @ / ? / ?a=1&b=2 / 端口）", () => {
  const urls = [
    "https://cdn.example.com/a%20b/x.json",
    "https://cdn.example.com:8443/x.json?a=1&b=2",
    "https://cdn.example.com/x.json?",
    "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json",
  ];
  for (const url of urls) {
    const ppp = toPppUri(url);
    assert.equal(ppp, `ppp://${url.slice("https://".length)}`);
    assert.equal(fromPppUri(ppp), url);
  }
});

test("非法地址一律抛错（fragment / userinfo / 空 host / 无 path / 内网主机）", () => {
  const bad = [
    "https://cdn.example.com/x.json#frag",
    "https://user:pass@cdn.example.com/x.json",
    "https:///x.json",
    "https://cdn.example.com",
    "https://localhost/x.json",
    "https://127.0.0.1/x.json",
    "https://10.0.0.1/x.json",
    "https://192.168.1.1/x.json",
    "https://[::1]/x.json",
    "ftp://cdn.example.com/x.json",
  ];
  for (const url of bad) {
    assert.throws(() => toPppUri(url), /非法/, url);
  }
  assert.throws(() => fromPppUri("ppp://cdn.example.com/x.json#frag"), /非法/);
  assert.throws(() => fromPppUri("https://cdn.example.com/x.json"), /非法/);
});
