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
        个源。源地址填 https 绝对地址；协议（L0 / PPP 插件 / HPP）、内容类型与描述由服务端读取源文档自动识别，
        无需手动选择；<strong>评级也由服务端按源文档自动判定</strong>
        （HPP 源一律 NC-17；PPP 插件与静态源看 <code>mature</code> 声明），提交后不可手改，
        提交成功页会显示判定结果与来源。
      </p>

      {!address && (
        <div className="notice">
          连接钱包后即可提交（下面的表单可先填写，提交时会要求登录）
          <SignInButton />
        </div>
      )}

      {address && <p className="page-sub">以 {shortAddress(address)} 的身份提交。</p>}

      <SubmitForm />
    </div>
  );
}
