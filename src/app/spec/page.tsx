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
        <p className="spec-meta">
          <strong>{title}</strong> · 版本 {version} · 日期 {date}
        </p>
        {/* spec 页例外：允许 dangerouslySetInnerHTML */}
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </article>
    </div>
  );
}
