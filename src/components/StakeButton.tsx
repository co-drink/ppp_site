"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import SignInButton from "@/components/SignInButton";
import Icon from "@/components/Icon";

/**
 * 源卡片上的「增加当量」入口（内部仍是 stake/unstake 语义，只改用户可见口径）：
 *   卡片上是一个**纯图标按钮**（Material Symbols `local_fire_department` 火焰，无可见文字，
 *   aria-label / title = 「增加当量」）。
 *   未登录 → 引导连接钱包；已登录 → 弹窗输入数量（显示可用余额）→ 提交后刷新列表，
 *   让按 trust_weight 的排序变化立刻可见。
 */
export default function StakeButton({
  sourceId,
  sourceName,
  address,
}: {
  sourceId: number;
  sourceName: string;
  address: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [askLogin, setAskLogin] = useState(false);
  const [amount, setAmount] = useState("");
  const [available, setAvailable] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const ERROR_TEXT: Record<string, string> = {
    INSUFFICIENT_BALANCE: "可用 TNT 不足",
    UNAUTHENTICATED: "请先连接钱包",
    SOURCE_NOT_FOUND: "源不存在",
    INVALID_AMOUNT: "金额必须是正数且最多 6 位小数",
  };

  const openDialog = async () => {
    if (!address) {
      setAskLogin(true);
      return;
    }
    setAskLogin(false);
    setMsg(null);
    setAmount("");
    setOpen(true);
    try {
      const res = await fetch("/api/stars/me", { cache: "no-store" });
      const json = (await res.json()) as { available?: number };
      setAvailable(typeof json.available === "number" ? json.available : null);
    } catch {
      setAvailable(null);
    }
  };

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/sources/${sourceId}/stake`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        available?: number;
        trustWeight?: number;
      };
      if (!res.ok) {
        setMsg({ kind: "err", text: ERROR_TEXT[json?.error ?? ""] ?? `加热失败（${json?.error ?? res.status}）` });
        return;
      }
      setMsg({
        kind: "ok",
        text: `已为「${sourceName}」提高了 ${amount} Mt TNT 当量的辐射值。`,
      });
      setAvailable(typeof json.available === "number" ? json.available : null);
      setAmount("");
      router.refresh(); // 服务端列表按新 trust_weight 重排
    } catch {
      setMsg({ kind: "err", text: "网络错误，请重试" });
    } finally {
      setBusy(false);
    }
  };

  if (askLogin) {
    return (
      <span className="auth-bar">
        <SignInButton label="连接钱包后加热" />
        <span className="auth-note">加热需要先连接钱包</span>
      </span>
    );
  }

  return (
    <>
      <button
        className="icon-btn"
        type="button"
        onClick={() => void openDialog()}
        aria-label="增加当量"
        title="增加当量"
        data-testid="source-heat-btn"
      >
        <Icon name="local_fire_department" size={20} />
      </button>

      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>增加当量 ·「{sourceName}」</h3>
            <p className="chain-hint">
              可用余额：
              <strong data-testid="stake-available">
                {available === null ? "读取中…" : `${available} Mt TNT`}
              </strong>
              <br />
              加热后随时可冷却，TNT 不消耗。
            </p>
            <p className="chain-hint">该内容热度正在升高，吸热导致趋于剧烈。</p>
            <div className="field">
              <label htmlFor={`stake-amount-${sourceId}`}>数量（Mt TNT）</label>
              <input
                id={`stake-amount-${sourceId}`}
                type="text"
                inputMode="decimal"
                placeholder="例如 5"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            {msg && (
              <p className={msg.kind === "ok" ? "form-ok" : "form-error"} role="alert">
                {msg.text}
              </p>
            )}
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setOpen(false)}>
                关闭
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={busy || !amount}
                onClick={() => void submit()}
              >
                {busy ? "提交中…" : "确认增加"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
