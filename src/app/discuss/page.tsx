import DiscussTab from "@/components/DiscussTab";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "讨论",
  description: "PPP 社区讨论区：提需求、报问题、聊源。",
};

/** 讨论从首页 tab 拆成独立路由（Kevin 2026-12-06）。 */
export default function DiscussPage() {
  return (
    <div>
      <h1 className="page-title">讨论</h1>
      <p className="page-sub">提需求、报问题、聊源，都放这里。</p>
      <DiscussTab />
    </div>
  );
}
