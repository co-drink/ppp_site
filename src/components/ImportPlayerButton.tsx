"use client";

import { useEffect, useRef, useState } from "react";

const COPIED_HINT = "若未自动打开，链接已复制，可粘贴到播放器";
const OPEN_HINT = "已尝试在本地播放器中打开";
const HINT_MS = 4000;

const HEX64_RE = /^[0-9a-f]{64}$/;

/**
 * 右侧主操作「导入本地播放器中」。
 *
 * - `<a className="btn btn-primary" href="ppp://…">` **不 preventDefault** ——
 *   让浏览器把 `ppp://` 交给已注册的播放器 APP；
 * - 同时把深链写进剪贴板：浏览器没注册 `ppp://` 处理器时（点了没反应），
 *   用户可以直接粘贴到播放器里；
 * - 剪贴板失败静默降级，只显示「已尝试在本地播放器中打开」，绝不报错。
 *
 * 导入链接取值优先级：**`importUri`（服务端下发、带 sha256 的 `ppp://add?…`）
 * 优先**，未传才回退 `uri`（`buildImportUri(url)` 的 `ppp://i/…` 形式）。
 *
 * 内容校验状态行（按钮下方小字）：
 * - `sha256` 为 64 位 hex → `内容校验 sha256 <前8>…<后8>`，title 带完整值
 *   与「安装前会校验内容未被篡改」；
 * - `sha256` 为 `null` → 灰字 `未提供内容校验`（**绝不**写成「已校验」）；
 * - `sha256` 省略（`undefined`）→ 不展示（提交完成态等没有哈希的场景）。
 *
 * 提示行绝对定位在按钮下方 + `aria-live`：出现/消失都不挤动布局。
 */
export default function ImportPlayerButton({
  uri,
  importUri,
  sha256,
}: {
  uri: string;
  /** 服务端下发的导入链接（优先；自带 sha256 的 `ppp://add?…` 形式）。 */
  importUri?: string;
  /** 内容校验哈希：hex=展示哈希；null=灰字「未提供内容校验」；undefined=不展示。 */
  sha256?: string | null;
}) {
  const [hint, setHint] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 优先用服务端给的 importUri，未传才回退调用方传入的 ppp://i/ 深链。
  const link = importUri ?? uri;
  const hashOk = typeof sha256 === "string" && HEX64_RE.test(sha256);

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

  function onClick() {
    // 不调用 preventDefault：href 的 ppp:// 默认动作照常触发。
    try {
      const write = navigator.clipboard?.writeText(link);
      if (write && typeof write.then === "function") {
        write.then(
          () => showHint(COPIED_HINT),
          () => showHint(OPEN_HINT)
        );
      } else {
        showHint(OPEN_HINT);
      }
    } catch {
      showHint(OPEN_HINT); // 剪贴板 API 不可用：静默降级
    }
  }

  return (
    <span className="ppp-import">
      <a
        className="btn btn-primary"
        href={link}
        onClick={onClick}
        data-testid="import-player-btn"
      >
        导入本地播放器中
      </a>
      <span
        className="ppp-import-hint"
        role="status"
        aria-live="polite"
        data-testid="import-player-hint"
      >
        {hint}
      </span>
      {hashOk && (
        <span
          className="ppp-hash"
          data-testid="ppp-hash-status"
          title={`${sha256}\n安装前会校验内容未被篡改`}
        >
          内容校验 sha256 {sha256.slice(0, 8)}…{sha256.slice(-8)}
        </span>
      )}
      {sha256 !== undefined && !hashOk && (
        <span className="ppp-hash ppp-hash-none" data-testid="ppp-hash-status">
          未提供内容校验
        </span>
      )}
    </span>
  );
}
