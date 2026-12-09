"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import SignInButton from "@/components/SignInButton";
import Icon from "@/components/Icon";
import FuelIcon from "@/components/FuelIcon";

/** 当量数字格式：整数不带小数（`12`、`0`），小数最多两位（`12.5`、`12.55`）；卡上不写单位。 */
function formatTnt(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  // toFixed(2) 后去掉末尾多余的 0：12.50 → 12.5
  return rounded.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * 源卡片上的「增加当量」入口（内部仍是 stake/unstake 语义，只改用户可见口径）：
 *   卡片上是「火焰图标 + 当量数字」按钮（结构同播放器的 `.vote-btn` / `.vote-count`：
 *   自适应宽、44 高、数字 `tabular-nums`；**卡上只写数值不写单位**，单位留在弹窗里）。
 *   未登录 → 引导连接钱包（引导条旁仍保留按钮与数字）；已登录 → 弹窗输入数量（显示可用余额）
 *   → 提交成功后先用响应里的 `trustWeight` 就地改本卡数字，再 `router.refresh()` 让列表重排。
 */
export default function StakeButton({
  sourceId,
  sourceName,
  address,
  tnt,
}: {
  sourceId: number;
  sourceName: string;
  address: string | null;
  /** 当前该源的总当量 = `sources.trust_weight`（numeric → number）。 */
  tnt: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [askLogin, setAskLogin] = useState(false);
  const [amount, setAmount] = useState("");
  const [available, setAvailable] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  /** 质押成功后用接口返回的 `trustWeight` 就地覆盖（不等 refresh 时序）；失败路径不写它。 */
  const [tntOverride, setTntOverride] = useState<number | null>(null);

  const ERROR_TEXT: Record<string, string> = {
    INSUFFICIENT_BALANCE: "可用燃料不足",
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
        text: `已为「${sourceName}」提高了 ${amount} 燃料当量的辐射值。`,
      });
      setAvailable(typeof json.available === "number" ? json.available : null);
      // 就地更新本卡数字：直接用接口返回的新 trustWeight，不依赖 router.refresh() 的重渲染时序。
      if (typeof json.trustWeight === "number") setTntOverride(json.trustWeight);
      setAmount("");
      router.refresh(); // 服务端列表按新 trust_weight 重排
    } catch {
      setMsg({ kind: "err", text: "网络错误，请重试" });
    } finally {
      setBusy(false);
    }
  };

  // 卡上可见的当量数字：先用质押成功后就地写入的覆盖值，否则用 prop（refresh 后的服务端值）。
  const tntText = formatTnt(tntOverride ?? tnt);
  const heatLabel = `增加当量（当前 ${tntText}）`;
  // 有当量（> 0）→ data-has="true" 给按钮有色底（见 globals.css）；= 0 → "false" 保持描边弱样式。
  const hasHeat = (tntOverride ?? tnt) > 0;
  const heatButton = (
    <button
      className="heat-btn"
      type="button"
      onClick={() => void openDialog()}
      aria-label={heatLabel}
      title={heatLabel}
      data-testid="source-heat-btn"
      data-has={hasHeat ? "true" : "false"}
    >
      <Icon name="local_fire_department" size={20} />
      <span className="heat-count" data-testid="source-heat-count">
        {tntText}
      </span>
    </button>
  );

  if (askLogin) {
    // 未登录：引导条 + 数字仍在（同一 .card-head-actions 行内并排，放不下就换行，不挤压不溢出）。
    return (
      <>
        <span className="auth-bar">
          <SignInButton label="连接钱包后加热" />
          <span className="auth-note">加热需要先连接钱包</span>
        </span>
        {heatButton}
      </>
    );
  }

  return (
    <>
      {heatButton}
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>增加当量 ·「{sourceName}」</h3>
            <p className="chain-hint">
              可用余额：
              <strong data-testid="stake-available">
                {available === null ? (
                  "读取中…"
                ) : (
                  <>
                    {available} <FuelIcon />
                  </>
                )}
              </strong>
              <br />
              加热后随时可冷却，燃料不消耗。
            </p>
            <p className="chain-hint">该内容热度正在升高，吸热导致趋于剧烈。</p>
            <div className="field">
              <label htmlFor={`stake-amount-${sourceId}`}>
                数量（<FuelIcon />）
              </label>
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
