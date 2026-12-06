"use client";

/**
 * /admin 的「媒体源列表」区（active + rejected，客户端拉取）：
 * 每行一个《编辑》（`SourceEditor`：字段保存 / 保存并重新发布）。
 * pending 行在 `AdminPanel` 里直接渲染同一个 `SourceEditor`。
 */
import { useCallback, useEffect, useState } from "react";
import SourceEditor, { type EditableSource } from "./SourceEditor";
import styles from "./admin-edit.module.css";
import { apiJson, fmtTime, sourceErrorMessage, truncate, type ApiJson } from "./admin-edit";
import { shortAddress } from "@/lib/format";
import { ratingBadge } from "@/lib/ppp-uri";

function protocolLabel(protocol: string | null): string {
  if (!protocol) return "自动识别";
  if (protocol === "l0") return "PPP L0";
  if (protocol === "hpp") return "HPP";
  return protocol.toUpperCase();
}

function toList(r: ApiJson): EditableSource[] {
  const list = r.json?.sources;
  return Array.isArray(list) ? (list as EditableSource[]) : [];
}

function SourceRow({
  s,
  onChanged,
  defaultOpen,
}: {
  s: EditableSource;
  onChanged: () => void;
  /** `?edit=<id>` 命中本行时初始展开（深链由 AdminPanel 用 useSearchParams 读出后下传）。 */
  defaultOpen?: boolean;
}) {
  return (
    <div className="admin-row">
      <div className="grow">
        <div className={styles.rowHead}>
          <strong>
            #{s.id} {s.name}
          </strong>
          <span className="muted">
            {[
              protocolLabel(s.protocol),
              s.content_type,
              s.risk_level,
              s.rate ? ratingBadge(s.rate) : null,
              shortAddress(s.submitted_by_address) ?? "匿名",
              fmtTime(s.created_at),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <div className={styles.url}>{s.url}</div>
        {s.description ? (
          <div className="muted">{truncate(s.description, 160)}</div>
        ) : null}
      </div>
      <SourceEditor source={s} onChanged={onChanged} defaultOpen={defaultOpen} />
    </div>
  );
}

/**
 * @param editId `?edit=<sourceId>`：命中 active / rejected 列表里的源时，该行编辑器
 *   初始即展开并滚动到可见（pending 行在 AdminPanel 里同口径处理）。id 不在本区
 *   时什么都不做 —— /admin 是单页全状态展示（pending + active + rejected 同屏），
 *   不存在「切 tab」的问题，三个状态里总有一个命中。
 */
export default function AdminSourcesSection({ editId = null }: { editId?: number | null }) {
  const [active, setActive] = useState<EditableSource[] | null>(null);
  const [rejected, setRejected] = useState<EditableSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [a, rj] = await Promise.all([
      apiJson("/api/admin/sources?status=active", "GET"),
      apiJson("/api/admin/sources?status=rejected", "GET"),
    ]);
    const bad = !a.ok ? a : !rj.ok ? rj : null;
    if (bad) {
      setError(sourceErrorMessage(bad));
      return;
    }
    setError(null);
    setActive(toList(a));
    setRejected(toList(rj));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      {error && (
        <div className="form-error" style={{ marginBottom: 10 }}>
          列表加载失败：{error}
        </div>
      )}

      <section className="admin-section">
        <h2>媒体源 · 已上线（active：{active ? active.length : "…"}）</h2>
        {active === null ? (
          <div className={styles.loading}>加载中…</div>
        ) : active.length === 0 ? (
          <div className="notice">没有 active 源。</div>
        ) : (
          active.map((s) => (
            <SourceRow
              key={s.id}
              s={s}
              onChanged={() => void load()}
              defaultOpen={editId === s.id}
            />
          ))
        )}
      </section>

      <section className="admin-section">
        <h2>媒体源 · 已拒绝（rejected：{rejected ? rejected.length : "…"}）</h2>
        {rejected === null ? (
          <div className={styles.loading}>加载中…</div>
        ) : rejected.length === 0 ? (
          <div className="notice">没有被拒绝的源。</div>
        ) : (
          rejected.map((s) => (
            <SourceRow
              key={s.id}
              s={s}
              onChanged={() => void load()}
              defaultOpen={editId === s.id}
            />
          ))
        )}
      </section>
    </div>
  );
}
