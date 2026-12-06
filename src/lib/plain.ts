/**
 * 首页（普通用户向）用到的两个纯函数：
 *
 * 1. `hexEncode` / `hexDecode` —— 把导入链接与源地址以 **hex 文本**喂给客户端组件。
 *    原因：首页 HTML 明文里不允许出现 `ppp://`、`manifest.json`、`sha256` 等技术字样
 *    （Kevin 2026-12-06），而 RSC 的 flight payload 会把客户端组件的 props 原样序列化进
 *    HTML，所以连属性值也只能是 hex；点「复制 / 导入」时在浏览器里解码还原。
 *
 * 2. `plainIntro` —— 源描述来自源文档，常带工程话术（Android / manifest / HPP…）。
 *    首页只给普通用户看：逐句丢掉技术句，判不准就留空（宁缺勿滥）。
 */

const encoder = new TextEncoder();

export function hexEncode(text: string): string {
  let out = "";
  for (const byte of encoder.encode(text)) out += byte.toString(16).padStart(2, "0");
  return out;
}

export function hexDecode(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  const bytes = new Uint8Array(clean.length >> 1);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

/** 首页不应出现的工程话术（协议名、字段名、文件形态、模块术语…）。 */
const TECH_RE =
  /trust_weight|sha256|content_hash|risk_?level|ppp:\/\/|\bppp\b|\bhpp\b|\bl0\b|\bl1\b|\bmixed\b|\bvod\b|\blive\b|manifest|protocol|\bhttps?:\/\/|[\w.-]+\.(?:js|json|mjs|ts|m3u8)\b|referer|\bipv6\b|\bandroid\b|\bios\b|\bapi\b|\bsdk\b|\bcdn\b|插件|接口|字段|校验|哈希|签名|订阅|域名|协议|参数|配置|模块|部署|抓取|解析|相对路径/i;

/**
 * 从源文档描述里挑出「像内容介绍」的句子。
 * 逐句过滤：任何一句命中工程话术就整句丢弃；最多保留前两句；判不准返回空串。
 */
export function plainIntro(description: string | null | undefined): string {
  if (!description) return "";
  const sentences = description
    .replace(/\s+/g, " ")
    .split(/(?<=[。！？!?\n])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const kept: string[] = [];
  for (const sentence of sentences) {
    if (TECH_RE.test(sentence)) continue;
    kept.push(sentence);
    if (kept.length === 2) break;
  }

  const text = kept.join("").replace(/[；;]$/, "").trim();
  if (text.length < 6 || TECH_RE.test(text)) return "";
  return text.length > 120 ? `${text.slice(0, 118)}…` : text;
}
