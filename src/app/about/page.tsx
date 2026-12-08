import Link from "next/link";
import { buildImportUri } from "@/lib/ppp-uri";
import SubmitTrigger from "@/components/SubmitTrigger";

export const metadata = { title: "关于" };

// 纯静态文本，不依赖数据库。
export default function AboutPage() {
  return (
    <div>
      <div className="about-head">
        {/* logo 用源件 public/ppp-icon.svg（单一真源）；尺寸/圆角由 .about-logo 定 */}
        <img src="/ppp-icon.svg" alt="PPP" className="about-logo" />
        <div>
          <h1 className="page-title">关于 PPP</h1>
          <p className="about-tagline">
            一句话：PPP 把不同内容源收敛成同一套视图与地址，播放器只写一次 UI。
          </p>
        </div>
      </div>
      <p>
        PPP（Pluggable Payload Protocol / 可插拔载荷协议）是一种将媒体内容解耦为「可插拔载荷」的中立传输标准：
        内容源一律作为<strong>外部载荷</strong>由你自主装载至播放器，播放器再把它们收敛成同一套视图与地址
        （源与条目都是 <code>ppp://</code> 深链，v1.0 字母表里每个字母同时编码评级与形态），
        播放器只写一次 UI，源方按 L0（纯 JSON 静态档）或 HPP（L1 插件）任一形态接入。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>示例媒体源原始地址</h2>
      <ul>
        <li>
          <strong>ppp_fanmingming</strong>（PPP L0 · 直播）：
          <br />
          <code>https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json</code>
        </li>
        <li style={{ marginTop: 10 }}>
          <strong>ppp_bili_kn</strong>（HPP · 点播）：
          <br />
          <code>https://cdn.jsdelivr.net/gh/co-drink/ppp_bili_kn@main/manifest.json</code>
        </li>
        <li style={{ marginTop: 10 }}>
          <strong>ppp_src</strong>（多源清单示例）：
          <br />
          <code>https://cdn.jsdelivr.net/gh/co-drink/ppp_src@main/bilibili.json</code>
        </li>
      </ul>

      <p style={{ marginTop: 18 }}>
        完整清单见 <Link href="/">社区媒体源</Link>，协议条款见{" "}
        <Link href="/spec">/spec</Link>，想接入请走 <SubmitTrigger mode="source">提交新源</SubmitTrigger>（打开提交模态）。
      </p>

      <h2 style={{ fontSize: 18, marginTop: 24 }}>在播放器中打开：ppp:// 导入深链</h2>
      <p>
        导入深链是 <code>ppp://&lt;导入字母&gt;?src=&lt;百分号编码的 https 地址&gt;[&amp;sha256=…][&amp;id=…]</code>
        （<code>id</code> 是源登记侧分配的稳定标识，v1.1 新增；播放器按它判断本地已导入 → 更新、未导入 → 新增）。
        字母同时编码评级与形态：未分级 c→d、G g→h、PG k→l、PG-13 o→p、R s→t、NC-17 w→x
        （宽 → 严两个子级，按媒体源原始地址 sha256 取模 2 确定性选出，同一源永远同一个字母）。
        裸地址 <code>ppp://&lt;peer&gt;/&lt;item&gt;</code> 与旧的 <code>ppp://i/…</code> 已废除。列表与详情页给出的主链接
        就是这样的深链，点「导入本地播放器中」即可（若浏览器未注册 ppp:// 处理器，链接会同时复制到剪贴板）。上面的示例对应：
      </p>
      {/* 示例深链：这里演示的是**协议形态**（源在协议仓库里，未在本站登记），
          故不挂 `sha256` 也不挂 `id` —— `id` 只能来自源登记侧（v1.1 §3.2：MUST NOT 编造 / 派生）。 */}
      <p>
        <code data-testid="ppp-deeplink">
          {buildImportUri("https://cdn.jsdelivr.net/gh/co-drink/ppp_bili_kn@main/manifest.json")}
        </code>
        <br />
        <code>{buildImportUri("https://cdn.jsdelivr.net/gh/co-drink/ppp_fanmingming@main/dist/tv.json")}</code>
        <br />
        <code>{buildImportUri("https://cdn.jsdelivr.net/gh/co-drink/ppp_src@main/bilibili.json")}</code>
      </p>
      <ul>
        <li>
          导入字母按评级取值，子字母由 sha256 取模 2 决定；<code>src</code> 是完整的 https
          媒体源原始地址，原样保留 query。
        </li>
        <li>
          APP 打开后走「发现与导入流程」：先拉清单、展示源信息与风险等级，
          <strong>经你确认后才导入</strong>；不会直接当播放地址开始播放。
        </li>
        <li>原 https 媒体源原始地址仍以小字保留在每张卡片上，便于追溯与手动接入。</li>
      </ul>
    </div>
  );
}
