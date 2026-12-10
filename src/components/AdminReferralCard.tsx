"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * 管理后台：邀请返点配置卡片（级数 / 首级比例 / 每级递减）。
 *
 * 三格都是**基点**输入（10000 = 100%）：首级默认 1000 = 10%，递减默认 3000 = 上一级的 30%。
 * 保存后回读库里的值，并把「实际生效的比例表」直接算给管理员看，避免只看到 bp 没概念。
 */
type Config = { levels: number; l1Bp: number; decayBp: number };

const DEFAULTS: Config = { levels: 5, l1Bp: 1000, decayBp: 3000 };

function pct(bp: number): string {
  const v = (bp / 100).toFixed(bp % 100 === 0 ? 0 : 2);
  return `${v}%`;
}

/** 逐级比例表（与 `src/lib/referral.ts#payReferralRebates` 同一算法）。 */
function ladder(cfg: Config): Array<{ level: number; bp: number }> {
  const out: Array<{ level: number; bp: number }> = [];
  let rate = cfg.l1Bp / 10000;
  for (let i = 1; i <= cfg.levels; i += 1) {
    out.push({ level: i, bp: Math.round(rate * 10000) });
    rate *= cfg.decayBp / 10000;
  }
  return out;
}

export default function AdminReferralCard() {
  const [cfg, setCfg] = useState<Config>(DEFAULTS);
  const [maxLevels, setMaxLevels] = useState(10);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/settings/referral", { cache: "no-store" });
      const data = (await res.json()) as Partial<Config> & { maxLevels?: number; message?: string };
      if (!res.ok) {
        setMsg({ kind: "err", text: data.message ?? "读取失败" });
        return;
      }
      setCfg({
        levels: Number(data.levels ?? DEFAULTS.levels),
        l1Bp: Number(data.l1Bp ?? DEFAULTS.l1Bp),
        decayBp: Number(data.decayBp ?? DEFAULTS.decayBp),
      });
      if (data.maxLevels) setMaxLevels(data.maxLevels);
    } catch {
      setMsg({ kind: "err", text: "网络错误" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/settings/referral", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cfg),
      });
      const data = (await res.json()) as Partial<Config> & { message?: string };
      if (!res.ok) {
        setMsg({ kind: "err", text: data.message ?? "保存失败" });
        return;
      }
      // 回读值：以库里为准
      setCfg({
        levels: Number(data.levels ?? cfg.levels),
        l1Bp: Number(data.l1Bp ?? cfg.l1Bp),
        decayBp: Number(data.decayBp ?? cfg.decayBp),
      });
      setMsg({ kind: "ok", text: "已保存" });
    } catch {
      setMsg({ kind: "err", text: "网络错误" });
    } finally {
      setBusy(false);
    }
  }, [cfg]);

  const table = ladder(cfg);

  return (
    <section className="card admin-referral" data-testid="admin-referral">
      <h2 className="card-title">邀请返点</h2>
      <p className="page-sub">
        被邀请人充值（USDC → FUEL）时，沿邀请链向上分润；比例逐级递减，FUEL 不足 1 按 1 算。
      </p>

      <div className="admin-referral-form">
        <label>
          <span>层数</span>
          <input
            type="number"
            min={1}
            max={maxLevels}
            value={cfg.levels}
            onChange={(e) => setCfg({ ...cfg, levels: Number(e.target.value) })}
            data-testid="referral-levels"
          />
        </label>
        <label>
          <span>第 1 层比例（基点，10000 = 100%）</span>
          <input
            type="number"
            min={1}
            max={10000}
            value={cfg.l1Bp}
            onChange={(e) => setCfg({ ...cfg, l1Bp: Number(e.target.value) })}
            data-testid="referral-l1"
          />
        </label>
        <label>
          <span>每层递减（基点，3000 = 上一层的 30%）</span>
          <input
            type="number"
            min={0}
            max={10000}
            value={cfg.decayBp}
            onChange={(e) => setCfg({ ...cfg, decayBp: Number(e.target.value) })}
            data-testid="referral-decay"
          />
        </label>
        <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy}>
          {busy ? "保存中…" : "保存"}
        </button>
      </div>

      {msg && (
        <p className={msg.kind === "ok" ? "form-ok" : "form-error"} role="status">
          {msg.text}
        </p>
      )}

      <p className="admin-referral-ladder" data-testid="referral-ladder">
        生效比例：
        {table.map((t) => (
          <span key={t.level} className="admin-referral-chip">
            L{t.level} {pct(t.bp)}
          </span>
        ))}
      </p>
    </section>
  );
}
