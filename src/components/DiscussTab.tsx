import Link from "next/link";
import { query } from "@/lib/db";
import { getSessionEmail, googleConfigured } from "@/lib/auth";
import { fmtTime } from "@/lib/format";
import SignInButton from "@/components/SignInButton";
import NewPostForm from "@/components/NewPostForm";

type PostRow = {
  id: number;
  title: string;
  body: string;
  author_name: string | null;
  author_email: string | null;
  created_at: string;
  reply_count: number;
};

export default async function DiscussTab() {
  const rows = await query<PostRow>(
    `select p.id, p.title, p.body, p.author_name, p.author_email, p.created_at,
            (select count(*) from replies r where r.post_id = p.id and r.deleted_at is null)::int as reply_count
     from posts p
     where p.deleted_at is null
     order by p.created_at desc`
  );

  const email = await getSessionEmail();

  let composer: React.ReactNode;
  if (!googleConfigured) {
    composer = (
      <div className="notice">
        登录尚未配置（Google OAuth 凭据缺失），当前为只读模式，暂不能发帖。
        <button className="btn" type="button" disabled title="登录尚未配置">
          发帖
        </button>
      </div>
    );
  } else if (!email) {
    composer = (
      <div className="notice">
        用 Google 登录后参与
        <SignInButton />
      </div>
    );
  } else {
    composer = <NewPostForm />;
  }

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
                <span>{p.author_name || p.author_email || "匿名"}</span>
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
