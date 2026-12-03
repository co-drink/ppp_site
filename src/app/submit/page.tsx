import { getSessionEmail, googleConfigured } from "@/lib/auth";
import SubmitForm from "@/components/SubmitForm";
import SignInButton from "@/components/SignInButton";

export const dynamic = "force-dynamic";

export const metadata = { title: "提交新源" };

export default async function SubmitPage() {
  const email = await getSessionEmail();

  return (
    <div>
      <h1 className="page-title">提交新源</h1>
      <p className="page-sub">
        提交后进入人工审核（status=pending），审核通过前不会公开展示。必须先用 Google 登录。
      </p>

      {!googleConfigured && (
        <div className="notice">
          登录尚未配置（Google OAuth 凭据缺失），当前为只读模式，暂不能提交。
          <button className="btn" type="button" disabled title="登录尚未配置">
            提交审核
          </button>
        </div>
      )}

      {googleConfigured && !email && (
        <div className="notice">
          用 Google 登录后参与
          <SignInButton />
        </div>
      )}

      {googleConfigured && email && (
        <>
          <p className="page-sub">以 {email} 的身份提交。</p>
          <SubmitForm />
        </>
      )}
    </div>
  );
}
