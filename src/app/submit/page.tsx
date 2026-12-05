import { getSessionAddress } from "@/lib/session";
import { shortAddress } from "@/lib/format";
import SubmitForm from "@/components/SubmitForm";
import SignInButton from "@/components/SignInButton";

export const dynamic = "force-dynamic";

export const metadata = { title: "提交新源" };

export default async function SubmitPage() {
  const address = await getSessionAddress();

  return (
    <div>
      <h1 className="page-title">提交新源</h1>
      <p className="page-sub">
        连接钱包后提交；提交成功即直接上线（status=active），无需人工审核。同一地址 24 小时最多提交 3
        个源。源地址填 https 绝对地址，先选内容评级（G / PG / PG-13 / R / NC-17），输入框下方会实时显示「导入链接：ppp://&lt;导入字母&gt;?src=…」，
        点「导入本地播放器中」即可交给本地播放器。
      </p>

      {!address && (
        <div className="notice">
          连接钱包后参与
          <SignInButton />
        </div>
      )}

      {address && (
        <>
          <p className="page-sub">以 {shortAddress(address)} 的身份提交。</p>
          <SubmitForm />
        </>
      )}
    </div>
  );
}
