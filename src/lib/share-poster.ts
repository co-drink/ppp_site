import QRCode from "qrcode";
import { QR_MAX_CHARS } from "@/app/[id]/qr-limit";
import { compactImportUri, SHARE_URI_MAX } from "@/lib/ppp-uri";

export type PosterQrTarget = {
  /** 要编码的内容（导入地址的「512 显示态」或短链）。 */
  text: string;
  /** 被丢弃的备用域名（`m=`）条数；> 0 必须在提示文案里告知用户。 */
  droppedMirrors: number;
  /** 编码形态：full（原样）/ compact（丢过 m 或仍超 512 但无 m 可删）/ short（退回短链）。 */
  mode: "full" | "compact" | "short";
};

export function posterQrTarget(importUri: string, shortUrl: string): PosterQrTarget {
  // 512 显示态：从尾部丢 m= 直到 ≤ 512（m 不进 addressIdentity，丢弃不改身份）。
  const compact = compactImportUri(importUri);
  if (compact.uri.length > QR_MAX_CHARS) {
    return { text: shortUrl, droppedMirrors: compact.droppedMirrors, mode: "short" };
  }
  // compact：droppedMirrors > 0，或原串超 512 但因无 m 可删而没压到 512 以下；否则 full。
  const mode: "full" | "compact" = compact.droppedMirrors > 0 || importUri.length > SHARE_URI_MAX ? "compact" : "full";
  return { text: compact.uri, droppedMirrors: compact.droppedMirrors, mode };
}

export type SharePosterInput = {
  name: string;
  intro: string;
  shortUrl: string;
  importUri: string;
  mature: boolean;
  items: number | null;
  dailyNew: number | null;
};

const FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif';

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

// 中文按字符逐字累加折行（不靠空格分词）；宽度不够就加省略号。
function wrapChars(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines: string[] = [];
  let line = "";
  let lineWidth = 0;
  for (const ch of text) {
    const w = ctx.measureText(ch).width;
    if (line && lineWidth + w > maxWidth) {
      lines.push(line);
      if (lines.length === maxLines) {
        // 最后一行要加省略号：把末尾字符换成 …
        const chars = Array.from(line);
        chars[chars.length - 1] = "…";
        lines[maxLines - 1] = chars.join("");
        return lines;
      }
      line = ch;
      lineWidth = w;
    } else {
      line += ch;
      lineWidth += w;
    }
  }
  if (line) {
    if (lines.length === maxLines) {
      const chars = Array.from(line);
      chars[chars.length - 1] = "…";
      lines[maxLines - 1] = chars.join("");
    } else {
      lines.push(line);
    }
  }
  return lines;
}

function drawImageSafe(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  try {
    ctx.drawImage(img, x, y, w, h);
    return true;
  } catch {
    return false;
  }
}

function loadLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = "/ppp-icon.svg";
    } catch {
      resolve(null);
    }
  });
}

function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

export async function renderSharePoster(input: SharePosterInput): Promise<string> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 2d context unavailable");

  // 背景渐变
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0b1220");
  bg.addColorStop(1, "#16233b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 右上角装饰波纹（低透明度蓝色同心弧）
  ctx.save();
  ctx.strokeStyle = "rgba(59, 130, 246, 0.09)";
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.lineWidth = 18;
    ctx.arc(W - 80, 80, 160 + i * 90, Math.PI * 0.5, Math.PI * 1.1);
    ctx.stroke();
  }
  ctx.restore();

  // 顶部行
  const padX = 64;
  let topY = 78;
  const logo = await loadLogo();
  if (logo) {
    const ok = drawImageSafe(ctx, logo, padX, topY - 18, 36, 36);
    if (ok) topY += 0;
  }
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.font = `500 30px ${FONT_STACK}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("PPP · 可插拔载荷协议", padX + (logo ? 52 : 0), topY);
  ctx.textAlign = "right";
  ctx.fillText("love3p.com", W - padX, topY);
  ctx.textAlign = "left";

  // 成人徽标
  let cursorY = topY + 60;
  if (input.mature) {
    const badgeText = "仅限成人";
    ctx.font = `600 26px ${FONT_STACK}`;
    const badgeW = ctx.measureText(badgeText).width + 36;
    const badgeH = 46;
    const badgeX = padX;
    const badgeY = cursorY;
    ctx.fillStyle = "#d97706";
    roundRectPath(ctx, badgeX, badgeY, badgeW, badgeH, badgeH / 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(badgeText, badgeX + 18, badgeY + badgeH / 2 + 1);
    cursorY += badgeH + 20;
  }

  // 标题（最多 2 行）
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 64px ${FONT_STACK}`;
  ctx.textBaseline = "top";
  const titleLines = wrapChars(ctx, input.name, W - padX * 2, 2);
  for (const line of titleLines) {
    ctx.fillText(line, padX, cursorY);
    cursorY += 78;
  }
  cursorY += 8;

  // intro（最多 3 行）
  if (input.intro) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.font = `400 34px ${FONT_STACK}`;
    const introLines = wrapChars(ctx, input.intro, W - padX * 2, 3);
    for (const line of introLines) {
      ctx.fillText(line, padX, cursorY);
      cursorY += 46;
    }
    cursorY += 14;
  }

  // 统计行
  const statParts: string[] = [];
  if (input.items !== null) {
    statParts.push(`${input.items.toLocaleString("en-US")} 条内容`);
  }
  if (input.dailyNew !== null) {
    statParts.push(`每日 +${input.dailyNew}`);
  }
  if (statParts.length > 0) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    ctx.font = `500 32px ${FONT_STACK}`;
    ctx.fillText(statParts.join(" · "), padX, cursorY);
    cursorY += 46;
  }

  // 二维码
  const qrTarget = posterQrTarget(input.importUri, input.shortUrl);
  const qrDataUrl = await QRCode.toDataURL(qrTarget.text, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 360,
    color: { dark: "#0b1220", light: "#ffffff" },
  });

  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("QR image load failed"));
    img.src = qrDataUrl;
  });

  const boxSize = 400;
  const boxX = (W - boxSize) / 2;
  const boxY = H - 616;
  const boxBottom = boxY + boxSize;
  ctx.fillStyle = "#ffffff";
  roundRectPath(ctx, boxX, boxY, boxSize, boxSize, 28);
  ctx.fill();

  const qrSize = boxSize - 48;
  const qrX = boxX + 24;
  const qrY = boxY + 24;
  ctx.imageSmoothingEnabled = false;
  if (!drawImageSafe(ctx, qrImg, qrX, qrY, qrSize, qrSize)) {
    throw new Error("QR draw failed");
  }

  // 二维码下方说明（四分支；hint 可能较长：降档 + 允许多一行，不溢出画布）
  let hint: string;
  if (qrTarget.mode === "short") {
    hint = "扫码打开，点「在播放器中打开」";
  } else if (qrTarget.droppedMirrors > 0) {
    hint = `扫码导入到 PPP 播放器（已省略 ${qrTarget.droppedMirrors} 个备用域名）`;
  } else {
    hint = "扫码导入到 PPP 播放器";
  }
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const hintMaxWidth = W - padX * 2;
  ctx.font = `500 30px ${FONT_STACK}`;
  let hintLines = wrapChars(ctx, hint, hintMaxWidth, 2);
  if (hintLines.some((line) => ctx.measureText(line).width > hintMaxWidth)) {
    // 降一档（30 → 24）仍放不下才允许多一行；保持居中，不得溢出画布。
    ctx.font = `500 24px ${FONT_STACK}`;
    hintLines = wrapChars(ctx, hint, hintMaxWidth, 2);
  }
  const hintLineHeight = 40;
  const hintLastY = H - 150;
  const hintFirstY =
    hintLines.length > 1 ? hintLastY - hintLineHeight : hintLastY;
  // 呼吸空间自证：boxBottom(1134) 与 hint 首行(≥1160) 至少差 26。
  if (boxBottom + 26 > hintFirstY) {
    throw new Error("poster layout overflow: hint collides with QR box");
  }
  let hintY = hintFirstY;
  for (const line of hintLines) {
    ctx.fillText(line, W / 2, hintY);
    hintY += hintLineHeight;
  }

  // 短链行（y 由 H 派生，独立于 hint 行，不共用同一个 y）
  ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
  ctx.font = `400 28px ${FONT_STACK}`;
  ctx.fillText(stripProtocol(input.shortUrl), W / 2, H - 102);

  // 底部小字
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.font = `400 26px ${FONT_STACK}`;
  ctx.fillText("一个链接，把媒体源装进播放器", W / 2, H - 60);

  return canvas.toDataURL("image/png");
}
