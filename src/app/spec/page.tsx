import { getSpec } from "@/lib/spec";

export const metadata = {
  title: "PPP 规范",
  description: "PPP 协议规范（构建期由 docs/PPP.spec.md 渲染）",
};

// 构建期读取 docs/PPP.spec.md → remark/rehype → 静态 HTML。
export default function SpecPage() {
  const { html, toc, title, version, date, syncedAt, syncedAtKnown, source } = getSpec();

  // 最后同步时间：有元数据按 UTC+8 本地时间；无元数据回退副本 mtime 并标「未知」。
  const syncLine = syncedAtKnown ? syncedAt : `未知（副本时间 ${syncedAt}）`;
  const upstream = source.includes("pppig")
    ? "co-drink/pppig（公开镜像，接入方以此判断新旧）"
    : source === "未知"
      ? "未知"
      : `${source}（本地 PPP_SPEC_SRC 取源）`;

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
        {/* 订阅提示：版本 + 最后同步时间 + 取源（构建期静态，无客户端读文件） */}
        <p className="spec-meta spec-sync">
          {`规范版本 v${version} · 最后同步 ${syncLine} · 上游：${upstream}`}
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
