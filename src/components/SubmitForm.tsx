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

const PROTOCOL_OPTIONS = [
  { value: "l0", label: "PPP L0（静态 JSON）" },
  { value: "hpp", label: "HPP（L1 插件）" },
];

const CONTENT_OPTIONS = [
  { value: "live", label: "live（直播）" },
  { value: "vod", label: "vod（点播）" },
  { value: "mixed", label: "mixed（混合）" },
];

const URL_LABEL = "源地址（https，如 https://cdn.jsdelivr.net/gh/…/manifest.json）";
const URL_PLACEHOLDER = "https://cdn.jsdelivr.net/gh/co-drink/ppp_bilibili@main/manifest.json";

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
  const [protocol, setProtocol] = useState("l0");
  const [url, setUrl] = useState("");
  const [contentType, setContentType] = useState("live");
  const [description, setDescription] = useState("");
  /** 评级（v1.0.4，必选五选一）：提交 body 只带 `rate`（字母），库内也只有 `rate` 一列。 */
  const [ratingClass, setRatingClass] = useState<RatingClass | "">("");
  /** 成人内容确认（NC-17 时必勾；仅前端把关，服务端不再写 deprecated 的 mature 列）。 */
  const [adultConsent, setAdultConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{
    ppp: string;
    hashComputed: boolean;
    hashReason: string | null;
    rate: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const { preview, https, converted } = useMemo(
    () => previewOf(url, ratingClass),
    [url, ratingClass]
  );
  const isNc17 = ratingClass === "nc17";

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
      if (isNc17 && !adultConsent) {
        setError("NC-17 源必须确认成人内容提示");
        return;
      }
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          protocol,
          url: https,
          content_type: contentType,
          description,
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
      </div>
    );
  }

  return (
    <form className="form" onSubmit={onSubmit}>
      <div className="row-2">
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
          <label htmlFor="src-protocol">协议</label>
          <select
            id="src-protocol"
            value={protocol}
            onChange={(e) => setProtocol(e.target.value)}
          >
            {PROTOCOL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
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
      </div>
      <div className="field">
        <label htmlFor="src-content">内容类型</label>
        <select
          id="src-content"
          value={contentType}
          onChange={(e) => setContentType(e.target.value)}
        >
          {CONTENT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {/* v1.0 字母表：评级必选五选一，决定导入链接字母（未分级不是选项）。 */}
      <fieldset className="field rating-field" data-testid="submit-rating">
        <legend>内容评级（必选）</legend>
        <div className="rating-options">
          {RATING_OPTIONS.map((o) => (
            <label key={o.value} className="rating-option">
              <input
                type="radio"
                name="rating-class"
                value={o.value}
                checked={ratingClass === o.value}
                onChange={() => {
                  setRatingClass(o.value);
                  if (o.value !== "nc17") setAdultConsent(false);
                }}
                data-testid={`submit-rating-${o.value}`}
                required
              />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={`field field-check${isNc17 ? " field-check-adult" : ""}`}>
        <input
          id="src-adult-consent"
          type="checkbox"
          checked={adultConsent}
          onChange={(e) => setAdultConsent(e.target.checked)}
          required={isNc17}
          data-testid="submit-adult-consent"
        />
        <label htmlFor="src-adult-consent">
          该源含成人内容（NC-17）：未开启成人开关的播放器会拒绝导入
          {isNc17 ? "（已选 NC-17，必须确认）" : "（仅选 NC-17 时需要确认）"}
        </label>
      </div>

      <div className="field">
        <label htmlFor="src-desc">描述</label>
        <textarea
          id="src-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={5000}
          placeholder="这个源提供什么内容（≤5000 字）"
          style={{ minHeight: 100 }}
        />
      </div>
      {error && <div className="form-error">{error}</div>}
      <div>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "提交中…" : "提交上线"}
        </button>
      </div>
    </form>
  );
}
