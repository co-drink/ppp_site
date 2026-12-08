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
      <p className="page-sub">隐私政策 · 更新于 2026-12-08</p>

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
          <strong>访问分析数据（Google Analytics 4 / Google Tag Manager）</strong>：
          页面加载 GA4（Measurement ID <code>G-4QB1EYR2GH</code>）与 GTM 容器
          （<code>GTM-T4JG38R2</code>），注入点见 <code>src/components/Analytics.tsx</code>。
          二者会由 Google 设置 <code>_ga</code>、<code>_ga_*</code> 等 cookie 以区分会话与访问，
          并把访问事件（页面路径、页面标题、来源、设备与浏览器类型等）发送到 Google 处理。
          具体字段清单与保留期以 Google 官方文档为准——<strong>待补充</strong>
          （本仓不自行设定、也无法核对 Google 侧的保留期与存储地点）。
        </li>
        <li>
          <strong>托管方访问日志</strong>：本仓代码未实现访问日志的落库；
          托管平台可能在其基础设施层面自行记录访问日志，具体以其政策为准——<strong>待补充</strong>。
        </li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>2. 我们不做什么</h2>
      <ul>
        <li>
          没有广告，不为广告目的收集或共享数据；
          <strong>分析数据只用于统计访问量，不用于广告投放、再营销或任何广告个性化</strong>
          （本站未接入广告系统）。
        </li>
        <li>不做跨站追踪，不出售、不出租个人信息。</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>3. 用途</h2>
      <p>
        上述信息只用于：维持登录态、在站内展示你提交的源与帖文、
        按地址做频率限制以防滥用（<code>src/lib/ratelimit.ts</code>）、
        管理员在 <Link href="/admin">/admin</Link> 进行审核与管理，
        以及<strong>通过 GA4 / GTM 了解访问量与页面浏览情况</strong>（汇总统计，见第 1 节）。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>4. Cookie 说明</h2>
      <p>
        本站 cookie 分两类：
      </p>
      <ul>
        <li>
          登录会话：<code>ppp_session</code>（httpOnly、Secure、SameSite=Lax，7 天）。
          点击「退出」会立即清除（<code>/api/auth/logout</code>），否则 7 天后自然过期。
        </li>
        <li>
          分析 cookie：由 Google Analytics 4 / GTM 设置的 <code>_ga</code>、<code>_ga_*</code> 等
          （非 httpOnly，可在浏览器开发者工具的 Cookie 列表里查看与删除），
          用于区分会话与统计访问。其保留期以 Google 官方说明为准——<strong>待补充</strong>。
        </li>
      </ul>
      <p>
        除上述两类外无其它 cookie（无广告 cookie）。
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

      <h2 style={{ fontSize: 18, marginTop: 24 }}>6. 关闭 / 退出分析</h2>
      <ul>
        <li>
          <strong>浏览器侧</strong>：拦截第三方 cookie、使用隐私窗口，或安装广告/跟踪拦截扩展，
          即可阻止 <code>googletagmanager.com</code> 的脚本加载——站内功能不受影响
          （登录与浏览都不依赖这两个脚本）。
        </li>
        <li>
          <strong>Google 官方退出插件</strong>：
          <a href="https://tools.google.com/dlpage/gaoptout" target="_blank" rel="noreferrer noopener">
            Google Analytics Opt-out Browser Add-on
          </a>
          （Google 官方提供，适用于本站 GA4）。
        </li>
        <li>
          <strong>站点侧</strong>：分析脚本由环境变量控制，构建时把
          <code>NEXT_PUBLIC_GA_ID</code> / <code>NEXT_PUBLIC_GTM_ID</code> 置空即可整体关闭
          （运维操作，普通用户无需处理）。
        </li>
        <li>
          Google 账号内对其数据的控制项（广告个性化、我的活动记录等）——<strong>待补充</strong>
          （不在本仓可核实范围内，不作承诺）。
        </li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>7. 保留期限与变更</h2>
      <p>
        数据保留期限、运营主体与管辖地：<strong>待补充</strong>。
        本政策调整后在本页更新并注明更新日期，继续使用视为接受更新后的政策。
      </p>
    </div>
  );
}
