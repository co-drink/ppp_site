"use client";

import { useEffect, useId, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";

/**
 * 媒体源卡片上的「添加备用域名」入口（v1.1 `m=` 参数）。
 *
 * - 视觉：**加号占位图标**（Material Symbols `add`），44×44 触控区、无可见文字；
 *   只有**提交者本人或管理员**才会被服务端渲染出来（`SourcesTab` 里 `canAddMirror`）。
 * - 点击拉起模态框：填入与该源**内容相同**的 https 备用地址，提交后按斐波那契档扣 FUEL，
 *   成功后 `router.refresh()` ⇒ 服务端重算导入深链，卡片上的 `ppp://` 立刻带上 `&m=`。
 * - 校验在服务端（实拉一次、比对 sha256、不允许内网/回环）；本组件只做「必填 + https」的
 *   即时提示，错误一律显示在模态框内原位（不靠 toast 一闪而过）。
 * - 费用**扣了不退**（删备域/删源都不退），所以提交前必须让用户看见这次要花多少。
 */

type Props = {
  /** 站内源 id（`sources.id`）。 */
  sourceId: number;
  sourceName: string;
  /** 本次（第 n 条）要花的 FUEL，服务端算好传入。 */
  nextFee: number;
  /** 已有备用域名条数（仅用于文案）。 */
  mirrorCount: number;
};

type ApiError = { error?: string; message?: string; available?: number; required?: number };

/** 服务端没回文案时的兜底（正常路径都由 `message` 覆盖，这里防旧版后端 / 代理截断）。 */
const CODE_TEXT: Record<string, string> = {
  MIRROR_HASH_MISMATCH: "备用地址的内容与主地址不一致（哈希不符），已拒绝、未扣费",
  MIRROR_UNREACHABLE: "备用地址抓取失败，请确认地址可公开访问",
  MIRROR_UNVERIFIABLE: "该源没有登记内容哈希，暂不支持添加备用地址",
  MIRROR_EXISTS: "该备用地址已存在",
  INVALID_MIRROR_URL: "备用地址不合法（必须 https:// 开头）",
  FORBIDDEN: "只有提交者本人或管理员可以添加备用地址",
};

export default function AddMirrorButton({ sourceId, sourceName, nextFee, mirrorCount }: Props) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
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
    setOpen(true);
  }

  // 遮罩关闭：起点就在遮罩上才算（从面板里拖出来松手不误关）
  function onBackdropMouseDown(e: MouseEvent<HTMLDivElement>) {
    if (e.target !== e.currentTarget || submitting) return;
    setOpen(false);
  }

  async function onSubmit() {
    const url = value.trim();
    if (!url) {
      setError("请填入备用地址");
      return;
    }
    if (!/^https:\/\/\S+$/i.test(url)) {
      setError("备用地址必须是 https:// 开头的完整地址");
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
          setError("请先连接钱包，再添加备用地址");
        } else if (data.error === "INSUFFICIENT_BALANCE") {
          const have = typeof data.available === "number" ? `当前 ${data.available} FUEL` : "余额不足";
          const need = typeof data.required === "number" ? `需要 ${data.required} FUEL` : "";
          setError(`FUEL 不足（${have}${need ? `，${need}` : ""}）`);
        } else {
          setError(data.message || CODE_TEXT[data.error ?? ""] || "添加失败，请稍后重试");
        }
        return;
      }
      const paid = typeof data.feePaid === "number" ? data.feePaid : nextFee;
      toast.notify(`备用地址已添加（-${paid} FUEL），导入地址已更新`, "ok");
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
        className="icon-btn add-mirror-btn"
        aria-label="添加备用域名"
        title={`添加备用域名（${nextFee} FUEL）`}
        data-testid="source-add-mirror"
        onClick={openDialog}
      >
        <Icon name="add" size={20} />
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
            <h3 id={titleId}>添加备用域名</h3>
            <p className="add-mirror-lead">
              为「{sourceName}」加一个内容完全相同的备用地址。加域后导入地址会更新，播放器需要重新导入一次。
            </p>
            <label className="add-mirror-label" htmlFor={`${titleId}-url`}>
              备用地址
            </label>
            <input
              ref={inputRef}
              id={`${titleId}-url`}
              className="add-mirror-input"
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://mirror.example.com/manifest.json"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              disabled={submitting}
              data-testid="add-mirror-input"
            />
            <p className="add-mirror-note">
              提交时会实时拉取该地址并比对内容哈希，不一致直接拒绝；费用<b>扣了不退</b>。
            </p>
            {error && (
              <p className="add-mirror-error" role="alert" data-testid="add-mirror-error">
                {error}
              </p>
            )}
            <p className="add-mirror-fee" data-testid="add-mirror-fee">
              本次消耗 <b>{nextFee} FUEL</b>
              {mirrorCount > 0 ? `（已有 ${mirrorCount} 个备用域名）` : ""}
            </p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setOpen(false)} disabled={submitting}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void onSubmit()}
                disabled={submitting}
                data-testid="add-mirror-submit"
              >
                {submitting ? "校验中…" : `添加（${nextFee} FUEL）`}
              </button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}
