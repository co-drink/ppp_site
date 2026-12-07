/**
 * 提交模态的全局开关（**无 React**，写法照 `src/components/Toast.tsx` 的 store 范式）。
 *
 * 谁都能在事件里 `openSubmitDialog(mode)`；唯一的 UI 由根布局里的
 * `SubmitDialogHost` 用 `useSyncExternalStore` 订阅后渲染。
 *
 * 旧 `/submit` 独立路由已删除（2026-12-07 Kevin 口径）：提交改成模态，
 * 入口全走 `src/components/SubmitTrigger.tsx`。
 */

/** 模态三种模式：媒体源（缺省）/ 播放器 / Bunker 发帖。打开时由入口定死，面板内不再切换。 */
export type SubmitMode = "source" | "player" | "post";

export type SubmitDialogState = {
  readonly open: boolean;
  readonly mode: SubmitMode;
  /**
   * 打开模态那一刻的触发元素（`SubmitTrigger` 是 `<button>`，点击后它就是
   * `document.activeElement`）。关闭后把焦点还回去；SSR / 程序化打开为 `null`。
   */
  readonly trigger: HTMLElement | null;
};

const CLOSED: SubmitDialogState = { open: false, mode: "source", trigger: null };

/** 真源：只在状态变化时整体替换（引用不变 ⇒ `useSyncExternalStore` 不会多渲染）。 */
let state: SubmitDialogState = CLOSED;

const listeners = new Set<() => void>();

function setState(next: SubmitDialogState) {
  if (next === state) return;
  state = next;
  for (const listener of listeners) listener();
}

/** 打开提交模态；重复打开以最后一次的 `mode` 为准。 */
export function openSubmitDialog(mode: SubmitMode) {
  const active = typeof document !== "undefined" ? document.activeElement : null;
  setState({
    open: true,
    mode,
    trigger: active instanceof HTMLElement ? active : null,
  });
}

/** 关闭提交模态（Esc / 点遮罩 / 关闭按钮都走这里；提交中由 UI 侧拦下不调用）。 */
export function closeSubmitDialog() {
  if (!state.open) return;
  setState({ open: false, mode: state.mode, trigger: null });
}

/** 读当前状态（SSR 与 `useSyncExternalStore` 的 getSnapshot 共用）。 */
export function getSubmitDialogState(): SubmitDialogState {
  return state;
}

/** 订阅状态变化，返回退订函数（`useSyncExternalStore` 要求的形态）。 */
export function subscribeSubmitDialog(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
