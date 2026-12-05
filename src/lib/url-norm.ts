/**
 * 源 URL 规范化（同一套规则用于「提交时查重」与「迁移回填」，**只有这一个函数**）。
 *
 * 规则（v0.8.1 去重口径）：
 *  1. 协议 / 主机小写化；
 *  2. 去掉默认端口 `:443`；
 *  3. 去掉 fragment（`#…` 不参与去重）；
 *  4. 去掉末尾多余的 `/` —— `https://a.com` 与 `https://a.com/` 归一为同一个；
 *  5. **路径与查询保留原样**（不排序、不解码、不做 URL 规范化）；
 *  6. userinfo 原样保留（不改写，也不据此合并）。
 *
 * 实现刻意**不走 `new URL()`**：WHATWG 会消解 `.` / `..`、改写部分百分号编码，
 * 违反第 5 条「保留原样」。这里只做字符串切分，任何未识别的输入原样返回
 * （调用方已保证 `https://` 绝对地址）。
 */

const ABSOLUTE_RE = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?$/;

export function normalizeSourceUrl(raw: string): string {
  if (typeof raw !== "string") return "";
  let s = raw.trim();

  const hashAt = s.indexOf("#");
  if (hashAt >= 0) s = s.slice(0, hashAt); // 3) fragment

  const m = ABSOLUTE_RE.exec(s);
  if (!m) return s; // 非绝对地址：只去 fragment，原样返回

  const scheme = m[1].toLowerCase(); // 1) 协议小写
  let authority = m[2];
  let path = m[3];
  const query = m[4] ?? "";

  // userinfo 原样保留，只对 host 小写
  let userinfo = "";
  const at = authority.lastIndexOf("@");
  if (at >= 0) {
    userinfo = authority.slice(0, at + 1);
    authority = authority.slice(at + 1);
  }

  let host = authority;
  let port = "";
  if (authority.startsWith("[")) {
    // IPv6 字面量：方括号内是 host
    const end = authority.indexOf("]");
    if (end < 0) return s;
    host = authority.slice(0, end + 1);
    const rest = authority.slice(end + 1);
    if (/^:\d+$/.test(rest)) port = rest;
    else if (rest) return s;
  } else {
    const colon = authority.lastIndexOf(":");
    if (colon >= 0 && /^:\d+$/.test(authority.slice(colon))) {
      host = authority.slice(0, colon);
      port = authority.slice(colon);
    }
  }

  host = host.toLowerCase(); // 1) 主机小写
  if (port === ":443") port = ""; // 2) 默认端口

  path = path.replace(/\/+$/, ""); // 4) 末尾多余 `/`（`/` → 空，与原地址等价）

  return `${scheme}://${userinfo}${host}${port}${path}${query}`;
}
