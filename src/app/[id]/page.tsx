import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { query, queryOne } from "@/lib/db";
import { buildSourceImportUriSafe } from "@/lib/source-hash";
import CopyImportButton from "./CopyImportButton";
import { shouldRenderQr } from "./qr-limit";

/**
 * 根路径短链 `/<sourceId>` —— **按请求类型分流**（Kevin 2026-12-08 定案）。
 *
 * 为什么不再是一味 302：真浏览器实测「302 → `ppp://`」被**静默丢弃** ——
 * 地址栏跳到 302 的 Location 属于**无用户手势**的外部协议唤起，Chrome/Safari
 * 一律拦掉（页面停在原处、什么都不发生，用户以为坏了）。协议唤起必须是
 * **用户手势**（点击 `<a href="ppp://…">`）才被允许。
 *
 * 于是：
 *  - **导航请求**（`sec-fetch-mode: navigate` 或 `sec-fetch-dest: document`，
 *    浏览器地址栏/外链点进来就是这两种）→ 200 落地页：源名 + 「在播放器中打开」
 *    （真 `<a>`，靠点击手势唤起）+ 「复制导入地址」+ 本地生成的二维码；
 *  - **其它请求**（curl / 爬虫 / 预览抓取 / `<img src>` 之类）→ `redirect(uri)`：
 *    保持「短链是个跳转」的对外语义，且**没有 HTML 落地页**可被误索引。
 *
 * 落地页是 server component（`force-dynamic`：每次现查现拼，短链必须反映
 * 库里**当前**的地址/哈希/备域）。二维码在**服务端**用 `qrcode` 生成内联 SVG，
 * 不回浏览器、不调任何在线二维码 API（地址本身就不能出站）。
 *
 * 格式门在查库之前，只认 `^[a-z0-9]{8}$`（v1.2 现行形态；v1.1 的 `ppp_` 前缀形态已
 * 随整列回填作废，生产库实测 5/5 行为 8 位）。
 * 门不过 / 查不到 / 非 active / 地址拼不出来一律 **404**（`notFound()` 走
 * `src/app/not-found.tsx`，HTTP 状态真为 404），本路由不产生 500。
 */
export const dynamic = "force-dynamic";

/** 短链**不该**进搜索索引（导入入口，同一源有卡片页 / 清单页可被索引）。 */
export const metadata = {
  robots: { index: false, follow: false },
};

/** 短链路径参数格式门：v1.2 现行形态，8 位无前缀 `[a-z0-9]`。 */
const ID_RE = /^[a-z0-9]{8}$/;

type Params = { params: Promise<{ id: string }> };

type Row = {
  id: number;
  source_id: string;
  name: string;
  url: string;
  sha256: string | null;
  rate: string | null;
  status: string;
};

/** 导航请求 = 浏览器把这次请求当**文档**加载（真用户点链接 / 敲地址栏 / 从外站跳来）。 */
async function isNavigationRequest(): Promise<boolean> {
  const h = await headers();
  return h.get("sec-fetch-mode") === "navigate" || h.get("sec-fetch-dest") === "document";
}

export default async function ShortLinkPage({ params }: Params) {
  const { id } = await params;

  // ① 格式门：不匹配直接 404，**不查库**（挡住 `a`、大写、`%2F` 解出的斜杠、超长串）
  if (typeof id !== "string" || !ID_RE.test(id)) notFound();

  // ② 查库：按库里的 source_id 值原样匹配（不猜格式）
  let row: Row | null;
  try {
    row = await queryOne<Row>(
      "select id, source_id, name, url, sha256, rate, status from sources where source_id = $1",
      [id]
    );
  } catch (err) {
    // 库不可用 / DATABASE_URL 未配置：短链降级 404，绝不 500（与「缺凭据只读降级」同口径）
    console.error("[short-link] sources 查询失败:", err instanceof Error ? err.message : err);
    notFound();
  }

  // ③ 只有 active 源才有短链（pending / archived / 已删 = 404）
  if (!row || row.status !== "active") notFound();

  // ④ 拼当前导入地址（同一函数，卡片 / API / 短链三处同一口径）——
  //    备用域名必须一并带上，否则「短链给的地址」与「卡片上的地址」不一致。
  //    用 Safe 版：镜像再多也不会让短链 500，只退掉尾部拼不进去的那几条。
  const mirrorRows = await query<{ url: string }>(
    "select url from source_mirrors where source_id = $1 and deleted_at is null order by position asc",
    [row.id]
  ).catch(() => [] as Array<{ url: string }>);
  const built = buildSourceImportUriSafe(
    row.url,
    row.sha256,
    row.rate,
    row.source_id,
    mirrorRows.map((m) => m.url)
  );
  if (!built) {
    console.error("[short-link] 导入地址拼接失败（源地址或 id 非法）:", row.source_id);
    notFound();
  }
  const uri = built.uri;

  // ⑤ 非导航请求：保持「短链 = 一次跳转」的语义，不进落地页
  if (!(await isNavigationRequest())) redirect(uri);

  // ⑥ 导航请求：200 落地页。二维码只在小地址渲染（见 qr-limit.ts 的上限理由）
  const showQr = shouldRenderQr(uri);
  const qrSvg = showQr
    ? await QRCode.toString(uri, {
        type: "svg",
        margin: 0,
        errorCorrectionLevel: "M",
        color: { dark: "#0b1220", light: "#ffffff" },
      })
    : null;

  return (
    <div className="shortlink-landing">
      <h1 className="page-title">{row.name}</h1>
      <p className="page-sub">
        PPP 媒体源导入 · <code className="shortlink-landing-id">{row.source_id}</code>
      </p>

      <div className="card shortlink-landing-card">
        <div className="shortlink-landing-actions">
          {/* 必须是真 <a>：ppp:// 唤起要**用户手势**，只有点链接才算（见文件头注释） */}
          <a className="btn btn-primary shortlink-landing-open" href={uri}>
            在播放器中打开
          </a>
          <CopyImportButton uri={uri} />
        </div>

        <p className="shortlink-landing-hint">
          点了没反应？说明这台设备没装支持 <code>ppp://</code> 的播放器 ——
          复制导入地址，在播放器里选「导入」粘贴即可。
        </p>

        <div className="shortlink-landing-uri">
          <code>{uri}</code>
        </div>

        <div className="shortlink-landing-qr">
          {qrSvg ? (
            <>
              <div
                className="shortlink-landing-qr-box"
                role="img"
                aria-label={`「${row.name}」的导入地址二维码`}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <p className="shortlink-landing-note">手机扫码，在支持 PPP 的播放器里打开</p>
            </>
          ) : (
            <p className="shortlink-landing-note">
              地址过长（{uri.length} 字符），生成二维码会密到扫不出，请用「复制导入地址」
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
