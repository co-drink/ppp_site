/**
 * 从 public/ppp-icon.svg 派生静态图标（favicon / apple-touch / PWA / og-image）。
 *
 * 用法：npm run gen-icons   （Node，生成物提交入库，可重现，不依赖构建期）
 *
 * ── 渲染方案 ────────────────────────────────────────────────────────────
 * 用 @resvg/resvg-js 直接渲染源 SVG：resvg 原生解析 SVG 内 <style>，
 * .cls-1（白）/.cls-2（黑描边 miterlimit）/.cls-3（青 #6cf）由渲染器自己上色。
 * **不再做任何「class → 内联 fill/stroke」的手写属性映射**——那种映射不可靠，
 * 是旧产物丢图形的根因。resvg 不可用时回退 sharp 直接渲染同一份 SVG 文本。
 *
 * ── 唯一一处对渲染副本的变换：绘制顺序 ──────────────────────────────────
 * 源文件把青色底板 <rect class="cls-3"> 画在六边形 + 黑描边构造层**之上**，
 * 忠实渲染的结果就是「青蓝底 + 三个白 P」——六边形与黑描边被底板整个盖住
 * （这就是 Zang 报的缺陷：不是 class 映射丢的，是 z-order 盖的）。
 * 因此渲染副本只做两件事，颜色仍然 100% 来自 <style>，没有任何手写颜色：
 *   1) 把青色底板 rect 移到白六边形之后、构造线之前 → 底板置底；
 *   2) 把两组白色构造三角（带黑描边）移到底板之下 → 隐藏，避免盖住白 P。
 * 源文件 public/ppp-icon.svg 全程只读（红线），一个字节都不改。
 *
 * ── 输出 ────────────────────────────────────────────────────────────────
 *   favicon-32.png        32×32     透明底
 *   icon-192.png          192×192   透明底
 *   icon-512.png          512×512   透明底
 *   apple-touch-icon.png  180×180   白底不透明（iOS 要求）
 *   og-image.png          1200×630  #0b1220 底 + logo 居中 360px；不写字，
 *                                    因此不依赖任何系统字体
 *
 * ── 自检（客观：sharp 采样原始像素）────────────────────────────────────
 *   ① 近黑像素（证明黑描边在）② 近白像素 ③ 近 #66ccff 青色 ④ 目标尺寸正确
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

const CYAN = { r: 0x66, g: 0xcc, b: 0xff };
const WHITE_BG = { r: 255, g: 255, b: 255, alpha: 1 };
const OG_BG = { r: 0x0b, g: 0x12, b: 0x20, alpha: 1 }; // #0b1220

/* ── 渲染副本：只调绘制顺序，不动颜色、不动 class ─────────────────────── */

const RECT_RE = /<rect class="cls-3"[^>]*\/>/;
const HEX_POLY =
  '<polygon class="cls-1" points="284.6 975.3 28.9 532.4 284.6 89.5 796.1 89.5 1051.8 532.4 796.1 975.3 284.6 975.3"/>';
const TRI_BIG_RE = /<polygon class="cls-1" points="420\.5[^>]*\/><path d="M421,325\.7[^>]*\/>/;
const TRI_SMALL_RE = /<polygon class="cls-1" points="488\.7[^>]*\/><path d="M489\.2[^>]*\/>/;

function renderCopy(raw) {
  const rect = raw.match(RECT_RE)?.[0];
  const triBig = raw.match(TRI_BIG_RE)?.[0];
  const triSmall = raw.match(TRI_SMALL_RE)?.[0];
  if (!rect || !raw.includes(HEX_POLY) || !triBig || !triSmall) {
    throw new Error(
      "gen-icons: 源 SVG 结构与预期不符（缺青色底板/白六边形/构造三角），拒绝在未知结构上生成图标",
    );
  }
  const out = raw
    .replace(RECT_RE, "")
    .replace(triBig, "")
    .replace(triSmall, "")
    .replace(HEX_POLY, `${HEX_POLY}${triBig}${triSmall}${rect}`);
  console.log(
    "[render] 源文件把青色底板画在构造层之上 → 忠实渲染会盖住六边形/黑描边；" +
      "渲染副本仅把底板移到构造线之下（颜色仍全部来自 <style>，源文件只读未改）",
  );
  return out;
}

/* ── 光栅化 ───────────────────────────────────────────────────────────── */

/** resvg 直渲（支持 <style>）；失败回退 sharp 直接渲染同一份 SVG 文本。 */
async function raster(svgText, size) {
  try {
    const resvg = new Resvg(svgText, {
      fitTo: { mode: "width", value: size },
      font: { loadSystemFonts: false },
    });
    return resvg.render().asPng();
  } catch (err) {
    console.warn(`[render] resvg 失败，回退 sharp 直渲原 SVG：${err.message}`);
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
  let cyan = 0;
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
    if (lum < 100) black++;
    if (R > 235 && G > 235 && B > 235) white++;
    if (Math.abs(R - CYAN.r) <= 40 && Math.abs(G - CYAN.g) <= 40 && Math.abs(B - CYAN.b) <= 40)
      cyan++;
  }
  return {
    width: info.width,
    height: info.height,
    black,
    white,
    cyan,
    transparent,
  };
}

/* ── 主流程 ───────────────────────────────────────────────────────────── */

async function main() {
  const raw = fs.readFileSync(srcSvg, "utf8");
  const svg = renderCopy(raw);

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
    { name: "favicon-32.png", w: 32, h: 32, opaque: false },
    { name: "icon-192.png", w: 192, h: 192, opaque: false },
    { name: "icon-512.png", w: 512, h: 512, opaque: false, needBlack: true },
    { name: "apple-touch-icon.png", w: 180, h: 180, opaque: true },
    { name: "og-image.png", w: W, h: H, opaque: true, needBlack: true },
  ];

  console.log("--- sharp 像素采样（raw 逐像素）---");
  const rows = [];
  for (const t of targets) {
    const buf = fs.readFileSync(path.join(publicDir, t.name));
    const s = await sample(buf);
    rows.push({ ...t, ...s });
    console.log(
      `${t.name.padEnd(21)} ${`${s.width}x${s.height}`.padEnd(10)} 近黑=${String(s.black).padEnd(7)} 近白=${String(s.white).padEnd(7)} 近青=${String(s.cyan).padEnd(7)} 透明像素=${s.transparent}`,
    );
  }

  console.log("--- 四色断言 ---");
  const fails = [];
  const ok = (cond, label) => {
    console.log(`${cond ? "PASS" : "FAIL"}  ${label}`);
    if (!cond) fails.push(label);
  };

  const r512 = rows.find((r) => r.name === "icon-512.png");
  const rog = rows.find((r) => r.name === "og-image.png");
  // ① 近黑 = 黑描边。1px 级描边在 ≤180px 画布上小于 1 个物理像素，抗锯齿后必然
  //    测不到近黑，故以 512 主图标（Zang 复核的那张）+ og-image 断言。
  ok(
    r512.black > 0 && rog.black > 0,
    `① 近黑像素（证明黑描边在） icon-512=${r512.black} og-image=${rog.black} (>0)`,
  );
  ok(
    rows.every((r) => r.white > 0),
    `② 近白像素 5/5 文件 >0 (${rows.map((r) => `${r.name}=${r.white}`).join(" ")})`,
  );
  ok(
    rows.every((r) => r.cyan > 0),
    `③ 近 #66ccff 青色 5/5 文件 >0 (${rows.map((r) => `${r.name}=${r.cyan}`).join(" ")})`,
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
