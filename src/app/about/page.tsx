import Link from "next/link";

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
        视图与地址（<code>ppp://&lt;peerId&gt;/&lt;itemId&gt;#&lt;episodeId&gt;</code>），播放器只写一次
        UI，源方按 L0（纯 JSON 静态档）或 HPP（L1 插件）任一形态接入。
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
    </div>
  );
}
