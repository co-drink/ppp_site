import { notFound } from "next/navigation";
import Link from "next/link";
import { query, queryOne } from "@/lib/db";
import { getSessionEmail, googleConfigured, isAdmin } from "@/lib/auth";
import { fmtTime } from "@/lib/format";
import SignInButton from "@/components/SignInButton";
import ReplyForm from "@/components/ReplyForm";
import DeleteButton from "@/components/DeleteButton";

export const dynamic = "force-dynamic";

export const metadata = { title: "讨论" };

type PostRow = {
  id: number;
  title: string;
  body: string;
  author_email: string | null;
  author_name: string | null;
  created_at: string;
};

type ReplyRow = {
  id: number;
  body: string;
  author_email: string | null;
  author_name: string | null;
  created_at: string;
};

export default async function PostDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) notFound();

  const post = await queryOne<PostRow>(
    "select id, title, body, author_email, author_name, created_at from posts where id = $1 and deleted_at is null",
    [n]
  );
  if (!post) notFound();

  const replies = await query<ReplyRow>(
    "select id, body, author_email, author_name, created_at from replies where post_id = $1 and deleted_at is null order by created_at asc",
    [n]
  );

  const email = await getSessionEmail();
  const admin = isAdmin(email);
  const isAuthor = !!email && !!post.author_email && email.toLowerCase() === post.author_email.toLowerCase();

  let composer: React.ReactNode;
  if (!googleConfigured) {
    composer = (
      <div className="notice">
        登录尚未配置（Google OAuth 凭据缺失），当前为只读模式，暂不能回复。
        <button className="btn" type="button" disabled title="登录尚未配置">
          回复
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
    composer = <ReplyForm postId={post.id} />;
  }

  return (
    <div>
      <p>
        <Link href="/?tab=discuss">← 返回讨论</Link>
      </p>
      <article className="post-full">
        <h1>{post.title}</h1>
        <div className="post-meta" style={{ marginBottom: 10 }}>
          <span>{post.author_name || post.author_email || "匿名"}</span>
          <span>{fmtTime(post.created_at)}</span>
          <span>{replies.length} 条回复</span>
          {(admin || isAuthor) && (
            <DeleteButton path={`/api/posts/${post.id}`} confirmText="确认删除该帖？（软删）" />
          )}
        </div>
        {/* 纯文本：React 默认转义 + pre-wrap 保留换行，绝不 dangerouslySetInnerHTML */}
        <div className="post-body">{post.body}</div>
      </article>

      <section style={{ marginTop: 18 }}>
        <h2 style={{ fontSize: 16 }}>全部回复</h2>
        {replies.length === 0 ? (
          <div className="notice">还没有回复。</div>
        ) : (
          replies.map((r) => {
            const rAdmin = isAdmin(email);
            const rAuthor =
              !!email && !!r.author_email && email.toLowerCase() === r.author_email.toLowerCase();
            return (
              <div className="reply" key={r.id}>
                <div className="post-meta">
                  <span>{r.author_name || r.author_email || "匿名"}</span>
                  <span>{fmtTime(r.created_at)}</span>
                  {(rAdmin || rAuthor) && (
                    <DeleteButton path={`/api/replies/${r.id}`} confirmText="确认删除该回复？（软删）" />
                  )}
                </div>
                <div className="reply-body">{r.body}</div>
              </div>
            );
          })
        )}
      </section>

      {composer}
    </div>
  );
}
