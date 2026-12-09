"use client";

import { useEffect, useRef, useState } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";

/**
 * 卡片底部的「媒体源原始地址」入口（Kevin 2026-12-09）：
 * 卡片上只保留一个**地球图标按钮**（`origin-btn`），完整地址与复制按钮搬进模态框
 * （`origin-modal`）——卡片里不再出现长 URL，版面更干净。
 *
 * - 明文 URL 只在浏览器端 `hexDecode` 出来（SSR / RSC 不含明文）；
 * - 模态框里是**可选中**的完整地址 + 复制按钮（复制成功走全局 toast）；
 * - 关模态：Esc / 点遮罩 / 关闭按钮；打开时焦点进面板，关闭后还给地球按钮。
 */
export default function OriginDialog({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  const [plain, setPlain] = useState("");
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { notify } = useToast();

  useEffect(() => {
    setPlain(hexDecode(code));
  }, [code]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = prev;
      const b = btnRef.current;
      if (b && document.contains(b)) b.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function onCopy() {
    if (!plain) return;
    const ok = await copyText(plain);
    notify(ok ? "已复制原始地址" : "复制失败", ok ? "ok" : "error");
  }

  return (
    <span className="origin">
      <button
        ref={btnRef}
        type="button"
        className="origin-btn"
        onClick={() => setOpen(true)}
        aria-label="查看媒体源原始地址"
        title="查看媒体源原始地址"
        data-testid="origin-btn"
      >
        <Icon name="public" size={14} />
      </button>

      {open && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            ref={panelRef}
            className="modal origin-modal"
            role="dialog"
            aria-modal="true"
            aria-label="媒体源原始地址"
            tabIndex={-1}
            data-testid="origin-modal"
          >
            <h3>媒体源原始地址</h3>
            <p className="origin-url" data-testid="origin-url">
              {plain || "\u00a0"}
            </p>
            <p className="origin-note">这是该媒体源的清单地址；播放器导入时用的不是它，而是上面的 ppp 链接。</p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setOpen(false)}>
                关闭
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onCopy()}
                data-testid="origin-copy"
              >
                复制
              </button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
