import { notFound } from "next/navigation";
import { getSessionAddress, isAdmin, isAdminConfigured } from "@/lib/session";
import { shortAddress } from "@/lib/format";
import { query } from "@/lib/db";
import AdminPanel from "@/components/AdminPanel";
import AdminReferralCard from "@/components/AdminReferralCard";

export const dynamic = "force-dynamic";

export const metadata = { title: "管理" };

type PendingRow = {
  id: number;
  name: string;
  /** 自动识别结果；NULL = 自动识别失败。 */
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  risk_level: string;
  submitted_by_address: string | null;
  created_at: string;
};

type PostRow = {
  id: number;
  title: string;
  author_name: string | null;
  author_address: string | null;
  created_at: string;
  deleted_at: string | null;
  reply_count: number;
};

// 管理员专属：ADMIN_ADDRESSES 为空 / 未登录 / 非管理员 一律 404（不暴露存在性）。
export default async function AdminPage() {
  if (!isAdminConfigured()) notFound();
  const address = await getSessionAddress();
  if (!address || !isAdmin(address)) notFound();

  const pending = await query<PendingRow>(
    "select id, name, protocol, url, content_type, description, risk_level, submitted_by_address, created_at " +
      "from sources where status = 'pending' order by created_at asc"
  );

  const posts = await query<PostRow>(
    `select p.id, p.title, p.author_name, p.author_address, p.created_at, p.deleted_at,
            (select count(*) from replies r where r.post_id = p.id and r.deleted_at is null)::int as reply_count
     from posts p
     order by p.created_at desc`
  );

  return (
    <div>
      <h1 className="page-title">管理</h1>
      <p className="page-sub">当前管理员：{shortAddress(address)}</p>
      <AdminPanel pending={pending} posts={posts} />
      <AdminReferralCard />
    </div>
  );
}
