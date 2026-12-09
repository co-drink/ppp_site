"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import FuelIcon from "@/components/FuelIcon";
import { useToast } from "@/components/Toast";

/**
 * 媒体源卡片上的「添加备用域名」入口（v1.1 `m=` 参数）。
 *
 * - 视觉：**加号占位图标**（Material Symbols `add`），44×44 触控区、无可见文字；
 *   只有**登录用户**才会被服务端渲染出来（`SourcesTab` 里 `canAddMirror = !!address`）。
 * - 点击拉起模态框：填入**备用域名**（如 `hm75.iddprxiou.cc`，也可粘贴 `https://hm75.iddprxiou.cc`），
 *   服务端归一成裸域名后存储，按斐波那契档扣 FUEL；**不校验镜像内容**（Kevin 裁定，风险自担）。
 *   成功后 `router.refresh()` ⇒ 服务端重算导入深链，卡片上的 `ppp://` 立刻带上 `&m=`。
 * - 归一与校验在服务端（剥协议、判非法标签、拒 IP）；本组件只做「像不像域名」的前置提示，
 *   错误一律显示在模态框内原位（不靠 toast 一闪而过）。
 * - 费用**扣了不退**（删备域/删源都不退），所以提交前必须让用户看见这次要花多少。
 */

type Props = {
  /** 站内源 id（`sources.id`）。 */
  sourceId: number;
  sourceName: string;
  /** 本次（第 n 条）要花的 FUEL，服务端算好传入。 */
  nextFee: number;
  /** 该源现有备用域名（含 id，供有权限者移除）。 */
  mirrors: Array<{ id: number; host: string }>;
  /** 是否可移除：仅该源发布者本人或管理员（服务端同样校验）。 */
  canRemove: boolean;
  /** 是否已登录：未登录也能看列表，但不渲染添加表单（点了只会 401）。 */
  loggedIn: boolean;
};

type ApiError = { error?: string; message?: string; available?: number; required?: number };

/** 服务端没回文案时的兜底（正常路径都由 `message` 覆盖，这里防旧版后端 / 代理截断）。 */
const CODE_TEXT: Record<string, string> = {
  MIRROR_UNVERIFIABLE: "该源没有登记内容哈希，无法生成带备用域名的地址",
  MIRROR_EXISTS: "该备用域名已存在",
  MIRROR_LIMIT: "备用域名已达上限（20 个）",
  MIRROR_TOO_LONG: "加入这条后导入地址会超过 2048 字符，请减少备用域名",
  INVALID_MIRROR_URL: "域名格式不正确",
};

export default function MirrorDialog({ sourceId, sourceName, nextFee, mirrors, canRemove, loggedIn }: Props) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** 正在删除的镜像 id / 待二次确认的 id（删了钱不退，必须点两下）。 */
  const [removing, setRemoving] = useState<number | null>(null);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const toast = useToast();
  const router = useRouter();

  // 打开：锁 body 滚动 + 焦点进输入框；关闭：恢复滚动 + 焦点还给加号按钮。
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    inputRef.current?.focus();
    return () => {
      document.body.style.overflow = prevOverflow;
      const btn = btnRef.current;
      if (btn && document.contains(btn)) btn.focus();
    };
  }, [open]);

  // Esc 关闭（提交中不响应，避免「请求还在飞、框已没了」）
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape" || submitting) return;
      e.preventDefault();
      setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, submitting]);

  function openDialog() {
    setValue("");
    setError(null);
    setSubmitting(false);
    setConfirmId(null);
    setOpen(true);
  }

  /** 移除一条备用域名：软删、**不退费**，所以先要一次明确确认。 */
  async function onRemove(id: number) {
    setRemoving(id);
    setError(null);
    try {
      const res = await fetch(`/api/sources/${sourceId}/mirrors/${id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as ApiError;
      if (!res.ok) {
        if (res.status === 401) {
          setError("请先连接钱包");
        } else {
          setError(data.message || CODE_TEXT[data.error ?? ""] || "移除失败，请稍后重试");
        }
        return;
      }
      toast.notify("已移除该备用域名（已扣费用不退）", "ok");
      setConfirmId(null);
      router.refresh();
    } catch {
      setError("网络异常，请重试");
    } finally {
      setRemoving(null);
    }
  }

  // 遮罩关闭：起点就在遮罩上才算（从面板里拖出来松手不误关）
  function onBackdropMouseDown(e: MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || submitting) return;
    setOpen(false);
  }

  async function onSubmit() {
    const url = value.trim();
    if (!url) {
      setError("请填入备用域名");
      return;
    }
    // 只做「看起来像域名」的前置拦截；真正的归一（剥协议 / 判非法标签）在服务端做。
    const bare = url.replace(/^https:\/\//i, "").replace(/\/+$/, "");
    if (!bare || /[/?#@\s]/.test(bare) || !bare.includes(".")) {
      setError("请填域名本身，例如 hm75.example.cc（可带 https://，不要带路径）");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/sources/${sourceId}/mirrors`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = (await res.json().catch(() => ({}))) as ApiError & { ok?: boolean; feePaid?: number };
      if (!res.ok) {
        if (res.status === 401) {
          setError("请先连接钱包，再添加备用域名");
        } else if (data.error === "INSUFFICIENT_BALANCE") {
          const have = typeof data.available === "number" ? `当前 ${data.available} 燃料` : "余额不足";
          const need = typeof data.required === "number" ? `需要 ${data.required} 燃料` : "";
          setError(`燃料不足（${have}${need ? `，${need}` : ""}）`);
        } else {
          setError(data.message || CODE_TEXT[data.error ?? ""] || "添加失败，请稍后重试");
        }
        return;
      }
      const paid = typeof data.feePaid === "number" ? data.feePaid : nextFee;
      toast.notify(`备用域名已添加（-${paid} 燃料），请重新导入播放器`, "ok");
      setOpen(false);
      router.refresh();
    } catch {
      setError("网络异常，请重试");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <span className="add-mirror">
      <button
        ref={btnRef}
        type="button"
        className="import-uri-btn mirror-info-btn"
        aria-label="备用域名"
        title={mirrors.length > 0 ? `备用域名（已有 ${mirrors.length} 个）` : "备用域名"}
        data-testid="source-mirror-info"
        onClick={openDialog}
      >
        <Icon name="info" size={16} />
      </button>

      {open && (
        <div className="modal-backdrop" onMouseDown={onBackdropMouseDown}>
          <div
            className="modal add-mirror-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="add-mirror-modal"
          >
            <h3 id={titleId}>备用域名</h3>
            <p className="add-mirror-lead">
              为「{sourceName}」加一个备用域名。加域后导入地址会更新，播放器需要重新导入一次。
            </p>
            {/* 已有列表：有权限者（发布者本人 / 管理员）可移除；移除不退费，故需二次确认 */}
            {mirrors.length > 0 && (
              <div className="add-mirror-list" data-testid="mirror-list">
                <p className="add-mirror-label">已有备用域名（{mirrors.length}）</p>
                <ul>
                  {mirrors.map((m) => (
                    <li key={m.id} className="add-mirror-item" data-testid={`mirror-item-${m.id}`}>
                      <span className="add-mirror-host">{m.host}</span>
                      {canRemove ? (
                        confirmId === m.id ? (
                          <span className="add-mirror-confirm">
                            <button
                              type="button"
                              className="btn btn-danger add-mirror-confirm-btn"
                              onClick={() => void onRemove(m.id)}
                              disabled={removing === m.id}
                              data-testid={`mirror-remove-confirm-${m.id}`}
                            >
                              {removing === m.id ? "移除中…" : "确认移除（不退费）"}
                            </button>
                            <button
                              type="button"
                              className="btn"
                              onClick={() => setConfirmId(null)}
                              disabled={removing === m.id}
                            >
                              取消
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="icon-btn add-mirror-remove"
                            aria-label={`移除 ${m.host}`}
                            title="移除该备用域名（已扣费用不退）"
                            onClick={() => setConfirmId(m.id)}
                            data-testid={`mirror-remove-${m.id}`}
                          >
                            <Icon name="close" size={16} />
                          </button>
                        )
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!loggedIn && (
              <p className="add-mirror-note" data-testid="mirror-login-hint">
                连接钱包后可以添加自己的备用域名（添加需花费燃料）。
              </p>
            )}
            {loggedIn && (
              <>
                <label className="add-mirror-label" htmlFor={`${titleId}-url`}>
                  新增备用域名
                </label>
            <input
              ref={inputRef}
              id={`${titleId}-url`}
              className="add-mirror-input"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="hm75.iddprxiou.cc"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              disabled={submitting}
              data-testid="add-mirror-input"
            />
                <p className="add-mirror-note">
                  只校验域名格式，<b>不校验内容是否真的可用</b> —— 用不用、靠不靠谱请自行判断，风险自担；费用<b>扣了不退</b>。
                </p>
              </>
            )}
            {error && (
              <p className="add-mirror-error" role="alert" data-testid="add-mirror-error">
                {error}
              </p>
            )}
            <p className="add-mirror-fee" data-testid="add-mirror-fee">
              本次消耗{" "}
              <b>
                {nextFee} <FuelIcon />
              </b>
              {mirrors.length > 0 ? `（已有 ${mirrors.length} 个备用域名）` : ""}
            </p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setOpen(false)} disabled={submitting}>
                取消
              </button>
              {loggedIn && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void onSubmit()}
                  disabled={submitting}
                  data-testid="add-mirror-submit"
                >
                  {submitting ? (
                    "提交中…"
                  ) : (
                    <>
                      添加（{nextFee} <FuelIcon />）
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
