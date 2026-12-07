import type { Metadata } from "next";
import Link from "next/link";

// title 用 absolute 绕开 layout.tsx 的 template「%s · PPP」，否则会拼成「Privacy Policy · PPP」
export const metadata: Metadata = {
  title: { absolute: "Privacy Policy" },
  description: "PPP 站点隐私政策：收集什么、不做什么、用途、Cookie 与删除/导出渠道。",
};

/**
 * 隐私政策。只写仓内可核实的事实（session cookie、提交表单、依赖清单 package.json），
 * 不编造邮箱、期限或公司实体；不确定处标「待补充」。
 */
export default function PrivacyPage() {
  return (
    <div>
      <h1 className="page-title">Privacy Policy</h1>
      <p className="page-sub">隐私政策 · 更新于 2026-12-07</p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>1. 我们收集什么</h2>
      <ul>
        <li>
          <strong>钱包地址与会话 cookie</strong>：钱包签名登录后签发 <code>ppp_session</code> 会话 cookie
          （httpOnly、Secure、SameSite=Lax，7 天，见 <code>src/lib/session.ts</code>），
          用于保持登录状态；同时保存你的钱包地址。
        </li>
        <li>
          <strong>你提交的内容</strong>：媒体源与播放器提交（含提交者地址，<code>/api/sources</code>、
          <code>/api/players</code>）、Bunker 的帖文与回复（作者名、作者地址）、
          以及星标/质押相关的账本记录（地址、交易哈希与数额，见 <code>src/lib/stars.ts</code>）。
        </li>
        <li>
          <strong>托管方访问日志</strong>：本仓代码未实现访问日志的落库；
          托管平台可能在其基础设施层面自行记录访问日志，具体以其政策为准——<strong>待补充</strong>。
        </li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>2. 我们不做什么</h2>
      <ul>
        <li>没有广告，不为广告目的收集或共享数据。</li>
        <li>
          不植入第三方分析/跟踪脚本：页面不加载任何外部统计或广告脚本
          （可对照 <code>package.json</code> 依赖与 <code>src/app/layout.tsx</code>）。
        </li>
        <li>不做跨站追踪，不出售、不出租个人信息。</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>3. 用途</h2>
      <p>
        上述信息只用于：维持登录态、在站内展示你提交的源与帖文、
        按地址做频率限制以防滥用（<code>src/lib/ratelimit.ts</code>）、
        以及管理员在 <Link href="/admin">/admin</Link> 进行审核与管理。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>4. Cookie 说明</h2>
      <p>
        本站只使用 <code>ppp_session</code> 登录会话 cookie，不含广告或分析 cookie。
        点击「退出」会立即清除该 cookie（<code>/api/auth/logout</code>），否则 7 天后自然过期。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>5. 删除与导出</h2>
      <ul>
        <li>
          你自己发布的帖文与回复，可在其详情页直接删除（软删，仅作者或管理员可操作，
          见 <code>/api/posts/[id]</code>）。
        </li>
        <li>
          其余数据（提交的源、播放器、账本记录等）的删除/导出渠道：
          站内管理入口 <Link href="/admin">/admin</Link>，由管理员处理；
          公开联系渠道——<strong>待补充</strong>（暂未提供邮箱，不作虚构承诺）。
        </li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>6. 保留期限与变更</h2>
      <p>
        数据保留期限、运营主体与管辖地：<strong>待补充</strong>。
        本政策调整后在本页更新并注明更新日期，继续使用视为接受更新后的政策。
      </p>
    </div>
  );
}
