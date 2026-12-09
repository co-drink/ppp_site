"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import { copyText } from "@/lib/clipboard";
import { useToast } from "@/components/Toast";

/**
 * 卡片「分享」按钮（Kevin 2026-12-09：放在「导入或更新到播放器」右侧，视觉不要强烈）。
 *
 * 一次点击做一件事：把**一句话文案 + 短链**复制到剪贴板，用户自己粘到微信 / 群 / 私聊。
 * - 为什么不直接调系统分享面板：桌面端 `navigator.share` 缺失或不稳定，而"复制"在任何设备上都成立；
 * - 文案里只放**短链**（`love3p.com/<sourceId>`）：长 `ppp://` 链接在聊天软件里会被折行/截断，
 *   而短链对任何人都能打开（浏览器打开是落地页，播放器取是 302）；
 * - 视觉刻意做弱：无边框、次要色、32px 图标按钮，不跟主按钮抢注意力；
 *   但仍保留 `aria-label`，读屏可读出「复制分享文案」。
 */
export default function ShareButton({
  sourceName,
  shortUrl,
}: {
  /** 源名称（写进分享文案）。 */
  sourceName: string;
  /** 短链，形如 `https://love3p.com/0lggpigg`。 */
  shortUrl: string;
}) {
  const { notify } = useToast();
  const [done, setDone] = useState(false);

  /** 分享文案：一句钩子 + 短链。不写 `ppp://`，也不贴工程细节。 */
  function shareText(): string {
    return `「${sourceName}」用 PPP 播放器一个链接就能装进去：${shortUrl}\n免注册，导入前先校验来源；换播放器也不用重来。`;
  }

  async function onShare() {
    const ok = await copyText(shareText());
    notify(ok ? "分享文案已复制，粘贴发出去吧" : "复制失败，请手动复制短链", ok ? "ok" : "error");
    if (!ok) return;
    setDone(true);
    setTimeout(() => setDone(false), 1600);
  }

  return (
    <button
      type="button"
      className="share-btn"
      onClick={() => void onShare()}
      aria-label="复制分享文案"
      title="复制分享文案（含短链）"
      data-testid="source-share"
      data-share-url={shortUrl}
    >
      <Icon name={done ? "check" : "share"} size={16} />
    </button>
  );
}
