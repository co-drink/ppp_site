import { getSpec } from "@/lib/spec";

export const metadata = {
  title: "PPP 规范",
  description: "PPP 协议规范（构建期由 docs/PPP.spec.md 渲染）",
};

// 构建期读取 docs/PPP.spec.md → remark/rehype → 静态 HTML。
export default function SpecPage() {
  const { html, toc, title, version, date } = getSpec();

  return (
    <div className="spec-layout">
      <aside className="toc">
        <div className="toc-title">目录</div>
        <nav>
          {toc.map((t) => (
            <a key={t.id} href={`#${t.id}`} className={t.depth === 3 ? "l3" : "l2"}>
              {t.text}
            </a>
          ))}
        </nav>
      </aside>

      <article className="spec-body">
        {/* 入口链接：速查页（/spec 正文不动，仅顶部加一个跳转） */}
        <p style={{ margin: "0 0 14px" }}>
          <a className="quick-entry" href="/quick">
            速查（实现者向）→ /quick
          </a>
        </p>
        <p className="spec-meta">
          <strong>{title}</strong> · 版本 {version} · 日期 {date}
        </p>
        {/* spec 页例外：允许 dangerouslySetInnerHTML */}
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </article>
    </div>
  );
}
