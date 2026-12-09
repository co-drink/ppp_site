"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { hexDecode } from "@/lib/plain";
import { copyText } from "@/lib/clipboard";
import Icon from "@/components/Icon";

const COPIED_HINT = "若未自动打开，导入链接已复制，可粘贴到播放器";
const OPEN_HINT = "已尝试在播放器中打开";
const HINT_MS = 4000;

/**
 * 主操作「导入或更新到播放器」。
 *
 * 首页 HTML 不允许出现 `ppp://` 明文，所以**链接在浏览器里组装**：
 * 服务端只下发 hex 编码的导入链接（`code`），点击时解码 → 交给系统打开播放器
 * （未注册 `ppp://` 处理器时浏览器安静地什么都不做），同时写入剪贴板兜底。
 *
 * 提交模态的成功态用的是客户端自己拿到的 `uri`（那时还没有任何 SSR HTML），
 * 所以两种入参都支持：`code` 优先，其次 `uri`。
 */
const MATURE_RATE = /^[uvwx]$/;

export default function ImportPlayerButton({
  code,
  uri,
  label = "导入或更新到播放器",
  rate = null,
  sourceName = "",
}: {
  /** hex 编码的导入链接（首页用；避免明文出现在 HTML / RSC payload 里）。 */
  code?: string;
  /** 直接给明文链接（仅用于客户端运行期，如提交模态的成功态）。 */
  uri?: string;
  label?: string;
  /** 该源的分级字母（a–x）；`u`/`v`/`w`/`x` = NC-17，点击后必须先过警告确认。 */
  rate?: string | null;
  /** 警告弹层里带的源名，便于用户确认自己点的是哪一条。 */
  sourceName?: string;
}) {
  const [hint, setHint] = useState("");
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mature = !!rate && MATURE_RATE.test(rate.toLowerCase());

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function showHint(message: string) {
    setHint(message);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHint(""), HINT_MS);
  }

  async function onClick() {
    // 成人分级（u/v/w/x）：先拦一道，用户显式确认后才执行（Kevin 2026-12-09）
    if (mature) {
      setConfirming(true);
      return;
    }
    await runImport();
  }

  async function runImport() {
    const target = code ? hexDecode(code) : (uri ?? "");
    if (!target) return;

    // 先复制：浏览器没注册 ppp:// 处理器时，用户可以直接粘贴到播放器里。
    const copied = await copyText(target);
    showHint(copied ? COPIED_HINT : OPEN_HINT);

    // 再交给系统：用临时 <a> 触发，等价于用户点了一个 ppp:// 链接。
    try {
      const a = document.createElement("a");
      a.href = target;
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      /* 打不开播放器也不报错：上面已提示「链接已复制」 */
    }
  }

  return (
    <span className="ppp-import">
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => void onClick()}
        data-testid="import-player-btn"
      >
        {/* 官方 open_in_new：文案前的前缀图标（.btn 是行向 flex + align-items:center，
            图标与文字同排、交叉轴居中；文案、testid 一律不变） */}
        <Icon name="open_in_new" size={18} />
        {label}
      </button>
      <span className="ppp-import-hint" role="status" data-testid="import-player-hint">
        {hint}
      </span>

      {confirming && (
        <div
          className="modal-backdrop"
          onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
            if (e.target === e.currentTarget) setConfirming(false);
          }}
        >
          <div
            className="modal mature-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={`mature-title-${rate ?? "x"}`}
            data-testid="mature-warning"
          >
            <div className="mature-head">
              <Icon name="warning" size={20} />
              <h3 id={`mature-title-${rate ?? "x"}`}>该源为成人内容（NC-17）</h3>
            </div>
            <p className="mature-body">
              {sourceName ? `「${sourceName}」的` : "这个源的"}分级是 <b>{rate?.toUpperCase()}</b>
              ，属于 NC-17（仅限成人）。导入后播放的内容可能包含成人内容。
            </p>
            <p className="mature-body">请确认你已满 18 周岁，并愿意在本机导入该源。</p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setConfirming(false)} data-testid="mature-cancel">
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setConfirming(false);
                  void runImport();
                }}
                data-testid="mature-continue"
              >
                我已满 18 岁，继续导入
              </button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
