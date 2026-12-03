import Link from "next/link";
import SourcesTab from "@/components/SourcesTab";
import DiscussTab from "@/components/DiscussTab";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "PPP — 已服务的接口与讨论",
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const showDiscuss = tab === "discuss";

  return (
    <div>
      <div className="tabs" role="tablist">
        <Link
          href="/?tab=sources"
          role="tab"
          aria-selected={!showDiscuss}
          className={showDiscuss ? "tab" : "tab active"}
        >
          已服务的接口
        </Link>
        <Link
          href="/?tab=discuss"
          role="tab"
          aria-selected={showDiscuss}
          className={showDiscuss ? "tab active" : "tab"}
        >
          讨论
        </Link>
      </div>
      {showDiscuss ? <DiscussTab /> : <SourcesTab />}
    </div>
  );
}
