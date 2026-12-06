"use client";

/**
 * /admin 的「播放器（播听器）」区：`GET /api/admin/players` 拉全部（含 hidden），
 * 每行《编辑》→ 名称 / GitHub 仓库地址 / 平台多选 / 版本 / 状态（active 上架 · hidden 下架），
 * 保存走 `PATCH /api/admin/players/[id]`，成功后重拉列表（仓库变化会重算 slug）。
 *
 * 错误全部映射中文：`DUPLICATE_PLAYER` 带 `existingId` →「与已存在的播放器 #id（名字）重复」。
 * 样式只用 CSS Module（`admin-edit.module.css`）。
 */
import { useCallback, useEffect, useState } from "react";
import Icon from "./Icon";
import styles from "./admin-edit.module.css";
import { apiJson, fmtTime, playerErrorMessage, truncate } from "./admin-edit";
import { shortAddress } from "@/lib/format";

type AdminPlayer = {
  id: number;
  slug: string;
  name: string;
  platforms: string[];
  repo_url: string;
  version: string | null;
  status: string;
  submitted_by_address: string | null;
  created_at: string;
  downloadUrl?: string;
};

const PLATFORMS = ["macOS", "Windows", "Linux", "Android", "iOS"] as const;
const STATUSES = [
  { value: "active", label: "上架 active" },
  { value: "hidden", label: "下架 hidden" },
] as const;

function toList(r: { json: Record<string, unknown> | null }): AdminPlayer[] {
  const list = r.json?.players;
  return Array.isArray(list) ? (list as AdminPlayer[]) : [];
}

function PlayerEditor({ player, onChanged }: { player: AdminPlayer; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(player.name);
  const [repoUrl, setRepoUrl] = useState(player.repo_url);
  const [platforms, setPlatforms] = useState<string[]>(player.platforms ?? []);
  const [version, setVersion] = useState(player.version ?? "");
  const [status, setStatus] = useState(player.status === "hidden" ? "hidden" : "active");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const panelId = `player-editor-${player.id}`;

  function toggle() {
    const next = !open;
    if (next) {
      setName(player.name);
      setRepoUrl(player.repo_url);
      setPlatforms(player.platforms ?? []);
      setVersion(player.version ?? "");
      setStatus(player.status === "hidden" ? "hidden" : "active");
      setError(null);
      setOkMsg(null);
    }
    setOpen(next);
  }

  function togglePlatform(p: string) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return; // 提交中禁用按钮，防重复提交
    setBusy(true);
    setError(null);
    setOkMsg(null);
    try {
      const r = await apiJson(`/api/admin/players/${player.id}`, "PATCH", {
        name: name.trim(),
        repoUrl: repoUrl.trim(),
        platforms,
        version: version.trim(),
        status,
      });
      if (!r.ok) {
        setError(playerErrorMessage(r));
        return;
      }
      setOkMsg("已保存");
      onChanged();
    } finally {
      setBusy(false);
    }
  }

  const id = player.id;

  return (
    <>
      <button
        className={`btn ${styles.editBtn}`}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? `收起播放器 #${id} 的编辑` : `编辑播放器 #${id} ${player.name}`}
      >
        <Icon name={open ? "expand_less" : "expand_more"} size={18} />
        编辑
      </button>

      {open && (
        <div className={styles.editor} id={panelId} role="group" aria-label={`编辑播放器 #${id}`}>
          <p className={styles.editorTitle}>
            编辑播放器 #{id} · {player.name}（slug：{player.slug}）
          </p>

          <form className={styles.form} id={`player-form-${id}`} onSubmit={(e) => void save(e)}>
            <div className={styles.grid2}>
              <div className="field">
                <label htmlFor={`player-${id}-name`}>名称</label>
                <input
                  id={`player-${id}-name`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  required
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor={`player-${id}-version`}>版本（留空 = 清空）</label>
                <input
                  id={`player-${id}-version`}
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  maxLength={40}
                  autoComplete="off"
                  placeholder="1.2.3"
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor={`player-${id}-repo`}>GitHub 仓库地址</label>
              <input
                id={`player-${id}-repo`}
                type="url"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                maxLength={300}
                required
                inputMode="url"
                autoComplete="off"
                placeholder="https://github.com/<owner>/<repo>"
              />
            </div>

            <fieldset className={styles.choiceGroup}>
              <legend className={styles.legend}>平台（多选）</legend>
              <div className={styles.choices}>
                {PLATFORMS.map((p) => {
                  const on = platforms.includes(p);
                  return (
                    <label
                      key={p}
                      className={`${styles.choice}${on ? ` ${styles.choiceOn}` : ""}`}
                      htmlFor={`player-${id}-pf-${p}`}
                    >
                      <input
                        id={`player-${id}-pf-${p}`}
                        type="checkbox"
                        checked={on}
                        onChange={() => togglePlatform(p)}
                      />
                      {p}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className={styles.choiceGroup}>
              <legend className={styles.legend}>状态</legend>
              <div className={styles.choices}>
                {STATUSES.map((s) => {
                  const on = status === s.value;
                  return (
                    <label
                      key={s.value}
                      className={`${styles.choice}${on ? ` ${styles.choiceOn}` : ""}`}
                      htmlFor={`player-${id}-st-${s.value}`}
                    >
                      <input
                        id={`player-${id}-st-${s.value}`}
                        type="radio"
                        name={`player-status-${id}`}
                        checked={on}
                        onChange={() => setStatus(s.value)}
                      />
                      {s.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {error && (
              <div className={styles.error} role="alert">
                {error}
              </div>
            )}
            {okMsg && (
              <div className={styles.ok} role="status">
                {okMsg}
              </div>
            )}

            <div className={styles.actions}>
              <button className="btn btn-primary" type="submit" disabled={busy}>
                {busy ? "提交中…" : "保存"}
              </button>
              <button className="btn btn-ghost" type="button" onClick={toggle} disabled={busy}>
                收起
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

export default function AdminPlayersSection() {
  const [players, setPlayers] = useState<AdminPlayer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await apiJson("/api/admin/players", "GET");
    if (!r.ok) {
      setError(playerErrorMessage(r));
      return;
    }
    setError(null);
    setPlayers(toList(r));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="admin-section">
      <h2>播放器（播听器 · 全部状态：{players ? players.length : "…"}）</h2>

      {error && (
        <div className="form-error" style={{ marginBottom: 10 }}>
          {error}
        </div>
      )}

      {players === null ? (
        <div className={styles.loading}>加载中…</div>
      ) : players.length === 0 ? (
        <div className="notice">还没有播放器。</div>
      ) : (
        players.map((p) => (
          <div className="admin-row" key={p.id}>
            <div className="grow">
              <div className={styles.rowHead}>
                <strong>
                  #{p.id} {p.name}
                </strong>
                <span
                  className={`${styles.badge} ${p.status === "active" ? styles.badgeActive : styles.badgeHidden}`}
                >
                  {p.status === "active" ? "上架 active" : "下架 hidden"}
                </span>
                <span className="muted">
                  {[
                    p.slug,
                    (p.platforms ?? []).join(" / ") || "无平台",
                    p.version ? `v${p.version}` : null,
                    shortAddress(p.submitted_by_address) ?? "团队录入",
                    fmtTime(p.created_at),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <div className={styles.url}>{truncate(p.repo_url, 120)}</div>
            </div>
            <PlayerEditor player={p} onChanged={() => void load()} />
          </div>
        ))
      )}
    </section>
  );
}
