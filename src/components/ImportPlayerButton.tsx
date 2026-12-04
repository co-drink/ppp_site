"use client";

import { useEffect, useRef, useState } from "react";

const COPIED_HINT = "若未自动打开，链接已复制，可粘贴到播放器";
const OPEN_HINT = "已尝试在本地播放器中打开";
const HINT_MS = 4000;

/**
 * 右侧主操作「导入本地播放器中」。
 *
 * - `<a className="btn btn-primary" href="ppp://…">` **不 preventDefault** ——
 *   让浏览器把 `ppp://` 交给已注册的播放器 APP；
 * - 同时把深链写进剪贴板：浏览器没注册 `ppp://` 处理器时（点了没反应），
 *   用户可以直接粘贴到播放器里；
 * - 剪贴板失败静默降级，只显示「已尝试在本地播放器中打开」，绝不报错。
 *
 * 提示行绝对定位在按钮下方 + `aria-live`：出现/消失都不挤动布局。
 */
export default function ImportPlayerButton({ uri }: { uri: string }) {
  const [hint, setHint] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      const write = navigator.clipboard?.writeText(uri);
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
        href={uri}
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
    </span>
  );
}
