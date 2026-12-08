/**
 * 落地页二维码的**阈值判定**（纯函数、零依赖）——单独成文件是为了能脱离
 * Next/React 直接跑断言（`src/app/[id]/` 下唯一允许的业务逻辑）。
 *
 * 为什么有上限：二维码容量随版本指数增长，v40 / 纠错 M 的**字节模式上限是 2331 字节**；
 * 但真正的问题是**扫码可用性** —— 地址越长，码元越密，屏幕上的模块接近 1 像素，
 * 手机摄像头在 390px 屏上几乎扫不出来。800 以内码元仍粗（约 2–4px/模块，按 220px 展示），
 * 超过就退化成「地址过长，请用复制」——宁可不给，也不给一个扫不出的码。
 */
export const QR_MAX_CHARS = 800;

/** 只有非空且不超上限的地址才渲染二维码；超过走「地址过长，请用复制」文案。 */
export function shouldRenderQr(uri: string): boolean {
  return typeof uri === "string" && uri.length > 0 && uri.length <= QR_MAX_CHARS;
}
