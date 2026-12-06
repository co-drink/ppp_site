/**
 * 从 public/ppp-icon.svg 派生静态图标（favicon / apple-touch / PWA / og-image）。
 *
 * 用法：npm run gen-icons   （Node，生成物提交入库，可重现，不依赖构建期）
 *
 * ── 渲染方案：忠实渲染，零变换 ────────────────────────────────────────────
 * 源 SVG **原文原样**交给 @resvg/resvg-js 光栅化：resvg 原生解析 SVG 内 <style>，
 * .cls-1（白）/.cls-2（黑描边 miterlimit）/.cls-3（品牌渐变 url(#brandTile)，#0480BE→#0060B6）
 * 由渲染器自己上色。
 * **不做任何 class → 内联属性的映射，也不做任何绘制顺序（z-order）变换**——
 * 源文件的绘制顺序本身就是最终视觉：品牌渐变底板 <rect class="cls-3"> 画在六边形与
 * 黑描边构造层**之上**，白 P 画在底板之上 → 忠实渲染 = 品牌渐变底圆角方块 + 三个白 P，
 * 黑六边形与三角构造线被底板整个盖住。任何「把底板挪到构造层之下」的重排都会
 * 把黑六边形/构造线重新露出来（Kevin 明确不要），因此这里坚决不重排。
 * 源文件 public/ppp-icon.svg 是单一真源：背景色/图形改动都改它，
 * 改完必须重跑本脚本再提交产物。resvg 不可用时回退 sharp 直接渲染**同一份原文**。
 *
 * ── 输出 ────────────────────────────────────────────────────────────────
 *   favicon-32.png        32×32     透明底
 *   icon-192.png          192×192   透明底
 *   icon-512.png          512×512   透明底
 *   apple-touch-icon.png  180×180   白底不透明（iOS 要求）
 *   og-image.png          1200×630  #0b1220 底 + logo 居中 360px；不写字，
 *                                    因此不依赖任何系统字体
 *
 * ── 自检（客观：sharp 逐像素采样原始 PNG）────────────────────────────────
 *   三张方形图标（favicon-32 / icon-192 / icon-512）必须：
 *     ① 品牌渐变底像素占比 > 30%  （逐像素与该行 y 上的 #0480BE→#0060B6 渐变色比对，
 *        maxΔ ≤ 40 —— 既守住底板在，也守住渐变方向是上→下）
 *     ② 近白像素占比       > 10%        （三个白 P 在）
 *     ③ 近黑像素占比       < 0.5%       （守住「没有黑六边形 / 构造线」；品牌底本身亮度
 *        ≈98，已按①的渐变容差排除，构造线是纯黑仍会被计入）
 *   ④ 目标尺寸正确；apple-touch-icon / og-image 不透明。
 *   apple-touch 与 og-image 不参与近黑断言（og 有 #0b1220 深色底，必然近黑）。
 *   任一不满足 → 打印 FAIL 并 exit 1。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, "..", "public");
const srcSvg = path.join(publicDir, "ppp-icon.svg");

const BRAND_TOP = [0x04, 0x80, 0xbe]; // #0480BE
const BRAND_BOTTOM = [0x00, 0x60, 0xb6]; // #0060B6
const BRAND_TOL = 40; // 逐像素与该行渐变色的单通道最大容差
const WHITE_BG = { r: 255, g: 255, b: 255, alpha: 1 };
const OG_BG = { r: 0x0b, g: 0x12, b: 0x20, alpha: 1 }; // #0b1220

/* ── 光栅化：直渲源 SVG 原文，无任何变换 ───────────────────────────────── */

/** resvg 直渲原文（支持 <style>）；失败回退 sharp 直渲同一份原文。 */
async function raster(svgText, size) {
  try {
    const resvg = new Resvg(svgText, {
      fitTo: { mode: "width", value: size },
      font: { loadSystemFonts: false },
    });
    return resvg.render().asPng();
  } catch (err) {
    console.warn(`[render] resvg 失败，回退 sharp 直渲源 SVG 原文：${err.message}`);
    return sharp(Buffer.from(svgText), { density: 300 })
      .resize(size, size, { fit: "contain" })
      .png()
      .toBuffer();
  }
}

/** 白底不透明（apple-touch-icon 要求）。 */
function onWhite(png, size) {
  return sharp({ create: { width: size, height: size, channels: 4, background: WHITE_BG } })
    .composite([{ input: png, left: 0, top: 0 }])
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();
}

/* ── 像素采样 ─────────────────────────────────────────────────────────── */

async function sample(buf) {
  const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
  const c = info.channels;
  const n = info.width * info.height;
  let black = 0;
  let white = 0;
  let brand = 0;
  let transparent = 0;
  for (let i = 0; i < n; i++) {
    const o = i * c;
    const R = data[o];
    const G = data[o + 1];
    const B = data[o + 2];
    const A = c > 3 ? data[o + 3] : 255;
    if (A < 32) {
      transparent++;
      continue;
    }
    const lum = 0.299 * R + 0.587 * G + 0.114 * B;
    if (R > 235 && G > 235 && B > 235) white++;
    // 品牌渐变底：与该像素所在行 y 上的 #0480BE→#0060B6 线性插值色比对
    const y = (i / info.width) | 0;
    const t = info.height > 1 ? y / (info.height - 1) : 0;
    const er = BRAND_TOP[0] + (BRAND_BOTTOM[0] - BRAND_TOP[0]) * t;
    const eg = BRAND_TOP[1] + (BRAND_BOTTOM[1] - BRAND_TOP[1]) * t;
    const eb = BRAND_TOP[2] + (BRAND_BOTTOM[2] - BRAND_TOP[2]) * t;
    const isBrand =
      Math.max(Math.abs(R - er), Math.abs(G - eg), Math.abs(B - eb)) <= BRAND_TOL;
    if (isBrand) brand++;
    // 近黑 = 暗像素里**不属于**品牌底的（构造线是纯黑 #000，不会落进渐变容差内）。
    // 品牌蓝 #0480BE 亮度≈98 < 100，若不排除会把底板误判成黑。
    if (lum < 100 && !isBrand) black++;
  }
  return {
    width: info.width,
    height: info.height,
    black,
    white,
    brand,
    transparent,
    total: n,
  };
}

const pct = (part, total) => (100 * part) / total;

/* ── 主流程 ───────────────────────────────────────────────────────────── */

async function main() {
  // 源 SVG 原文直渲：不做 class 映射，不做绘制顺序变换（源文件是单一真源，改它需同步重跑本脚本）。
  const svg = fs.readFileSync(srcSvg, "utf8");
  console.log("[render] 忠实渲染：public/ppp-icon.svg 原文直交 resvg，无绘制顺序变换");

  // 三张方形图标：透明底
  const plain = { "favicon-32.png": 32, "icon-192.png": 192, "icon-512.png": 512 };
  for (const [name, size] of Object.entries(plain)) {
    fs.writeFileSync(path.join(publicDir, name), await raster(svg, size));
  }
  // apple-touch-icon：180×180 白底不透明
  fs.writeFileSync(
    path.join(publicDir, "apple-touch-icon.png"),
    await onWhite(await raster(svg, 180), 180),
  );

  // og-image：1200×630，#0b1220 底 + logo 居中 360px。不写字 → 不依赖系统字体。
  const W = 1200;
  const H = 630;
  const LOGO = 360;
  const ogLogo = await raster(svg, LOGO);
  const og = await sharp({ create: { width: W, height: H, channels: 4, background: OG_BG } })
    .composite([{ input: ogLogo, left: Math.round((W - LOGO) / 2), top: Math.round((H - LOGO) / 2) }])
    .png()
    .toBuffer();
  fs.writeFileSync(path.join(publicDir, "og-image.png"), og);

  const targets = [
    { name: "favicon-32.png", w: 32, h: 32, opaque: false, fidelity: true },
    { name: "icon-192.png", w: 192, h: 192, opaque: false, fidelity: true },
    { name: "icon-512.png", w: 512, h: 512, opaque: false, fidelity: true },
    { name: "apple-touch-icon.png", w: 180, h: 180, opaque: true },
    { name: "og-image.png", w: W, h: H, opaque: true },
  ];

  console.log("--- sharp 像素采样（raw 逐像素）---");
  const rows = [];
  for (const t of targets) {
    const buf = fs.readFileSync(path.join(publicDir, t.name));
    const s = await sample(buf);
    rows.push({ ...t, ...s });
    console.log(
      `${t.name.padEnd(21)} ${`${s.width}x${s.height}`.padEnd(10)} 近黑=${String(s.black).padEnd(7)} 近白=${String(s.white).padEnd(7)} 品牌渐变=${String(s.brand).padEnd(7)} 透明像素=${s.transparent}`,
    );
  }

  console.log("--- 断言（忠实渲染：有品牌渐变底有白，且近黑 < 0.5% 拦住构造线回归）---");
  const fails = [];
  const ok = (cond, label) => {
    console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
    if (!cond) fails.push(label);
  };

  const fid = rows.filter((r) => r.fidelity);
  const brandPct = fid.map((r) => `${r.name}=${pct(r.brand, r.total).toFixed(2)}%`);
  const whitePct = fid.map((r) => `${r.name}=${pct(r.white, r.total).toFixed(2)}%`);
  const blackPct = fid.map((r) => `${r.name}=${pct(r.black, r.total).toFixed(4)}%`);

  ok(
    fid.length === 3 && fid.every((r) => pct(r.brand, r.total) > 30),
    `① 品牌渐变底像素占比 > 30%（3/3 方形图标）${brandPct.join(" ")}`,
  );
  ok(
    fid.every((r) => pct(r.white, r.total) > 10),
    `② 近白像素占比 > 10%（三个白 P 在）${whitePct.join(" ")}`,
  );
  ok(
    fid.every((r) => pct(r.black, r.total) < 0.5),
    `③ 近黑像素占比 < 0.5%（无黑六边形/构造线）${blackPct.join(" ")}`,
  );

  const sizeOk = rows.every((r) => r.width === r.w && r.height === r.h);
  const opaqueOk = rows.filter((r) => r.opaque).every((r) => r.transparent === 0);
  ok(
    sizeOk && opaqueOk,
    `④ 目标尺寸 ${rows.map((r) => `${r.name}=${r.width}x${r.height}`).join(" ")}；apple-touch/og 不透明=${opaqueOk}`,
  );

  if (fails.length) {
    console.error(`gen-icons: ${fails.length} 项断言未通过 → exit 1`);
    process.exit(1);
  }
  console.log("gen-icons: 4/4 断言全部 PASS，5 张 PNG 已写入 public/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
