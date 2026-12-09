"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import FuelIcon from "@/components/FuelIcon";
import { useToast } from "@/components/Toast";

/**
 * 源卡片上的「添加燃料」按钮 + 弹层（Kevin 2026-12-09 定案，取代原「增加当量/质押」）。
 *
 * 卡片上：`[FUEL 图标] {累计消耗}` —— 数值 = 该源**累计消耗**的燃料（`source_fuel.consumed`，
 * 只增不减；口径见 ⑧）。数字只写数值不写单位，单位在弹层里。
 *
 * 弹层三块：
 *   1) 账户概览：结余 / 累计消耗 / PIN 火力；
 *   2) 添加燃料（任何登录用户）：从**自己余额**划转到该源账户，**不退**；
 *   3) PIN（仅该源发布者本人或管理员）：设/改火力（FUEL/天，整数 ≥1）、取消 PIN。
 *
 * 语义要点：PIN 持续消耗源账户；账户烧空 ⇒ PIN 自动失效（服务端惰性结算，页面刷新即体现）。
 */
type Props = {
  sourceId: number;
  sourceName: string;
  /** 累计消耗（卡片上显示的数）。 */
  consumed: number;
  /** 结余。 */
  balance: number;
  /** PIN 火力（FUEL/天）；null = 未 PIN。 */
  pinRate: number | null;
  /** 当前用户是否可 PIN（发布者本人或管理员）。 */
  canPin: boolean;
  address: string | null;
};

function fmt(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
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

  const label = `添加燃料（该源累计消耗 ${fmt(state.consumed)}）`;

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
        const msg =
          typeof data.message === "string"
            ? data.message
            : res.status === 401
              ? "请先连接钱包"
              : "操作失败，请稍后重试";
        setError(msg);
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
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 1) {
      setError("请填 ≥1 的整数燃料数量");
      return;
    }
    const data = await post(`/api/sources/${sourceId}/fuel`, { amount: n });
    if (!data) return;
    const next = data as { balance: number; consumed: number; pinRate: number | null; paid: number };
    setState({ consumed: next.consumed, balance: next.balance, pinRate: next.pinRate });
    setAmount("");
    notify(`已添加 ${next.paid} 燃料（该源账户 ${fmt(next.balance)}）`, "ok");
    router.refresh();
  }

  async function onSetPin(clear = false) {
    if (!address) {
      setError("请先连接钱包");
      return;
    }
    if (clear) {
      const data = await post(`/api/sources/${sourceId}/pin`, undefined, "DELETE");
      if (!data) return;
      const next = data as { balance: number; consumed: number; pinRate: number | null };
      setState({ consumed: next.consumed, balance: next.balance, pinRate: null });
      notify("已取消 PIN", "ok");
      router.refresh();
      return;
    }
    const n = Number(rate);
    if (!Number.isInteger(n) || n < 1) {
      setError("PIN 火力必须是 ≥1 的整数（FUEL/天）");
      return;
    }
    const data = await post(`/api/sources/${sourceId}/pin`, { rate: n });
    if (!data) return;
    const next = data as { balance: number; consumed: number; pinRate: number | null };
    setState({ consumed: next.consumed, balance: next.balance, pinRate: next.pinRate });
    notify(`已 PIN：${n} FUEL/天`, "ok");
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
        data-has={state.consumed > 0 ? "true" : "false"}
      >
        <FuelIcon size={16} />
        <span className="heat-count" data-testid="source-fuel-count">
          {fmt(state.consumed)}
        </span>
        {state.pinRate !== null && (
          <span className="fuel-pin-dot" aria-label="已 PIN" title={`PIN ${fmt(state.pinRate)} FUEL/天`} />
        )}
      </button>

      {open && (
        <div
          className="modal-backdrop"
          onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
            if (e.target === e.currentTarget && !busy) setOpen(false);
          }}
        >
          <div className="modal fuel-modal" role="dialog" aria-modal="true" aria-label="添加燃料" data-testid="fuel-modal">
            <h3>添加燃料 ·「{sourceName}」</h3>

            <dl className="fuel-stats" data-testid="fuel-stats">
              <div>
                <dt>账户结余</dt>
                <dd>
                  {fmt(state.balance)} <FuelIcon size={13} />
                </dd>
              </div>
              <div>
                <dt>累计消耗</dt>
                <dd>
                  {fmt(state.consumed)} <FuelIcon size={13} />
                </dd>
              </div>
              <div>
                <dt>PIN 火力</dt>
                <dd data-testid="fuel-pin-rate">
                  {state.pinRate === null ? (
                    "未 PIN"
                  ) : (
                    <>
                      {fmt(state.pinRate)} <FuelIcon size={13} /> / 天
                    </>
                  )}
                </dd>
              </div>
            </dl>
            <p className="fuel-hint">
              燃料从你的余额划转到该源账户，<b>不退回</b>；PIN 会按火力持续消耗该账户，烧完自动解除 PIN。
            </p>

            <div className="field">
              <label htmlFor={`fuel-amount-${sourceId}`}>添加燃料</label>
              <input
                id={`fuel-amount-${sourceId}`}
                type="text"
                inputMode="numeric"
                placeholder="例如 10"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (error) setError(null);
                }}
                disabled={busy}
                data-testid="fuel-amount"
              />
            </div>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setOpen(false)} disabled={busy}>
                关闭
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onAddFuel()}
                disabled={busy || !/^\d+$/.test(amount.trim()) || Number(amount) < 1}
                data-testid="fuel-submit"
              >
                {busy ? "提交中…" : "添加"}
              </button>
            </div>

            {canPin && (
              <div className="fuel-pin-box" data-testid="fuel-pin-box">
                <div className="field">
                  <label htmlFor={`fuel-rate-${sourceId}`}>PIN 火力（FUEL/天，整数 ≥1）</label>
                  <input
                    id={`fuel-rate-${sourceId}`}
                    type="text"
                    inputMode="numeric"
                    placeholder="例如 5"
                    value={rate}
                    onChange={(e) => {
                      setRate(e.target.value);
                      if (error) setError(null);
                    }}
                    disabled={busy}
                    data-testid="fuel-rate"
                  />
                </div>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      if (window.confirm("取消 PIN 后该源不再持续消耗燃料，排序也会回落。确定取消？")) {
                        void onSetPin(true);
                      }
                    }}
                    disabled={busy || state.pinRate === null}
                    data-testid="pin-clear"
                  >
                    取消 PIN
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void onSetPin(false)}
                    disabled={busy}
                    data-testid="pin-set"
                  >
                    {state.pinRate === null ? "PIN 该源" : "更新火力"}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <p className="form-error" role="alert" data-testid="fuel-error">
                {error}
              </p>
            )}
            {!address && <p className="fuel-hint">连接钱包后才能添加燃料{PIN_TAIL}</p>}
          </div>
        </div>
      )}
    </>
  );
}

/** 文案统一用大写 PIN（Kevin 2026-12-09）。 */
const PIN_TAIL = "或设置 PIN。";
