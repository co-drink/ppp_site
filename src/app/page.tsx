import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import SourcesTab from "@/components/SourcesTab";
import PlayersSection from "@/components/PlayersSection";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "社区媒体源",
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
 * 旧链接靠服务端 308 兼容：`/?tab=discuss` → `/discuss`，`/?tab=sources` → `/`。
 * （放在页面里而不是 next.config 的 redirects：后者会把 query 原样带到 Location 上。）
 */
export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  if (tab === "discuss") permanentRedirect("/discuss");
  if (tab === "sources") permanentRedirect("/");

  return (
    <div>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <h1 className="hero-title" id="hero-title">
            一个链接，把媒体源装进播放器
          </h1>
          <p className="hero-sub">
            PPP 是一个开放的媒体源协议：源由社区提交，链接自带来源与分级，复制就能在播放器里用。
          </p>
          <div className="hero-cta">
            <Link className="btn btn-primary" href="#sources">
              立即使用
            </Link>
            <Link className="btn" href="/submit">
              提交媒体源
            </Link>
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
          <h2 className="section-title">社区媒体源</h2>
          <SourcesTab />
        </section>
      </div>
    </div>
  );
}
