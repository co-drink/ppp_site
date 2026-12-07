import type { Metadata } from "next";
import Link from "next/link";

// title 用 absolute 绕开 layout.tsx 的 template「%s · PPP」，否则会拼成「Terms of Service · PPP」
export const metadata: Metadata = {
  title: { absolute: "Terms of Service" },
  description: "PPP 站点服务条款：服务范围、提交内容的责任、内容许可、变更与免责。",
};

/**
 * 服务条款。只写仓内可核实的事实（路由、LICENSE / LICENSE.zh.md、README），
 * 不写运营主体、期限、管辖地等无法核实的法律承诺；不确定处标「待补充」。
 */
export default function TermsPage() {
  return (
    <div>
      <h1 className="page-title">Terms of Service</h1>
      <p className="page-sub">服务条款 · 更新于 2026-12-07</p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>1. 服务说明</h2>
      <p>
        PPP（Pluggable Payload Protocol）对外站点提供的是<strong>协议规范与社区源索引</strong>：
        协议规范浏览（<Link href="/spec">/spec</Link>，由入库的 <code>content/PPP.spec.md</code> 构建渲染）、
        已服务的媒体源与播放器清单（<Link href="/">首页</Link>）、社区讨论区
        （Bunker，<Link href="/bunker">/bunker</Link>），以及源与播放器的提交入口（首页与列表页的「提交」按钮打开的**提交模态**）。
      </p>
      <p>
        站点本身<strong>不提供、不存储、不分发任何媒体内容</strong>：内容源一律作为外部载荷由你自行装载至播放器。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>2. 你提交的内容</h2>
      <ul>
        <li>
          通过提交模态提交的媒体源、播放器信息，以及在 Bunker 发布的帖文与回复，
          <strong>由你自行承担合规责任</strong>，包括确保你有权提交与分享。
        </li>
        <li>
          禁止提交<strong>违法违规或侵权</strong>的内容（含侵犯著作权、商标、隐私、名誉等），
          以及用于欺诈、恶意跳转或传播违禁物的地址。
        </li>
        <li>
          违规内容可被下线或删除；站内处理入口为 <Link href="/admin">/admin</Link>
          （仅在配置了管理员地址时可用）。
        </li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>3. 内容许可</h2>
      <ul>
        <li>
          本仓除协议规范外的文件按 <strong>CC BY-NC-ND 4.0</strong>（署名—非商业性使用—禁止演绎）授权，
          见仓内 <code>LICENSE</code> 与 <code>LICENSE.zh.md</code>。
        </li>
        <li>
          协议规范 <code>content/PPP.spec.md</code> 按 <strong>AGPL-3.0-only</strong> 授权，
          是上述许可的唯一例外（否则规范无法同步），同样见 <code>LICENSE.zh.md</code>。
        </li>
        <li>你提交的内容权利仍归你所有；你同时许可站点在站内为展示与索引之目的使用它。</li>
      </ul>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>4. 变更</h2>
      <p>
        功能、索引内容与本条款可随时调整；调整后在本页更新并注明更新日期，
        继续使用视为接受更新后的条款。本条款的修改方式：仅以本页当前版本为准。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>5. 免责</h2>
      <p>
        站点按「现状」提供，不对其可用性、准确性作任何明示或默示担保。
        第三方媒体源地址由社区提交，PPP 不对其内容、可用性与安全性负责；
        通过 <code>ppp://</code> 深链导入播放器的确认动作由你自己完成并自行判断。
        在法律允许的最大范围内，PPP 不对因使用本站或第三方内容产生的任何损失承担责任。
      </p>
      <p>
        运营主体、数据保留期限与管辖地：<strong>待补充</strong>（尚未确定，不作承诺）。
      </p>

      <p style={{ marginTop: 24 }}>
        <strong>本文不是法律意见，正式运营前建议由律师审定。</strong>
      </p>
    </div>
  );
}
