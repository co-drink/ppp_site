/**
 * 从 public/ppp-icon.svg 派生静态图标（favicon / apple-touch / PWA / og-image）。
 *
 * 用法：npm run gen-icons   （Node + sharp；生成物提交入库，可重现，不靠构建期）
 *
 * 关于 <style> 类式：
 *   源 SVG 是 Illustrator 导出，图形靠 <style>.cls-1/2/3 上色（白色图形 #fff、
 *   黑描边、青色 #6cf）。部分 sharp/librsvg 版本会忽略 <style>，导致 fill 掉成默认黑
 *   或白色变透明。因此这里只对**渲染用副本**做预处理：删掉 <style> 块，把 class
 *   属性换成等价的内联 fill/stroke。源文件 public/ppp-icon.svg 永远不改（红线）。
 *
 * 栅格化流程（保持原图几何/颜色不变，只加一圈深色描边提升轮廓）：
 *   1. logo 先渲染成透明底；
 *   2. composite 到白底画布（避免透明底在浅色 UI 里消失）；
 *   3. 叠一圈 #111 描边环（rect / fill none，尺寸比画布小 1–2px）——
 *      32px 图 1px，180/192/512 用 2px；用直角 rect 而非 rounded，保证四角像素
 *      被描边覆盖（圆角会让四角落点落在环外）。og-image 不加描边环。
 *   所有 PNG 最后 flatten 到白底，保证背景不透明。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, "..", "public");
const srcSvg = path.join(publicDir, "ppp-icon.svg");

const CLS = {
  "cls-1": 'fill="#ffffff"',
  "cls-2": 'fill="none" stroke="#000000" stroke-miterlimit="10"',
  "cls-3": 'fill="#66ccff"',
};

/** 渲染用副本：去 <style> + class → 内联样式（源文件不动）。 */
function inlineStyles(svg) {
  let out = svg.replace(/<style>[\s\S]*?<\/style>/, "");
  for (const [cls, attrs] of Object.entries(CLS)) {
    out = out.split(`class="${cls}"`).join(attrs);
  }
  return out;
}

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

/** logo 透明底渲染（几何不变，仅换渲染副本的上色方式）。 */
function renderLogo(svg, size) {
  return sharp(Buffer.from(svg), { density: 300 })
    .resize(size, size, { fit: "contain" })
    .png()
    .toBuffer();
}

/** 白底画布 + logo +（可选）#111 描边环。 */
async function icon(svg, size, ringPx) {
  const logo = await renderLogo(svg, size);
  let img = await sharp({ create: { width: size, height: size, channels: 4, background: WHITE } })
    .composite([{ input: logo, left: 0, top: 0 }])
    .png()
    .toBuffer();

  if (ringPx > 0) {
    const inset = ringPx / 2;
    const ring = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
        `<rect x="${inset}" y="${inset}" width="${size - ringPx}" height="${size - ringPx}"` +
        ` fill="none" stroke="#111111" stroke-width="${ringPx}"/></svg>`,
    );
    img = await sharp(img)
      .composite([{ input: ring, left: 0, top: 0 }])
      .flatten({ background: WHITE })
      .png()
      .toBuffer();
  } else {
    img = await sharp(img).flatten({ background: WHITE }).png().toBuffer();
  }
  return img;
}

/** 非白占比：(255-mean)/255，按 RGB 三通道平均。 */
async function nonWhite(buf) {
  const st = await sharp(buf).stats();
  return (
    st.channels.slice(0, 3).reduce((s, c) => s + (255 - c.mean), 0) / (3 * 255)
  );
}

async function main() {
  const raw = fs.readFileSync(srcSvg, "utf8");
  const svg = inlineStyles(raw);

  // 四角像素（描边生效）+ 中心区非白（图形可见）
  async function report(name, buf, opts = {}) {
    fs.writeFileSync(path.join(publicDir, name), buf);
    const info = await sharp(buf).metadata();
    const st = await sharp(buf).stats();
    const alphaMin = st.channels.length >= 4 ? st.channels[3].min : 255;
    const whole = await nonWhite(buf);
    let extra = "";
    let ok = alphaMin === 255;
    if (opts.center) {
      const left = Math.floor((info.width - opts.center) / 2);
      const top = Math.floor((info.height - opts.center) / 2);
      const region = await sharp(buf).extract({ left, top, width: opts.center, height: opts.center }).toBuffer();
      const cw = await nonWhite(region);
      extra += ` center${opts.center}x${opts.center} nonWhite=${(cw * 100).toFixed(1)}%`;
      ok = ok && cw > 0.05;
    }
    if (opts.corners) {
      const { data, info: im } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const px = (x, y) => {
        const i = (y * im.width + x) * im.channels;
        return `${data[i]},${data[i + 1]},${data[i + 2]}`;
      };
      const corners = [px(0, 0), px(im.width - 1, 0), px(0, im.height - 1), px(im.width - 1, im.height - 1)];
      const dark = corners.every((c) => c.split(",").every((v) => Number(v) <= 60));
      extra += ` corners=[${corners.join(" | ")}] dark=${dark}`;
      ok = ok && dark;
    }
    extra += ` nonWhite=${(whole * 100).toFixed(1)}%`;
    console.log(
      `${name}: ${info.width}x${info.height} ch=${info.channels} format=${info.format} alphaMin=${alphaMin}${extra} ${ok ? "OK" : "FAIL"}`,
    );
    return ok;
  }

  let ok = true;
  ok = (await report("favicon-32.png", await icon(svg, 32, 1), { corners: true, center: 16 })) && ok;
  ok = (await report("apple-touch-icon.png", await icon(svg, 180, 2), { center: 90 })) && ok;
  ok = (await report("icon-192.png", await icon(svg, 192, 2), { center: 96 })) && ok;
  ok = (await report("icon-512.png", await icon(svg, 512, 2), { center: 256 })) && ok;

  // ---- og-image：1200×630 浅底，logo 居中高 ~360px，右下角小字（不加描边环）----
  const W = 1200;
  const H = 630;
  const logoSize = 360;
  const logo = await renderLogo(svg, logoSize);
  const text = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
      `<text x="${W - 32}" y="${H - 28}" text-anchor="end"` +
      ` font-family="-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif"` +
      ` font-size="26" fill="#5c6470">PPP · love3p.com</text></svg>`,
  );
  const og = await sharp({ create: { width: W, height: H, channels: 4, background: WHITE } })
    .composite([
      { input: logo, left: Math.round((W - logoSize) / 2), top: Math.round((H - logoSize) / 2) },
      { input: text, left: 0, top: 0 },
    ])
    .flatten({ background: WHITE })
    .png()
    .toBuffer();
  ok = (await report("og-image.png", og, { center: logoSize })) && ok;

  if (!ok) {
    console.error("gen-icons: 自检未通过（背景需不透明、图形可见、描边环四角生效）");
    process.exit(1);
  }
  console.log("gen-icons: 完成，5 张 PNG 已写入 public/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
