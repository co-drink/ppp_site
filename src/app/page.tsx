import type { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import SourcesTab from "@/components/SourcesTab";
import PlayersSection from "@/components/PlayersSection";
import Icon from "@/components/Icon";
import SubmitTrigger from "@/components/SubmitTrigger";

export const dynamic = "force-dynamic";

// title 用 absolute 绕开 layout.tsx 的 template「%s · PPP」，否则会拼成「… · PPP」
export const metadata: Metadata = {
  title: { absolute: "PPP｜一个安全方便的开放媒体源协议" },
};

/**
 * HERO 要点：分「安全」「方便」两组，各两条，短标题 + 一句说明。
 * 只用大白话，不出现任何工程术语。
 */
const GROUPS = [
  {
    title: "安全",
    points: [
      { title: "来源可核对", desc: "每个源都带内容指纹，播放器会先校验再导入。" },
      { title: "先问过你再装", desc: "导入前会说明来源和是否成人内容，你不点同意就不会安装。" },
    ],
  },
  {
    title: "方便",
    points: [
      { title: "复制即用", desc: "不用注册，也不用手动填配置。" },
      { title: "换播放器不重来", desc: "同一份源，多个播放器都能读。" },
    ],
  },
];

/**
 * 首页 = HERO（价值介绍）+ 源列表（不再用 `?tab=` 切 tab）。
 * 旧链接靠服务端 308 兼容：`/?tab=discuss` → `/bunker`，`/?tab=sources` → `/`。
 * （放在页面里而不是 next.config 的 redirects：后者会把 query 原样带到 Location 上。）
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  if (tab === "discuss") permanentRedirect("/bunker");
  if (tab === "sources") permanentRedirect("/");

  return (
    <div>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 className="hero-title" id="hero-title">
            一个链接，把媒体源装进播放器
          </h1>
          {/* 副文案 2026-12-07 起改口径：Pluggable Payload Protocol / 可插拔载荷协议。
              整段单行书写：JSX 会把跨行文本折成一个空格，插进中文标点里就错了。 */}
          <p className="hero-sub">
            <strong>PPP (Pluggable Payload Protocol / 可插拔载荷协议)</strong>，是一种将媒体内容解耦为“可插拔载荷”的传输标准。所有内容源均被视为<strong>外部载荷</strong>，由用户自主装载至播放器中。
          </p>
          {/* HERO 双 CTA（2026-12-07 Kevin 口径）：一弱一强，均带 add 图标；
              「立即使用」CTA 取消。图标 aria-hidden，读屏只念文字。 */}
          <div className="hero-cta">
            <SubmitTrigger mode="player" className="btn" testid="hero-submit-player">
              <Icon name="add" size={18} />
              提交播放器
            </SubmitTrigger>
            <SubmitTrigger mode="source" className="btn btn-primary" testid="hero-submit-source">
              <Icon name="add" size={18} />
              提交新的媒体源
            </SubmitTrigger>
          </div>
        </div>
        <div className="hero-groups">
          {GROUPS.map((g) => (
            <div className="hero-group" key={g.title}>
              <p className="hero-group-title">{g.title}</p>
              <ul className="hero-points">
                {g.points.map((p) => (
                  <li className="hero-point" key={p.title}>
                    <p className="hero-point-title">{p.title}</p>
                    <p className="hero-point-desc">{p.desc}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* 首页两容器上下堆叠、均满宽：先播放器（支持 PPP 的播放器）→ 再媒体源（社区媒体源）。
          卡片一律单列满宽（Kevin 2026-12-06 定，覆盖旧「≥1024px 左右并列」口径）。 */}
      <div className="home-cols">
        <PlayersSection />

        <section id="sources" className="home-sources" aria-label="社区媒体源列表">
          <div className="section-head">
            <h2 className="section-title">社区媒体源</h2>
            {/* 区块右上角提交入口：官方 add 图标，44×44 触控（打开提交模态，不再跳 /submit） */}
            <SubmitTrigger
              mode="source"
              className="icon-btn"
              ariaLabel="提交新媒体源"
              testid="sources-submit"
            >
              <Icon name="add" size={20} />
            </SubmitTrigger>
          </div>
          <SourcesTab />
        </section>
      </div>
    </div>
  );
}
