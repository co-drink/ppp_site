"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import CopyButton from "@/components/CopyButton";
import FuelIcon from "@/components/FuelIcon";
import SignInButton from "@/components/SignInButton";
import { shortAddress } from "@/lib/format";
import { hexEncode } from "@/lib/plain";

type Deposit = {
  txHash: string;
  usdcAmount: number;
  stars: number;
  tnt?: number; // 与 stars 同值的 FUEL 口径新字段（stars 保留给旧调用方）
  blockNumber: number | null;
  logIndex: number | null;
  createdAt: string;
};
type Stake = { sourceId: number; sourceName: string; amount: number; updatedAt: string };
type Me = {
  address: string;
  available: number;
  staked: number;
  total: number;
  deposits: Deposit[];
  stakes: Stake[];
};

const ERROR_TEXT: Record<string, string> = {
  UNAUTHENTICATED: "请先连接钱包",
  BAD_JSON: "请求体必须是 JSON",
  INVALID_TX_HASH: "tx hash 格式不对（0x + 64 位十六进制）",
  TX_NOT_FOUND: "链上找不到这笔交易",
  TX_REVERTED: "这笔交易失败了（reverted），不能入账",
  TOO_FEW_CONFIRMATIONS: "确认数不足，稍后再试",
  NOT_USDC: "这笔交易不是 USDC 转账",
  NOT_TREASURY: "这笔交易没有转给收款地址",
  WRONG_SENDER: "这笔交易不是你发出的，不能入账",
  TX_ALREADY_CLAIMED: "这笔交易已经入账过了",
  TREASURY_NOT_CONFIGURED: "收款地址未配置",
  RPC_UNAVAILABLE: "链节点暂不可用，请稍后再试",
  INSUFFICIENT_BALANCE: "可用燃料不足",
  INSUFFICIENT_STAKE: "该源上已加热的燃料不足",
  INVALID_AMOUNT: "金额必须是正数且最多 6 位小数",
  SOURCE_NOT_FOUND: "源不存在",
  INVALID_ID: "源 id 不合法",
  DB_ERROR: "数据库不可用",
};

const TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;

function fmtTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * /wallet 主体（客户端）：余额卡片 + 充值区 + 我的加热（可冷却）+ 最近充值。
 * 未登录时余额/加热/充值记录给出「连接钱包」引导，充值区照常可见（可先粘贴 tx hash）。
 */
export default function WalletPanel({
  address,
  treasury,
  fuelRate = 1000,
}: {
  address: string | null;
  treasury: string;
  /** 当前兑换率（1 USDC = fuelRate FUEL）；由 /wallet 服务端读 settings 后传入。 */
  fuelRate?: number;
}) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [txHash, setTxHash] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositMsg, setDepositMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [stakeInput, setStakeInput] = useState<Record<number, string>>({});
  const [stakeBusy, setStakeBusy] = useState<number | null>(null);
  const [stakeMsg, setStakeMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!address) {
      setMe(null);
      return;
    }
    try {
      const res = await fetch("/api/stars/me", { cache: "no-store" });
      if (res.status === 401) {
        setMe(null);
        setLoadErr(null);
        return;
      }
      const json = (await res.json()) as Me & { error?: string };
      if (!res.ok) {
        setLoadErr(ERROR_TEXT[json?.error ?? ""] ?? "余额读取失败");
        return;
      }
      setLoadErr(null);
      setMe(json);
    } catch {
      setLoadErr("网络错误，余额读取失败");
    }
  }, [address]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitDeposit = async () => {
    setDepositBusy(true);
    setDepositMsg(null);
    try {
      if (!address) {
        setDepositMsg({ kind: "err", text: ERROR_TEXT.UNAUTHENTICATED });
        return;
      }
      if (!TX_HASH_RE.test(txHash.trim())) {
        setDepositMsg({ kind: "err", text: ERROR_TEXT.INVALID_TX_HASH });
        return;
      }
      const res = await fetch("/api/stars/deposit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ txHash: txHash.trim() }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        confirmations?: number;
        credited?: number;
        balance?: number;
      };
      if (!res.ok) {
        const base = ERROR_TEXT[json?.error ?? ""] ?? `入账失败（${json?.error ?? res.status}）`;
        setDepositMsg({
          kind: "err",
          text: json?.error === "TOO_FEW_CONFIRMATIONS" ? `${base}（当前 ${json.confirmations}）` : base,
        });
        return;
      }
      setDepositMsg({ kind: "ok", text: `入账成功：+${json.credited} 燃料，当前可用 ${json.balance} 燃料` });
      setTxHash("");
      await load();
    } catch {
      setDepositMsg({ kind: "err", text: "网络错误，请重试" });
    } finally {
      setDepositBusy(false);
    }
  };

  const submitUnstake = async (sourceId: number, sourceName: string, held: number) => {
    setStakeBusy(sourceId);
    setStakeMsg(null);
    try {
      const raw = (stakeInput[sourceId] ?? "").trim();
      const amount = raw || String(held);
      const res = await fetch(`/api/sources/${sourceId}/unstake`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ amount }),
      });
      const json = (await res.json().catch(() => null)) as { error?: string; available?: number };
      if (!res.ok) {
        setStakeMsg({
          kind: "err",
          text: ERROR_TEXT[json?.error ?? ""] ?? `冷却失败（${json?.error ?? res.status}）`,
        });
        return;
      }
      setStakeMsg({ kind: "ok", text: `已为「${sourceName}」降低了 ${amount} 燃料当量的辐射值。` });
      setStakeInput((m) => ({ ...m, [sourceId]: "" }));
      await load();
      router.refresh();
    } catch {
      setStakeMsg({ kind: "err", text: "网络错误，请重试" });
    } finally {
      setStakeBusy(null);
    }
  };

  const needLogin = !address;

  return (
    <div>
      {/* ── 余额卡片 ── */}
      <div className="wallet-cards">
        <div className="wallet-card" data-testid="balance-available">
          <div className="label">可用</div>
          <div className="value">
            {me ? (
              <>
                {me.available} <FuelIcon />
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
        <div className="wallet-card" data-testid="balance-staked">
          <div className="label">已加热</div>
          <div className="value">
            {me ? (
              <>
                {me.staked} <FuelIcon />
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
        <div className="wallet-card" data-testid="balance-total">
          <div className="label">总计</div>
          <div className="value">
            {me ? (
              <>
                {me.total} <FuelIcon />
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
      </div>
      {needLogin && (
        <p className="chain-hint" data-testid="wallet-login-hint">
          未连接钱包：连接后显示余额、我的加热与充值记录。
        </p>
      )}
      {loadErr && (
        <p className="form-error" role="alert">
          {loadErr}
        </p>
      )}

      {/* ── 充值区 ── */}
      <section className="card" style={{ marginBottom: 22 }}>
        <h3 style={{ margin: 0, fontSize: 16 }}>充值 · 加热用燃料</h3>
        <p className="chain-hint">
          链：Base 主网（chainId 8453） · 币种：USDC（6 位小数） · 汇率：1 USDC ={" "}
          {fuelRate} <FuelIcon /> · 加热到源上随时可冷却，不消耗。
        </p>
        <div className="addr-box" data-testid="treasury-address">
          <span className="chain-hint" style={{ margin: 0 }}>
            收款地址
          </span>
          <code>{treasury || "（未配置 TREASURY_ADDRESS）"}</code>
          {treasury && <CopyButton code={hexEncode(treasury)} label="复制" />}
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <label htmlFor="deposit-tx">交易 tx hash</label>
          <input
            id="deposit-tx"
            data-testid="deposit-tx-input"
            type="text"
            placeholder="0x…（Base 上转 USDC 到收款地址的那笔交易）"
            value={txHash}
            onChange={(e) => setTxHash(e.target.value)}
          />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button
            className="btn btn-primary"
            type="button"
            data-testid="deposit-submit"
            disabled={depositBusy || !txHash}
            onClick={() => void submitDeposit()}
          >
            {depositBusy ? "验证中…" : "提交入账"}
          </button>
          {needLogin && <SignInButton label="连接钱包后入账" />}
        </div>
        {depositMsg && (
          <p className={depositMsg.kind === "ok" ? "form-ok" : "form-error"} role="alert" data-testid="deposit-msg">
            {depositMsg.text}
          </p>
        )}
      </section>

      {/* ── 我的加热 ── */}
      <section style={{ marginBottom: 22 }}>
        <h3 style={{ fontSize: 16, marginTop: 0 }}>我的加热</h3>
        <p className="chain-hint">该内容热度正在降低，散热导致逐渐沉寂。</p>
        {stakeMsg && (
          <p className={stakeMsg.kind === "ok" ? "form-ok" : "form-error"} role="alert" data-testid="stake-msg">
            {stakeMsg.text}
          </p>
        )}
        {!address ? (
          <p className="chain-hint">连接钱包后可查看并冷却。</p>
        ) : !me ? (
          <p className="chain-hint">加载中…</p>
        ) : me.stakes.length === 0 ? (
          <p className="chain-hint">还没有为任何源增加当量。去源卡片点火焰图标（增加当量）。</p>
        ) : (
          <div className="card-list" data-testid="stakes-list">
            {me.stakes.map((s) => (
              <div className="stake-row" key={s.sourceId}>
                <span className="grow">
                  {s.sourceName} ·{" "}
                  <span className="amount">
                    {s.amount} <FuelIcon />
                  </span>
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="数量（留空=全部）"
                  value={stakeInput[s.sourceId] ?? ""}
                  onChange={(e) => setStakeInput((m) => ({ ...m, [s.sourceId]: e.target.value }))}
                  style={{
                    width: 150,
                    padding: "6px 8px",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    background: "var(--card)",
                    color: "var(--fg)",
                  }}
                />
                <button
                  className="btn"
                  type="button"
                  disabled={stakeBusy === s.sourceId}
                  onClick={() => void submitUnstake(s.sourceId, s.sourceName, s.amount)}
                >
                  {stakeBusy === s.sourceId ? "冷却中…" : "❄️ 冷却"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── 最近充值 ── */}
      <section>
        <h3 style={{ fontSize: 16, marginTop: 0 }}>最近充值</h3>
        {!address ? (
          <p className="chain-hint">连接钱包后可查看充值记录。</p>
        ) : !me ? (
          <p className="chain-hint">加载中…</p>
        ) : me.deposits.length === 0 ? (
          <p className="chain-hint">暂无充值记录。</p>
        ) : (
          <div className="deposit-list" data-testid="deposits-list">
            {me.deposits.map((d) => (
              <div className="deposit-item" key={d.txHash}>
                <span style={{ color: "var(--green)", fontWeight: 600 }}>
                  +{d.tnt ?? d.stars} <FuelIcon />
                </span>
                <span>USDC {d.usdcAmount}</span>
                <code title={d.txHash}>{shortAddress(d.txHash) ?? d.txHash}</code>
                <span>{fmtTime(d.createdAt)}</span>
                {d.blockNumber !== null && <span>块 {d.blockNumber}</span>}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
