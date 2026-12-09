"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import FuelIcon from "@/components/FuelIcon";
import { useToast } from "@/components/Toast";

/**
 * 源卡片上的「添加燃料」按钮 + 弹层。
 *
 * 卡片上：`[FUEL 图标] {累计消耗}` —— 数值 = 该源**累计消耗**的燃料（`source_fuel.consumed`）；
 * **数值为 0 时不显示数字**（Kevin 2026-12-09），只剩油桶图标。
 *
 * 弹层（Kevin：「内容与交互都不要杂乱」）——一屏四段，每段一件事：
 *   1) 标题 + 源名（源名小字，不塞进标题里）；
 *   2) 一行概览：`结余 · 已消耗 · PIN 火力`（没有三段统计盒子）；
 *   3) 主动作：数量输入 + 「添加」同一行；输入非法时按钮禁用；
 *   4) PIN（仅发布者本人/管理员）：未 PIN = 输入 +「PIN」；已 PIN = `PIN 6/天` +「改」「取消」。
 *      取消走 `window.confirm`，不在弹层里再叠一层说明。
 * 底部只有一行短说明（不退 / 烧完自动解除），没有长段落。
 *
 * 语义：燃料从自己余额划转到该源账户、**不退**；PIN 持续消耗源账户，烧空自动解除。
 */
type Props = {
  sourceId: number;
  sourceName: string;
  /** 累计消耗（卡片上的数；0 时卡片不显示数字）。 */
  consumed: number;
  /** 结余。 */
  balance: number;
  /** PIN 火力（FUEL/天）；null = 未 PIN。 */
  pinRate: number | null;
  /** 该源发布者本人或管理员才能 PIN。 */
  canPin: boolean;
  address: string | null;
};

function fmt(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/** 结余按当前火力还能撑多久（≥1 天给天，否则给小时）。 */
function runway(balance: number, rate: number): string {
  if (rate <= 0 || balance <= 0) return "";
  const days = balance / rate;
  if (days >= 1) return `约 ${Math.floor(days)} 天`;
  const hours = Math.floor(days * 24);
  return hours >= 1 ? `约 ${hours} 小时` : "不足 1 小时";
}

export default function FuelButton({
  sourceId,
  sourceName,
  consumed,
  balance,
  pinRate,
  canPin,
  address,
}: Props) {
  const router = useRouter();
  const { notify } = useToast();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [rate, setRate] = useState(pinRate === null ? "" : String(pinRate));
  const [editingPin, setEditingPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState({ consumed, balance, pinRate });
  const btnRef = useRef<HTMLButtonElement>(null);

  // 服务端刷新（router.refresh）后同步本地展示值
  useEffect(() => {
    setState({ consumed, balance, pinRate });
    setRate(pinRate === null ? "" : String(pinRate));
  }, [consumed, balance, pinRate]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
      const b = btnRef.current;
      if (b && document.contains(b)) b.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy]);

  // 卡片只给「累计消耗」的整数部分；不足 1 或为 0 时不显示数字（Kevin 2026-12-09）
  const shownConsumed = Math.floor(state.consumed);
  const label =
    state.consumed > 0 ? `添加燃料（该源累计消耗 ${fmt(state.consumed)}）` : "添加燃料";
  const amountValid = /^\d+$/.test(amount.trim()) && Number(amount) >= 1;
  const rateValid = /^\d+$/.test(rate.trim()) && Number(rate) >= 1;

  async function post(url: string, body?: unknown, method = "POST") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "content-type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setError(
          typeof data.message === "string"
            ? data.message
            : res.status === 401
              ? "请先连接钱包"
              : "操作失败，请稍后重试"
        );
        return null;
      }
      return data;
    } catch {
      setError("网络异常，请重试");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function onAddFuel() {
    if (!address) {
      setError("请先连接钱包");
      return;
    }
    if (!amountValid) {
      setError("请填 ≥1 的整数燃料数量");
      return;
    }
    const data = await post(`/api/sources/${sourceId}/fuel`, { amount: Number(amount) });
    if (!data) return;
    const next = data as { balance: number; consumed: number; pinRate: number | null; paid: number };
    setState({ consumed: next.consumed, balance: next.balance, pinRate: next.pinRate });
    setAmount("");
    notify(`已添加 ${next.paid} 燃料`, "ok");
    router.refresh();
  }

  async function onSetPin() {
    if (!address) {
      setError("请先连接钱包");
      return;
    }
    if (!rateValid) {
      setError("PIN 火力必须是 ≥1 的整数（FUEL/天）");
      return;
    }
    const data = await post(`/api/sources/${sourceId}/pin`, { rate: Number(rate) });
    if (!data) return;
    const next = data as { balance: number; consumed: number; pinRate: number | null };
    setState({ consumed: next.consumed, balance: next.balance, pinRate: next.pinRate });
    setEditingPin(false);
    notify(`已 PIN：${fmt(Number(rate))} FUEL/天`, "ok");
    router.refresh();
  }

  async function onClearPin() {
    if (!window.confirm("取消 PIN 后该源不再持续消耗燃料，排序也会回落。确定取消？")) return;
    const data = await post(`/api/sources/${sourceId}/pin`, undefined, "DELETE");
    if (!data) return;
    const next = data as { balance: number; consumed: number; pinRate: number | null };
    setState({ consumed: next.consumed, balance: next.balance, pinRate: null });
    setEditingPin(false);
    notify("已取消 PIN", "ok");
    router.refresh();
  }

  return (
    <>
      <button
        ref={btnRef}
        className="heat-btn"
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        data-testid="source-fuel-btn"
        data-pinned={state.pinRate !== null ? "true" : "false"}
      >
        <FuelIcon size={16} />
        {shownConsumed > 0 && (
          <span className="heat-count" data-testid="source-fuel-count">
            {shownConsumed}
          </span>
        )}
        {state.pinRate !== null && (
          <span
            className="fuel-pin-dot"
            aria-label="已 PIN"
            title={`PIN ${fmt(state.pinRate)} FUEL/天`}
          />
        )}
      </button>

      {open && (
        <div
          className="modal-backdrop"
          onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
            if (e.target === e.currentTarget && !busy) setOpen(false);
          }}
        >
          <div
            className="modal fuel-modal"
            role="dialog"
            aria-modal="true"
            aria-label="添加燃料"
            data-testid="fuel-modal"
          >
            <div className="fuel-top">
              <h3>添加燃料</h3>
              <span className="fuel-sub" title={sourceName}>
                {sourceName}
              </span>
            </div>

            {/* 一行概览：不做三个统计盒子 */}
            <p className="fuel-meta" data-testid="fuel-stats">
              结余 <b>{fmt(state.balance)}</b> FUEL
              <span className="fuel-sep">·</span>
              已消耗 <b>{fmt(state.consumed)}</b> FUEL
            </p>

            {/* 主动作：输入与按钮同一行 */}
            <div className="fuel-form">
              <input
                id={`fuel-amount-${sourceId}`}
                type="text"
                inputMode="numeric"
                placeholder="数量"
                aria-label="添加多少燃料"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (error) setError(null);
                }}
                disabled={busy}
                data-testid="fuel-amount"
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onAddFuel()}
                disabled={busy || !amountValid}
                data-testid="fuel-submit"
              >
                {busy ? "提交中…" : "添加"}
              </button>
            </div>

            {/* PIN：只有该源发布者本人或管理员看得到 */}
            {canPin && (
              <div className="fuel-pin" data-testid="fuel-pin-box">
                <span className="fuel-pin-label">PIN</span>
                {state.pinRate !== null && !editingPin ? (
                  <div className="fuel-pin-row">
                    <span>
                      火力 <b>{fmt(state.pinRate)}</b> FUEL/天
                      {runway(state.balance, state.pinRate) && (
                        <em className="fuel-runway">{runway(state.balance, state.pinRate)}</em>
                      )}
                    </span>
                    <button type="button" className="fuel-link" onClick={() => setEditingPin(true)}>
                      改火力
                    </button>
                    <button
                      type="button"
                      className="fuel-link fuel-link-danger"
                      onClick={() => void onClearPin()}
                      disabled={busy}
                      data-testid="pin-clear"
                    >
                      解除 PIN
                    </button>
                  </div>
                ) : (
                  <>
                  {state.pinRate === null && (
                    <p className="fuel-pin-hint">PIN 后该源按火力持续消耗燃料，列表里排到最前。</p>
                  )}
                  <div className="fuel-form">
                    <input
                      id={`fuel-rate-${sourceId}`}
                      type="text"
                      inputMode="numeric"
                      placeholder="FUEL/天"
                      aria-label="PIN 火力（FUEL/天，整数）"
                      value={rate}
                      onChange={(e) => {
                        setRate(e.target.value);
                        if (error) setError(null);
                      }}
                      disabled={busy}
                      data-testid="fuel-rate"
                    />
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void onSetPin()}
                      disabled={busy || !rateValid}
                      data-testid="pin-set"
                    >
                      {state.pinRate === null ? "PIN" : "更新"}
                    </button>
                    {state.pinRate !== null && (
                      <button
                        type="button"
                        className="fuel-link"
                        onClick={() => {
                          setEditingPin(false);
                          setRate(String(state.pinRate ?? ""));
                        }}
                      >
                        返回
                      </button>
                    )}
                  </div>
                  </>
                )}
              </div>
            )}

            {error && (
              <p className="form-error" role="alert" data-testid="fuel-error">
                {error}
              </p>
            )}
            <p className="fuel-note">
              {address ? "燃料不退，直接划转到该源账户。" : "连接钱包后才能添加燃料。"}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
