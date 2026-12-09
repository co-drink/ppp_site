"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";

/**
 * 复制导入链接的小图标按钮（`uri-copy`，22×22），与「备用域名」按钮上下排成两行，
 * 整体高度 = 右侧主按钮「导入或更新到播放器」的高度（44px）。
 *
 * 复制成功的 toast 可带一句提醒（`notice`）——例如该源加过备用域名：
 * 「已复制。地址已更新（已含 N 个备用域名），请重新导入播放器」。
 */
export default function UriCopyButton({
  code,
  notice = null,
}: {
  /** hex 编码的导入链接（与卡片其它位置同一份）。 */
  code: string;
  /** 复制成功后追加到 toast 的提醒文案。 */
  notice?: string | null;
}) {
  const [plain, setPlain] = useState("");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    setPlain(hexDecode(code));
  }, [code]);

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function onCopy() {
    if (!plain) return;
    const ok = await copyText(plain);
    setCopied(ok);
    if (!ok) {
      notify("复制失败", "error");
    } else if (notice) {
      notify(`已复制。${notice}`, "ok");
    } else {
      notify("已复制", "ok");
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), ok ? 1500 : 2400);
  }

  return (
    <button
      type="button"
      className="uri-tool uri-copy"
      onClick={() => void onCopy()}
      aria-label="复制导入链接"
      title="复制导入链接"
      data-testid="uri-copy"
    >
      <Icon name={copied ? "check" : "content_copy"} size={14} />
    </button>
  );
}
