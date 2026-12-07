import Link from "next/link";
import { getSessionAddress } from "@/lib/session";
import { shortAddress } from "@/lib/format";
import SubmitForm from "@/components/SubmitForm";
import PlayerSubmitForm from "@/components/PlayerSubmitForm";
import SignInButton from "@/components/SignInButton";

export const dynamic = "force-dynamic";

export const metadata = { title: "提交新源" };

/**
 * 提交页：`?type=player` → 播放器表单；**缺省（不带 type 或其它值）= 媒体源表单**，
 * 现有行为不变。页内顶部两个入口切换（服务端 Link，无 JS 也能切）。
 */
export default async function SubmitPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;
  const isPlayer = type === "player";
  const address = await getSessionAddress();

  return (
    <div>
      <h1 className="page-title">{isPlayer ? "提交播放器" : "提交新源"}</h1>

      <nav className="submit-type-switch" aria-label="提交类型">
        <Link
          href="/submit"
          className="submit-type-tab"
          aria-current={isPlayer ? undefined : "page"}
          data-testid="submit-tab-source"
        >
          媒体源
        </Link>
        <Link
          href="/submit?type=player"
          className="submit-type-tab"
          aria-current={isPlayer ? "page" : undefined}
          data-testid="submit-tab-player"
        >
          播放器
        </Link>
      </nav>

      {!isPlayer && (
        <p className="page-sub" data-testid="submit-maker-guide">
          <strong>媒体源可以自己做。</strong>
          把站点的内容页解析成一份清单文档（L1 插件或 L0 静态 JSON），把它的 https 地址（即「媒体源原始地址」——
          指向一份清单文档的 https 绝对地址：L1 是 <code>manifest.json</code>，L0 是一份静态 JSON）填到下面就能上线。
          完整制作方法与可直接跑通的示例仓库：{" "}
          <a
            href="https://github.com/co-drink/ppp_bili_kn"
            target="_blank"
            rel="noreferrer noopener"
          >
            co-drink/ppp_bili_kn
          </a>
          （仓库内附一段可一键复制给 AI Agent 的提示词）。
          <br />
          平台只提供承载能力：<strong>不推荐、也不支持肆意解析他人站点服务</strong>
          ，请自行确认目标站点的服务条款与当地法律。
        </p>
      )}

      {!isPlayer && (
        <p className="page-sub">
          连接钱包后提交；提交成功即直接上线（status=active），无需人工审核。同一地址 24 小时最多提交 3
          个源。媒体源原始地址填 https 绝对地址；协议（L0 / PPP 插件 / HPP）、内容类型与描述由服务端读取源文档自动识别，
          无需手动选择；<strong>评级也由服务端按源文档自动判定</strong>
          （HPP 源一律 NC-17；PPP 插件与静态源看 <code>mature</code>{" "}
          声明），提交后不可手改，提交成功页会显示判定结果与来源。
        </p>
      )}

      {isPlayer && (
        <p className="page-sub">
          播放器由<strong>社区提交</strong>，提交信息<strong>必含 GitHub 仓库地址</strong>
          （只接受 https 的 <code>https://github.com/&lt;owner&gt;/&lt;repo&gt;</code>
          ）。仓库必须公开且至少有一条 Release；提交成功即直接上线，同一地址 24 小时最多提交 3
          个。下载地址不入库，由仓库地址派生（仓库地址 + <code>/releases</code>）。
        </p>
      )}

      {!address && (
        <div className="notice">
          连接钱包后即可提交（下面的表单可先填写，提交时会要求登录）
          <SignInButton />
        </div>
      )}

      {address && <p className="page-sub">以 {shortAddress(address)} 的身份提交。</p>}

      {isPlayer ? <PlayerSubmitForm /> : <SubmitForm />}
    </div>
  );
}
