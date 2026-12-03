import fs from "node:fs";
import path from "node:path";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";

// 构建期读取规范正文（约 85KB）转 HTML。
// 首选 site/content/PPP.spec.md（入库的构建副本，site/ 可独立构建）；
// 真源是 <repo>/docs/PPP.spec.md，改动后需 npm run sync-spec 并一起提交。
// 页面在 build 时预渲染为静态 HTML，因此这里是真正的「构建期读文件」。

export type TocItem = { id: string; text: string; depth: 2 | 3 };
export type SpecDoc = {
  html: string;
  toc: TocItem[];
  title: string;
  version: string;
  date: string;
  bytes: number;
};

function findSpecPath(): string {
  const cwd = process.cwd();
  const candidates = [
    // 首选：入库的构建副本（site/ 自包含，Vercel Root Directory=site/ 时唯一存在）
    path.join(cwd, "content", "PPP.spec.md"),
    // 后备：直接读真源 docs/（本地全仓 checkout 时可用）
    path.join(cwd, "docs", "PPP.spec.md"),
    path.join(cwd, "..", "docs", "PPP.spec.md"),
    path.join(cwd, "..", "..", "docs", "PPP.spec.md"),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  throw new Error("PPP.spec.md not found (looked in " + candidates.join(", ") + ")");
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function firstMatch(re: RegExp, text: string, fallback: string): string {
  const m = text.match(re);
  return m ? decodeEntities(m[1].replace(/`/g, "").trim()) : fallback;
}

let cached: SpecDoc | null = null;

export function getSpec(): SpecDoc {
  if (cached) return cached;

  const specPath = findSpecPath();
  const md = fs.readFileSync(specPath, "utf8");

  const title = firstMatch(/^#\s+(.+)$/m, md, "PPP 规范");
  const version = firstMatch(/^\|\s*规范版本\s*\|\s*(.+?)\s*\|\s*$/m, md, "—");
  const date = firstMatch(/^\|\s*日期\s*\|\s*(.+?)\s*\|\s*$/m, md, "—");

  const html = String(
    unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkRehype)
      .use(rehypeSlug)
      .use(rehypeStringify)
      .processSync(md)
  );

  // 目录从渲染结果里抽 h2/h3 的 id，保证与 rehype-slug 的锚点完全一致。
  const toc: TocItem[] = [];
  const re = /<h([23]) id="([^"]+)">([\s\S]*?)<\/h\1>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const text = decodeEntities(m[3].replace(/<[^>]+>/g, "")).trim();
    if (text) toc.push({ id: m[2], text, depth: Number(m[1]) as 2 | 3 });
  }

  cached = { html, toc, title, version, date, bytes: Buffer.byteLength(md) };
  return cached;
}
