import Link from "next/link";
import { permanentRedirect } from "next/navigation";
import SourcesTab from "@/components/SourcesTab";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "社区媒体源",
};

/**
 * 首页 = 源列表（不再用 `?tab=` 切 tab）。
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
      <div className="home-head">
        <h1 className="page-title">社区媒体源</h1>
        <p className="page-sub">这些是社区提交的媒体源，点「导入到播放器」就能在你的播放器里使用。</p>
        <Link className="btn btn-primary home-cta" href="/submit">
          我也要提交
        </Link>
      </div>
      <SourcesTab />
    </div>
  );
}
