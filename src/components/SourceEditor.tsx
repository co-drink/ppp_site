"use client";

/**
 * 媒体源行内「编辑」面板（/admin）：
 *   · 字段：名称 / 订阅地址 url / 描述 / 风险等级；
 *   · 两个动作：《保存》（纯字段更新）与《保存并重新发布》（`republish: true`，
 *     按钮带副标「重新抓取并生成新链接」）；
 *   · 重新发布成功 → 就地展示新导入链（截断 + 复制）、sha256 前 8 位、rate；
 *     `hashReason` 非空 → 黄色警告「内容抓取失败（原因），已保存字段但未生成新链接」；
 *   · 错误全部映射中文；409 重复地址反查既有行 id →「该地址已存在（源 #id）」。
 *
 * 样式只用本组件的 CSS Module（`admin-edit.module.css`），不碰 globals.css。
 */
import { useEffect, useRef, useState } from "react";
import CopyButton from "./CopyButton";
import Icon from "./Icon";
import styles from "./admin-edit.module.css";
import { hexEncode } from "@/lib/plain";
import { rateLabel } from "@/lib/ppp-uri";
import {
  apiJson,
  findDuplicateSourceId,
  isDuplicateUrl,
  sourceErrorMessage,
  truncate,
} from "./admin-edit";

export type EditableSource = {
  id: number;
  name: string;
  protocol: string | null;
  url: string;
  content_type: string | null;
  description: string | null;
  risk_level: string;
  status?: string | null;
  rate?: string | null;
  submitted_by_address?: string | null;
  created_at?: string;
  approved_at?: string | null;
};

type RepublishResult = {
  importUri: string;
  sha256: string | null;
  rate: string | null;
  hashReason: string | null;
};

export default function SourceEditor({
  source,
  onChanged,
  defaultOpen = false,
}: {
  source: EditableSource;
  /** 保存后刷新父级列表（active/rejected 走客户端 refetch，pending 走 router.refresh）。 */
  onChanged?: () => void;
  /** 来自 `?edit=<sourceId>`：初始即展开面板并滚动到可见（管理页「编辑入口」深链用）。 */
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [name, setName] = useState(source.name);
  const [url, setUrl] = useState(source.url);
  const [description, setDescription] = useState(source.description ?? "");
  const [risk, setRisk] = useState(source.risk_level === "gray" ? "gray" : "safe");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [result, setResult] = useState<RepublishResult | null>(null);

  const panelId = `src-editor-${source.id}`;

  // 深链 `?edit=<id>`（源卡片管理员入口 → /admin?edit=<id>）：
  //   ① editId 晚到（active/rejected 列表是客户端拉取）时补一次展开；
  //   ② 面板可见后滚动到视口中间 —— 用 instant：html 上有 scroll-behavior:smooth，
  //      behavior:"auto" 会继承成平滑动画，深链打开必须立刻可见（量 DOM 时不等动画）；
  //   ③ scrolledRef 保证只滚一次，用户之后手动收起/展开不会被再拽回。
  const scrolledForDeepLink = useRef(false);
  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);
  useEffect(() => {
    if (!defaultOpen || !open || scrolledForDeepLink.current) return;
    scrolledForDeepLink.current = true;
    const el = document.getElementById(panelId);
    if (!el) return;
    // 同步滚（不用 rAF）：后台标签页里 requestAnimationFrame 可能被节流/暂停，
    // 深链展开必须当场可见；scrollIntoView 自己会强制一次布局，无需等帧。
    el.scrollIntoView({ block: "center", behavior: "instant" });
  }, [defaultOpen, open, panelId]);

  function toggle() {
    const next = !open;
    if (next) {
      // 重新打开时以最新行数据初始化（保存后父级已刷新）
      setName(source.name);
      setUrl(source.url);
      setDescription(source.description ?? "");
      setRisk(source.risk_level === "gray" ? "gray" : "safe");
      setError(null);
      setOkMsg(null);
      setResult(null);
    }
    setOpen(next);
  }

  async function save(republish: boolean) {
    if (busy) return; // 提交中禁用按钮，双击也不会重复提交
    setBusy(true);
    setError(null);
    setOkMsg(null);
    setResult(null);
    try {
      const r = await apiJson(`/api/admin/sources/${source.id}`, "PATCH", {
        action: "update",
        name: name.trim(),
        url: url.trim(),
        description,
        riskLevel: risk,
        ...(republish ? { republish: true } : {}),
      });
      if (!r.ok) {
        if (isDuplicateUrl(r)) {
          // 接口没回 existingId：按提交的地址反查既有行，补上 #id
          setError(sourceErrorMessage(r, await findDuplicateSourceId(url.trim())));
        } else {
          setError(sourceErrorMessage(r));
        }
        return;
      }
      const j = r.json ?? {};
      const hashReason = typeof j.hashReason === "string" && j.hashReason ? j.hashReason : null;
      const importUri = typeof j.importUri === "string" ? j.importUri : "";
      if (j.republished === true) {
        setResult({
          importUri,
          sha256: typeof j.sha256 === "string" ? j.sha256 : null,
          rate: typeof j.rate === "string" ? j.rate : null,
          hashReason,
        });
        setOkMsg(
          hashReason
            ? "字段已保存（重新发布未完成，见下方黄色警告）"
            : "已保存并重新发布"
        );
      } else {
        setOkMsg("已保存（纯字段更新，未重新发布）");
      }
      onChanged?.();
    } finally {
      setBusy(false);
    }
  }

  const id = source.id;

  return (
    <>
      <button
        className={`btn ${styles.editBtn}`}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? `收起源 #${id} 的编辑` : `编辑源 #${id} ${source.name}`}
      >
        <Icon name={open ? "expand_less" : "expand_more"} size={18} />
        编辑
      </button>

      {open && (
        <div className={styles.editor} id={panelId} role="group" aria-label={`编辑源 #${id}`}>
          <p className={styles.editorTitle}>
            编辑源 #{id} · {source.name}
          </p>

          <form
            className={styles.form}
            id={`src-form-${id}`}
            onSubmit={(e) => {
              e.preventDefault();
              void save(false);
            }}
          >
          <div className={styles.grid2}>
            <div className="field">
              <label htmlFor={`src-${id}-name`}>名称</label>
              <input
                id={`src-${id}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
                required
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor={`src-${id}-risk`}>风险等级</label>
              <select
                id={`src-${id}-risk`}
                value={risk}
                onChange={(e) => setRisk(e.target.value)}
              >
                <option value="safe">safe（安全）</option>
                <option value="gray">gray（灰）</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor={`src-${id}-url`}>媒体源原始地址（https 绝对地址）</label>
            <input
              id={`src-${id}-url`}
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              maxLength={500}
              required
              inputMode="url"
              autoComplete="off"
              placeholder="https://…"
            />
          </div>

          <div className="field">
            <label htmlFor={`src-${id}-desc`}>描述（留空 = 清空）</label>
            <textarea
              id={`src-${id}-desc`}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={2000}
            />
          </div>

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

          {result && !result.hashReason && result.importUri && (
            <div className={styles.result}>
              <div className={styles.resultTitle}>新导入链（已重新发布）</div>
              <div className={styles.uriRow}>
                <code className={styles.uri} title={result.importUri}>
                  {truncate(result.importUri, 72)}
                </code>
                <CopyButton code={hexEncode(result.importUri)} label="复制导入链" />
              </div>
              <div className={styles.meta}>
                <span>
                  sha256 <code>{result.sha256 ? result.sha256.slice(0, 8) : "—"}</code>
                </span>
                <span>
                  rate <code>{result.rate ?? "—"}</code>
                  {" · "}
                  {result.rate ? rateLabel(result.rate) : "未分级"}
                </span>
              </div>
            </div>
          )}

          {result?.hashReason && (
            <div className={styles.warn} role="alert">
              内容抓取失败（{result.hashReason}），已保存字段但未生成新链接
            </div>
          )}

          <div className={styles.actions}>
            <button
              className="btn"
              type="submit"
              disabled={busy}
            >
              {busy ? "提交中…" : "保存"}
            </button>
            <button
              className={`btn btn-primary ${styles.republish}`}
              type="button"
              disabled={busy}
              onClick={() => void save(true)}
            >
              <span>保存并重新发布</span>
              <span className={styles.sub}>重新抓取并生成新链接</span>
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
