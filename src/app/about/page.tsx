import Link from "next/link";
import { buildImportUri } from "@/lib/ppp-uri";

export const metadata = { title: "关于" };

// 纯静态文本，不依赖数据库。
export default function AboutPage() {
  return (
    <div>
      <div className="about-head">
        <img src="/ppp-icon.svg" alt="PPP" width={64} height={64} className="about-logo" />
        <div>
          <h1 className="page-title">关于 PPP</h1>
          <p className="about-tagline">
            一句话：PPP 把不同内容源收敛成同一套视图与地址，播放器只写一次 UI。
          </p>
        </div>
      </div>
      <p>
        PPP（Player-side Presentation Protocol）是播放器侧的归一化协议：把不同内容源收敛成同一套
        视图与地址（源地址 <code>ppp://i/&lt;host&gt;/&lt;path&gt;</code> 即 https 去掉 scheme 加 <code>i/</code> 前缀，条目另有内部 URN），
        播放器只写一次 UI，源方按 L0（纯 JSON 静态档）或 HPP（L1 插件）任一形态接入。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>两个已上线源的示例地址</h2>
      <ul>
        <li>
          <strong>ppp_fanmingming</strong>（PPP L0 · 直播）：
          <br />
          <code>https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json</code>
        </li>
        <li style={{ marginTop: 10 }}>
          <strong>ppp_bilibili</strong>（HPP · 点播）：
          <br />
          <code>https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json</code>
        </li>
      </ul>

      <p style={{ marginTop: 18 }}>
        完整清单见 <Link href="/?tab=sources">已服务的接口</Link>，协议条款见{" "}
        <Link href="/spec">/spec</Link>，想接入请走 <Link href="/submit">提交新源</Link>。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>在播放器中打开：ppp://i/ 导入深链</h2>
      <p>
        导入深链与 https 是同一个地址：https 去掉 scheme、加上 <code>i/</code> 保留前缀，
        即 <code>ppp://i/&lt;host&gt;[:port]/&lt;path&gt;[?query]</code> ≡
        <code>https://&lt;host&gt;[:port]/&lt;path&gt;[?query]</code>。列表与详情页给出的主链接
        就是这样的深链，点「导入本地播放器中」即可（若浏览器未注册 ppp:// 处理器，链接会同时复制到剪贴板）。上面两个源对应：
      </p>
      <p>
        <code data-testid="ppp-deeplink">
          {buildImportUri("https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json")}
        </code>
        <br />
        <code>{buildImportUri("https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json")}</code>
      </p>
      <ul>
        <li>https 去掉 scheme、加 <code>i/</code> 前缀，路径、<code>@版本</code> 与 query 原样保留；没有额外参数。</li>
        <li>
          APP 打开后走「发现与导入流程」：先拉清单、展示源信息与风险等级，
          <strong>经你确认后才导入</strong>；不会直接当播放地址开始播放。
        </li>
        <li>原 https 订阅地址仍以小字保留在每张卡片上，便于追溯与手动接入。</li>
      </ul>
    </div>
  );
}
