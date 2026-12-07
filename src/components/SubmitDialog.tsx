"use client";

import type { MouseEvent, ReactNode } from "react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  closeSubmitDialog,
  getSubmitDialogState,
  subscribeSubmitDialog,
  type SubmitMode,
} from "@/lib/submit-dialog";
import { AUTH_CHANGE_EVENT } from "@/lib/wallet-client";
import { shortAddress } from "@/lib/format";
import SubmitForm from "@/components/SubmitForm";
import PlayerSubmitForm from "@/components/PlayerSubmitForm";
import SignInButton from "@/components/SignInButton";

/** 面板顶部两个小 tab（取代旧提交页的 `.submit-type-switch`，样式类名沿用）。 */
const TABS: { mode: SubmitMode; label: string; testid: string }[] = [
  { mode: "source", label: "媒体源", testid: "submit-tab-source" },
  { mode: "player", label: "播放器", testid: "submit-tab-player" },
];

/** 面板内可聚焦元素（焦点陷阱 + 首个可交互元素用）。 */
const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    // offsetParent 对 fixed 后代为 null，故用 clientRects 判「真的可见」
    (el) => el.getClientRects().length > 0,
  );
}

/**
 * 提交模态宿主：挂在根布局 `src/app/layout.tsx`，**包在 `<ToastProvider>` 里**
 * （提交成功态里的复制 / 导入提示要能用 toast；toast 栈 z-index 100 > 模态 80，
 * 仍然压在模态之上）。模态按 store 的 `open` 条件渲染 ⇒ SSR HTML 里没有任何表单，
 * 首页 SSR / RSC 依旧 0 个 `ppp://`。
 */
export function SubmitDialogHost({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(
    subscribeSubmitDialog,
    getSubmitDialogState,
    getSubmitDialogState,
  );
  return (
    <>
      {children}
      {state.open ? <SubmitDialog mode={state.mode} trigger={state.trigger} /> : null}
    </>
  );
}

function SubmitDialog({ mode, trigger }: { mode: SubmitMode; trigger: HTMLElement | null }) {
  /** tab 用本地 state：开模态时按 `openSubmitDialog(mode)` 定初始值，页内可互切。 */
  const [tab, setTab] = useState<SubmitMode>(mode);
  /** 提交中禁止关闭（Esc / 遮罩 / 关闭按钮）；真源是表单提交按钮的 disabled 态。 */
  const [busy, setBusy] = useState(false);
  /** 未登录引导：`null` = 尚未取到（按未登录处理，保证一打开就能看到引导）。 */
  const [address, setAddress] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /** 触发元素放 ref：关闭时组件正在卸载，要拿到打开时记下的那个节点还焦点。 */
  const triggerRef = useRef<HTMLElement | null>(trigger);

  // 外部再次 openSubmitDialog(其它 mode) 时同步 tab（本组件不重挂）
  useEffect(() => {
    setTab(mode);
  }, [mode]);

  // 开：锁 body 滚动 + 焦点移入面板首个可交互元素；
  // 关（卸载）：恢复滚动（原值是空串 ⇒ document.body.style.overflow 又变回空）+ 焦点还给触发按钮。
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const panel = panelRef.current;
    const first = panel ? focusables(panel)[0] : null;
    (first ?? panel)?.focus();

    return () => {
      document.body.style.overflow = prevOverflow;
      const t = triggerRef.current;
      if (t && document.contains(t)) t.focus();
    };
  }, []);

  // 提交中禁止关闭：两个表单都用 `<button type="submit" disabled={busy}>` 上报忙碌，
  // 这里只观察 DOM（不改表单一行逻辑）。表单被「成功态」顶掉时按钮消失 ⇒ 视为不忙。
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const sync = () => {
      const submitBtn = panel.querySelector<HTMLButtonElement>('button[type="submit"]');
      setBusy(Boolean(submitBtn?.disabled));
    };
    const observer = new MutationObserver(sync);
    observer.observe(panel, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["disabled"],
    });
    sync();
    return () => observer.disconnect();
  }, []);

  // Esc 关闭 + Tab 焦点陷阱（aria-modal 语义要求焦点不出面板）
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (busy) return;
        e.preventDefault();
        closeSubmitDialog();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const nodes = focusables(panel);
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (!panel.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [busy]);

  // 登录态：开模态拉一次 /api/auth/me，登录 / 登出事件后重拉（SignInButton 会 dispatch）
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const json = (await res.json()) as { address?: unknown };
        if (alive) {
          setAddress(
            typeof json.address === "string" && json.address
              ? json.address.toLowerCase()
              : null,
          );
        }
      } catch {
        if (alive) setAddress(null);
      }
    };
    void refresh();
    window.addEventListener(AUTH_CHANGE_EVENT, refresh);
    return () => {
      alive = false;
      window.removeEventListener(AUTH_CHANGE_EVENT, refresh);
    };
  }, []);

  // 点遮罩关闭：mousedown 起点必须就在遮罩上（避免「从面板里拖出来松手」误关）。
  // 提交中一律不关。
  function onBackdropMouseDown(e: MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || busy) return;
    closeSubmitDialog();
  }

  function tryClose() {
    if (busy) return;
    closeSubmitDialog();
  }

  return (
    <div
      className="submit-dialog-backdrop"
      data-testid="submit-dialog-backdrop"
      onMouseDown={onBackdropMouseDown}
      onClick={onBackdropMouseDown}
    >
      <div
        ref={panelRef}
        className="submit-dialog-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="submit-dialog-title"
        tabIndex={-1}
        data-testid="submit-dialog"
      >
        <div className="submit-dialog-head">
          <h2 className="submit-dialog-title" id="submit-dialog-title">
            提交{tab === "player" ? "播放器" : "媒体源"}
          </h2>
          <button
            className="icon-btn submit-dialog-close"
            type="button"
            aria-label="关闭"
            data-testid="submit-dialog-close"
            onClick={tryClose}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>

        <div className="submit-dialog-body">
          <div className="submit-type-switch" role="tablist" aria-label="提交类型">
            {TABS.map((t) => (
              <button
                key={t.mode}
                type="button"
                role="tab"
                id={`submit-tab-${t.mode}`}
                aria-selected={tab === t.mode}
                aria-controls="submit-dialog-tabpanel"
                className="submit-type-tab"
                data-testid={t.testid}
                onClick={() => setTab(t.mode)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div
            id="submit-dialog-tabpanel"
            role="tabpanel"
            aria-labelledby={`submit-tab-${tab}`}
            className="submit-dialog-form"
          >
            {/* 未登录引导（旧提交页顶部那条 notice 搬到这里）：两份表单都能先填，
                提交时才要求登录 —— 不是报错。 */}
            {address === null ? (
              <div className="notice" data-testid="submit-dialog-signin">
                连接钱包后即可提交（表单可先填写，提交时会要求登录）
                <SignInButton />
              </div>
            ) : (
              <p className="page-sub" data-testid="submit-dialog-identity">
                以 {shortAddress(address)} 的身份提交。
              </p>
            )}

            {/* 表单本体直接复用：地址预览 / 校验 / 成功态导入链、错误码中文映射、
                401 引导与 router.refresh() 都留在表单里，这里不复制任何逻辑。 */}
            {tab === "player" ? <PlayerSubmitForm /> : <SubmitForm />}
          </div>
        </div>
      </div>
    </div>
  );
}
