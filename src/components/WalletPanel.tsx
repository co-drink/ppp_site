"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import CopyButton from "@/components/CopyButton";
import FuelIcon from "@/components/FuelIcon";
import Icon from "@/components/Icon";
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
type FuelRow = { sourceId: number; sourceName: string; amount: number; updatedAt: string };
type Me = {
  address: string;
  available: number;
  /** 质押通道已退役，恒 0（保留字段不破坏旧调用方）。 */
  staked: number;
  total: number;
  deposits: Deposit[];
  /** 我给各源添加过的燃料（fuel_add 聚合，只读）。 */
  fuel: FuelRow[];
  stakes: FuelRow[];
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
/** 「最近充值」默认只露 5 条，其余折叠。 */
const RECENT_LIMIT = 5;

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
 * /my（原 /wallet）主体（客户端）：
 *   ① 余额三卡（可用 / 已投入燃料 / 总计）+ 「充值」按钮
 *   ② 充值表单**收进模态框**（收款地址 + tx hash），正文版面只留一个按钮
 *   ③ 我的燃料投入（只读）
 *   ④ 最近充值（默认 5 条，可展开全部）
 *
 * 未登录时余额与列表给「连接钱包」引导；充值按钮仍然可点，框内提示先连钱包。
 */
export default function WalletPanel({
  address,
  treasury,
  fuelRate = 1000,
}: {
  address: string | null;
  treasury: string;
  /** 当前兑换率（1 USDC = fuelRate FUEL）；由 /my 服务端读 settings 后传入。 */
  fuelRate?: number;
}) {
  const [me, setMe] = useState<Me | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [txHash, setTxHash] = useState("");
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositMsg, setDepositMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [depositOpen, setDepositOpen] = useState(false);
  const [showAllDeposits, setShowAllDeposits] = useState(false);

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

  // 模态框：Esc 关闭
  useEffect(() => {
    if (!depositOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDepositOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [depositOpen]);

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

  const needLogin = !address;
  const fuelTotal = (me?.fuel ?? []).reduce((n, f) => n + f.amount, 0);
  const deposits = me?.deposits ?? [];
  const visibleDeposits = showAllDeposits ? deposits : deposits.slice(0, RECENT_LIMIT);

  return (
    <div>
      {/* ── 余额 ── */}
      <div className="wallet-cards">
        <div className="wallet-card" data-testid="balance-available">
          <div className="label">可用</div>
          <div className="value">{me ? <>{me.available} <FuelIcon /></> : "—"}</div>
        </div>
        <div className="wallet-card" data-testid="balance-staked">
          <div className="label">已投入燃料</div>
          <div className="value">{me ? <>{fuelTotal} <FuelIcon /></> : "—"}</div>
        </div>
        <div className="wallet-card" data-testid="balance-total">
          <div className="label">总计</div>
          <div className="value">{me ? <>{me.total} <FuelIcon /></> : "—"}</div>
        </div>
      </div>

      {/* ── 操作行：充值（开模态框） ── */}
      <div className="my-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setDepositMsg(null);
            setDepositOpen(true);
          }}
          data-testid="deposit-open"
        >
          充值
        </button>
        {needLogin ? (
          <SignInButton label="连接钱包" />
        ) : (
          <span className="chain-hint" style={{ margin: 0 }} data-testid="my-address">
            {shortAddress(address) ?? address}
          </span>
        )}
      </div>

      {needLogin && (
        <p className="chain-hint" data-testid="wallet-login-hint">
          未连接钱包：连接后可查看余额、我的燃料投入与充值记录。
        </p>
      )}
      {loadErr && (
        <p className="form-error" role="alert">
          {loadErr}
        </p>
      )}

      {/* ── 充值模态框 ── */}
      {depositOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDepositOpen(false);
          }}
        >
          <div
            className="modal deposit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="deposit-title"
            data-testid="deposit-modal"
          >
            <h3 id="deposit-title">充值</h3>
            <p className="chain-hint">
              链：Base 主网（chainId 8453） · 币种：USDC（6 位小数） · 汇率：1 USDC = {fuelRate}{" "}
              <FuelIcon />。
              <br />
              先转 USDC 到下面的收款地址，再把那笔交易的 hash 填进来入账。燃料用于添加 / 维持 PIN，
              「添加燃料」不退。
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
                onChange={(e) => {
                  setTxHash(e.target.value);
                  if (depositMsg) setDepositMsg(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && txHash && !depositBusy) {
                    e.preventDefault();
                    void submitDeposit();
                  }
                }}
              />
            </div>

            {depositMsg && (
              <p
                className={depositMsg.kind === "ok" ? "form-ok" : "form-error"}
                role="alert"
                data-testid="deposit-msg"
              >
                {depositMsg.text}
              </p>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                onClick={() => setDepositOpen(false)}
                disabled={depositBusy}
              >
                关闭
              </button>
              {needLogin ? (
                <SignInButton label="连接钱包后入账" />
              ) : (
                <button
                  className="btn btn-primary"
                  type="button"
                  data-testid="deposit-submit"
                  disabled={depositBusy || !txHash}
                  onClick={() => void submitDeposit()}
                >
                  {depositBusy ? "验证中…" : "提交入账"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 我的燃料投入（只读：燃料已划转到源账户，不退） ── */}
      <section className="card my-section">
        <h2 className="my-section-title">我的燃料投入</h2>
        <p className="chain-hint">
          燃料从你的余额划转到各源账户后<b>不再退回</b>；PIN 的源会持续消耗该账户，烧完自动解除 PIN。
        </p>
        {!address ? (
          <p className="chain-hint">连接钱包后可查看。</p>
        ) : !me ? (
          <p className="chain-hint">加载中…</p>
        ) : (me.fuel ?? []).length === 0 ? (
          <p className="chain-hint">
            还没有为任何源添加燃料。
            <Link className="my-cta" href="/">
              去媒体源
            </Link>
          </p>
        ) : (
          <div className="card-list" data-testid="fuel-list">
            {(me.fuel ?? []).map((s) => (
              <div className="stake-row" key={s.sourceId}>
                <span className="grow">
                  {s.sourceName} ·{" "}
                  <span className="amount">
                    {s.amount} <FuelIcon />
                  </span>
                </span>
                <span className="chain-hint">{fmtTime(s.updatedAt)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── 最近充值 ── */}
      <section className="card my-section">
        <h2 className="my-section-title">最近充值</h2>
        {!address ? (
          <p className="chain-hint">连接钱包后可查看充值记录。</p>
        ) : !me ? (
          <p className="chain-hint">加载中…</p>
        ) : deposits.length === 0 ? (
          <p className="chain-hint">暂无充值记录。</p>
        ) : (
          <>
            <div className="deposit-list" data-testid="deposits-list">
              {visibleDeposits.map((d) => (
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
            {deposits.length > RECENT_LIMIT && (
              <button
                type="button"
                className="my-more"
                onClick={() => setShowAllDeposits((v) => !v)}
                data-testid="deposits-toggle"
              >
                {showAllDeposits ? "收起" : `展开全部（${deposits.length}）`}
                <Icon name={showAllDeposits ? "expand_less" : "expand_more"} size={18} />
              </button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
