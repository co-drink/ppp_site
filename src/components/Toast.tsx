"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

/** toast 语义：`ok` = 成功回执，`error` = 失败回执。 */
export type ToastKind = "ok" | "error";

type ToastItem = {
  id: number;
  message: string;
  kind: ToastKind;
};

type ToastApi = {
  /**
   * **只做瞬时确认**（Kevin 裁定 2026-12-07）：「已复制」「复制失败」这类一次性回执。
   * 需要用户反复查看 / 处理的错误**一律留在原位**，不得走这里 —— 表单校验、
   * 409 重复地址、`hashReason` 黄条等。
   */
  notify: (message: string, kind?: ToastKind) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

/** 同屏最多 3 条，超出丢最早的（FIFO）。 */
const MAX_VISIBLE = 3;
/** 自动消散：`ok` 3s、`error` 5s。 */
const AUTO_DISMISS: Record<ToastKind, number> = { ok: 3000, error: 5000 };

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast 必须在 <ToastProvider> 内使用");
  return ctx;
}

/**
 * 全局 toast 容器（根布局 `src/app/layout.tsx` 包住 `{children}`，layout 仍是 server）。
 *
 * - 视觉与无障碍样式在 `src/app/globals.css` 的「全局 toast」段。
 * - live region **常驻空容器**：`role="status"` 节点必须先存在于 DOM，
 *   之后插入的内容才会被读屏播报。
 * - 容器 `pointer-events:none` ⇒ 不拦截页面点击；单条 `pointer-events:auto`
 *   （原生 `<button>`）⇒ 点一下即可提前关闭。
 * - `error` 单条带 `role="alert"`（assertive）；容器本身 `aria-atomic="false"`
 *   ⇒ 只播报新增的那条，不整块重播。
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  /** 真源放 ref：定时器回调里要拿到「不含自己」的最新列表，避免闭包旧值。 */
  const listRef = useRef<ToastItem[]>([]);
  const seqRef = useRef(0);
  const timersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const sync = useCallback(() => setToasts(listRef.current), []);

  const clearTimer = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      if (listRef.current.some((t) => t.id === id)) {
        listRef.current = listRef.current.filter((t) => t.id !== id);
        sync();
      }
    },
    [clearTimer, sync],
  );

  const notify = useCallback(
    (message: string, kind: ToastKind = "ok") => {
      seqRef.current += 1;
      const item: ToastItem = { id: seqRef.current, message, kind };
      const next = [...listRef.current, item];
      // 超出上限：丢最早的，并撤掉它的定时器（否则会留一发空跑的 dismiss）
      const overflow = next.length - MAX_VISIBLE;
      if (overflow > 0) {
        for (const dropped of next.splice(0, overflow)) clearTimer(dropped.id);
      }
      listRef.current = next;
      sync();
      timersRef.current.set(
        item.id,
        setTimeout(() => dismiss(item.id), AUTO_DISMISS[kind]),
      );
    },
    [clearTimer, dismiss, sync],
  );

  // 卸载时清干净全部定时器（不往已销毁的 setState 上回写）
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="toast-stack"
        role="status"
        aria-live="polite"
        aria-atomic="false"
        data-testid="toast-stack"
      >
        {toasts.map((t) => (
          <button
            key={t.id}
            type="button"
            className="toast"
            data-kind={t.kind}
            data-testid="toast"
            role={t.kind === "error" ? "alert" : undefined}
            onClick={() => dismiss(t.id)}
          >
            {t.message}
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
