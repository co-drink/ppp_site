import Link from "next/link";
import { query } from "@/lib/db";
import { getSessionAddress } from "@/lib/session";
import { fmtTime, shortAddress } from "@/lib/format";
import SignInButton from "@/components/SignInButton";
import SubmitTrigger from "@/components/SubmitTrigger";

type PostRow = {
  id: number;
  title: string;
  body: string;
  author_name: string | null;
  author_address: string | null;
  created_at: string;
  reply_count: number;
};

export default async function DiscussTab() {
  const rows = await query<PostRow>(
    `select p.id, p.title, p.body, p.author_name, p.author_address, p.created_at,
            (select count(*) from replies r where r.post_id = p.id and r.deleted_at is null)::int as reply_count
     from posts p
     where p.deleted_at is null
     order by p.created_at desc`
  );

  const address = await getSessionAddress();

  // 未连接钱包：站点仍可浏览，仅发帖需要登录（降级只读）。
  // 已登录：发帖走提交模态（mode="post"，与首页 / Bunker 其它入口同一个对话框、无切换 tab）。
  const composer: React.ReactNode = address ? (
    <SubmitTrigger mode="post" className="btn" testid="bunker-new-post">
      ＋ 发布新帖
    </SubmitTrigger>
  ) : (
    <div className="notice">
      连接钱包后参与讨论
      <SignInButton />
    </div>
  );

  return (
    <div>
      {composer}
      <div className="card-list" style={{ marginTop: 14 }}>
        {rows.length === 0 ? (
          <div className="notice">还没有讨论，抢个沙发。</div>
        ) : (
          rows.map((p) => (
            <article className="post-item" key={p.id}>
              <h3>
                <Link href={`/posts/${p.id}`}>{p.title}</Link>
              </h3>
              <div className="post-excerpt">{p.body.slice(0, 200)}</div>
              <div className="post-meta">
                <span>{p.author_name || shortAddress(p.author_address) || "匿名"}</span>
                <span>{fmtTime(p.created_at)}</span>
                <span>{p.reply_count} 条回复</span>
                <Link href={`/posts/${p.id}`}>查看 →</Link>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
