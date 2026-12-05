// URL 规范化自检（同 URL 去重口径）：协议/主机小写、去 :443、去 fragment、
// 去末尾多余 `/`；路径与查询原样（不排序、不解码）。
//
//   node --test scripts/url-norm-selftest.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSourceUrl } from "../src/lib/url-norm.ts";

test("协议 / 主机小写化，默认端口 :443 去掉", () => {
  assert.equal(normalizeSourceUrl("HTTPS://CDN.Example.COM/x.json"), "https://cdn.example.com/x.json");
  assert.equal(
    normalizeSourceUrl("https://cdn.example.com:443/x.json"),
    "https://cdn.example.com/x.json"
  );
  // 非默认端口保留
  assert.equal(normalizeSourceUrl("https://cdn.example.com:8443/x.json"), "https://cdn.example.com:8443/x.json");
});

test("fragment 去掉，末尾多余 `/` 去掉（根目录 `/` 归一）", () => {
  assert.equal(normalizeSourceUrl("https://a.com/x.json#frag"), "https://a.com/x.json");
  assert.equal(normalizeSourceUrl("https://a.com/"), "https://a.com");
  assert.equal(normalizeSourceUrl("https://a.com"), "https://a.com");
  assert.equal(normalizeSourceUrl("https://a.com/x////"), "https://a.com/x");
  assert.equal(normalizeSourceUrl("https://a.com/#frag"), "https://a.com");
});

test("路径与查询原样保留：不排序、不解码、不消解 `.` / `..`", () => {
  assert.equal(
    normalizeSourceUrl("https://a.com/a%20b/?z=2&a=1"),
    "https://a.com/a%20b?z=2&a=1"
  );
  assert.equal(normalizeSourceUrl("https://a.com/a/../b"), "https://a.com/a/../b");
  assert.equal(normalizeSourceUrl("https://a.com/a%2Fb"), "https://a.com/a%2Fb");
});

test("等价写法归一为同一个值（提交查重与回填同口径）", () => {
  const variants = [
    "https://a.com/x.json",
    "https://A.COM/x.json",
    "https://a.com:443/x.json",
    "https://a.com/x.json#frag",
    "https://a.com/x.json/",
  ];
  const norms = new Set(variants.map(normalizeSourceUrl));
  assert.equal(norms.size, 1, [...norms].join(" | "));
  assert.equal([...norms][0], "https://a.com/x.json");
});

test("真实源地址回填值稳定（幂等：再规范化一次不变）", () => {
  const urls = [
    "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json",
    "https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json",
    "https://cdn.jsdelivr.net/gh/brady2037/hghub-plugin@main/manifest.json",
  ];
  for (const url of urls) {
    const once = normalizeSourceUrl(url);
    assert.equal(normalizeSourceUrl(once), once, url);
    assert.equal(once, url.toLowerCase().replace(/\/$/, ""), url);
  }
});
