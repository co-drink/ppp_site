"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  RATING_OPTIONS,
  buildImportUri,
  isImportUri,
  parseImportUri,
  rateFor,
  ratingBadge,
  type RatingClass,
} from "@/lib/ppp-uri";
import ImportPlayerButton from "@/components/ImportPlayerButton";

const URL_LABEL = "源地址（https，如 https://cdn.jsdelivr.net/gh/…/manifest.json）";
const URL_PLACEHOLDER = "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json";

/** 协议展示名（识别结果用；`null` = 自动识别失败）。 */
const PROTOCOL_LABELS: Record<string, string> = { l0: "PPP L0", hpp: "HPP" };

/** 评级默认值：**NC-17（导入字母 w / x）** —— 最严的一级，用户可主动改选更宽的级。 */
const DEFAULT_RATING: RatingClass = "nc17";

/**
 * 默认 NC-17 的理由（评级选项下方固定文案，三要素齐全）：
 * ① 分级由提交者自行判断、可能误标；② 为避免成人内容被标成大众级，默认取最严；
 * ③ 确认适合更宽范围时手动改选。
 */
const RATING_NOTE =
  "默认 NC-17：分级由提交者自行判断，可能误标。为避免成人内容被标成大众级，默认取最严的一级；确认内容适合更宽范围时，请手动选择对应级别。";

/** 预览态：empty（未输入 / 未选评级）/ ok（可生成导入链接）/ invalid（地址无效）。 */
type Preview =
  | { state: "empty"; note?: string }
  | { state: "ok"; ppp: string }
  | { state: "invalid"; note: string };

/** 输入框 → 预览：先选评级，再把 ppp:// 深链还原成 https 并生成 `ppp://<导入字母>?src=…`。 */
function previewOf(
  raw: string,
  ratingClass: RatingClass | ""
): { preview: Preview; https: string; converted: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { preview: { state: "empty" }, https: "", converted: false };

  // 用户误贴 ppp:// 深链 → 自动还原成 https 再校验（旧形态 parseImportUri 会抛错）。
  if (isImportUri(trimmed)) {
    try {
      const https = parseImportUri(trimmed).url;
      return { preview: previewOf(https, ratingClass).preview, https, converted: true };
    } catch (err) {
      return {
        preview: { state: "invalid", note: err instanceof Error ? err.message : "地址无效" },
        https: trimmed,
        converted: false,
      };
    }
  }

  if (!/^https:\/\//i.test(trimmed)) {
    return {
      preview: { state: "invalid", note: "地址无效，需 https 绝对地址" },
      https: trimmed,
      converted: false,
    };
  }
  if (!ratingClass) {
    return { preview: { state: "empty", note: "先选择评级，再生成导入链接" }, https: trimmed, converted: false };
  }
  try {
    return {
      preview: { state: "ok", ppp: buildImportUri(trimmed, { rate: ratingClass }) },
      https: trimmed,
      converted: false,
    };
  } catch (err) {
    return {
      preview: {
        state: "invalid",
        note: err instanceof Error ? err.message.replace(/^ppp:\/\/ 地址非法：/, "") : "地址无效",
      },
      https: trimmed,
      converted: false,
    };
  }
}

export default function SubmitForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  /** 评级（v1.0.4，必选五选一）：提交 body 只带 `rate`（字母），库内也只有 `rate` 一列。 */
  const [ratingClass, setRatingClass] = useState<RatingClass | "">(DEFAULT_RATING);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{
    ppp: string;
    hashComputed: boolean;
    hashReason: string | null;
    rate: string;
    /** 服务端自动识别结果；判不出为 null → 页面显示「自动识别失败」。 */
    protocol: string | null;
    contentType: string | null;
    /** 描述摘自源文档；文档里没有就是 null（不显示该行）。 */
    description: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const { preview, https, converted } = useMemo(
    () => previewOf(url, ratingClass),
    [url, ratingClass]
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (!ratingClass) {
        setError("请先选择内容评级（必选）");
        return;
      }
      // 校验保持只收 https 绝对地址（拒绝 http / 相对路径）。
      if (!/^https:\/\//i.test(https)) {
        setError("订阅地址必须是 https 绝对地址");
        return;
      }
      // 只传 源地址 / 名称 / 评级：协议、内容类型、描述一律由服务端读源文档自动识别，
      // 客户端传了也不采信（description 更是直接忽略，以文档为准）。
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          url: https,
          // 评级唯一字段：`rate` 字母（由「五选一类 + 源 URL」按 sha256 % 2 确定性推出）。
          rate: rateFor(https, ratingClass),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? `提交失败（HTTP ${res.status}）`);
        return;
      }
      setDone({
        ppp: preview.state === "ok" ? preview.ppp : buildImportUri(https, { rate: ratingClass }),
        // 服务端：hashComputed=true 表示算到了内容校验哈希；false 附带 hashReason 短原因。
        hashComputed: json?.hashComputed === true,
        hashReason: typeof json?.hashReason === "string" ? json.hashReason : null,
        rate: typeof json?.rate === "string" && json.rate ? json.rate : rateFor(https, ratingClass),
        protocol: typeof json?.protocol === "string" && json.protocol ? json.protocol : null,
        contentType:
          typeof json?.content_type === "string" && json.content_type ? json.content_type : null,
        description:
          typeof json?.description === "string" && json.description ? json.description : null,
      });
      router.refresh();
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="notice" role="status">
        {done.hashComputed ? (
          <span>✅ 已上线，并已计算内容校验哈希</span>
        ) : (
          <span>
            ⚠️ 已上线，但未能计算内容校验哈希（原因：
            {done.hashReason ?? "未知"}），导入链接将不带 sha256
          </span>
        )}
        <span className="submit-done-link">
          导入链接：{done.ppp}
          <ImportPlayerButton uri={done.ppp} />
        </span>
        <span data-testid="submit-done-rating">
          评级 {ratingBadge(done.rate)}
          {done.rate === "u" || done.rate === "v" || done.rate === "w" || done.rate === "x"
            ? "：未开启成人开关的播放器会拒绝导入"
            : ""}
        </span>
        <span data-testid="submit-done-detect">
          {done.protocol
            ? `协议 / 内容类型自动识别：${PROTOCOL_LABELS[done.protocol] ?? done.protocol}${
                done.contentType ? ` · ${done.contentType}` : ""
              }`
            : "自动识别失败：协议与内容类型未能从源文档识别（已留空，不阻塞提交）"}
        </span>
        {done.description && (
          <span data-testid="submit-done-desc">描述摘自源文档：{done.description}</span>
        )}
      </div>
    );
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="field">
        <label htmlFor="src-name">名称</label>
        <input
          id="src-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="源名称（≤80 字）"
          required
        />
      </div>
      <div className="field">
        <label htmlFor="src-url">{URL_LABEL}</label>
        <input
          id="src-url"
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          maxLength={500}
          placeholder={URL_PLACEHOLDER}
          required
        />
        {/* 实时预览：aria-live + 预留最小高度，出现/消失不抖动布局 */}
        <div
          className="url-preview"
          role="status"
          aria-live="polite"
          data-testid="submit-ppp-preview"
        >
          {preview.state === "ok" && (
            <span className="url-preview-ok">
              导入链接：{preview.ppp}
            </span>
          )}
          {preview.state === "invalid" && (
            <span className="url-preview-invalid">地址无效，需 https 绝对地址</span>
          )}
          {preview.state === "empty" && (
            <span className="url-preview-empty">
              {preview.note ?? "粘贴 https 源地址后，这里显示导入链接"}
            </span>
          )}
          {converted && preview.state === "ok" && (
            <span className="url-preview-note">（已自动把 ppp:// 深链还原为 https）</span>
          )}
        </div>
        {/* 协议 / 内容类型 / 描述已改为服务端按源文档自动识别，表单不再让人工选填 */}
        <p className="field-hint" data-testid="submit-auto-hint">
          协议（L0 / HPP）、内容类型与描述由服务端读取源文档自动识别，无需手动填写。
        </p>
      </div>

      {/* v1.0 字母表：评级必选五选一，默认 NC-17（可主动改选），决定导入链接字母。 */}
      <fieldset className="field rating-field" data-testid="submit-rating">
        <legend>内容评级（必选，默认 NC-17）</legend>
        <div className="rating-options">
          {RATING_OPTIONS.map((o) => (
            <label key={o.value} className="rating-option">
              <input
                type="radio"
                name="rating-class"
                value={o.value}
                checked={ratingClass === o.value}
                onChange={() => setRatingClass(o.value)}
                data-testid={`submit-rating-${o.value}`}
                required
              />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
        <p className="rating-note" data-testid="submit-rating-note">
          {RATING_NOTE}
        </p>
      </fieldset>

      {error && <div className="form-error">{error}</div>}
      <div>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "提交中…" : "提交上线"}
        </button>
      </div>
    </form>
  );
}
