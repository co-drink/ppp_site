"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { isImportUri, matureFromRate, parseImportUri, ratingBadge } from "@/lib/ppp-uri";
import ImportPlayerButton from "@/components/ImportPlayerButton";

const URL_LABEL =
  "媒体源原始地址（https 绝对地址，如 https://cdn.jsdelivr.net/gh/…/manifest.json）";
const URL_PLACEHOLDER = "https://cdn.jsdelivr.net/gh/co-drink/ppp_bili_kn@main/manifest.json";

/** 协议展示名（识别结果用；`null` = 自动识别失败）。 */
const PROTOCOL_LABELS: Record<string, string> = { l0: "PPP L0", ppp: "PPP 插件", hpp: "HPP" };

/** 只读提示：评级不再让人选，由服务端读源文档判定（v1.0.5，Kevin 2026-12-06）。 */
const RATING_AUTO_NOTE =
  "评级由服务端读取源文档自动判定（HPP 源一律 NC-17；静态源看 mature 声明），提交后不可手改";

/** 预览态：empty（未输入）/ ok（地址有效）/ invalid（地址无效）。 */
type Preview =
  | { state: "empty"; note?: string }
  | { state: "ok" }
  | { state: "invalid"; note: string };

/** 输入框 → 预览：只校验 https 绝对地址（评级与导入字母要等服务端读完源文档才知道）。 */
function previewOf(raw: string): { preview: Preview; https: string; converted: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { preview: { state: "empty" }, https: "", converted: false };

  // 用户误贴 ppp:// 深链 → 自动还原成 https 再校验（旧形态 parseImportUri 会抛错）。
  if (isImportUri(trimmed)) {
    try {
      const https = parseImportUri(trimmed).url;
      return { preview: previewOf(https).preview, https, converted: true };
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
      preview: { state: "invalid", note: "地址无效：媒体源原始地址必须是 https 绝对地址" },
      https: trimmed,
      converted: false,
    };
  }
  return { preview: { state: "ok" }, https: trimmed, converted: false };
}

export default function SubmitForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{
    /** 服务端返回的导入深链（字母 = 判定后的 rate）。 */
    ppp: string | null;
    hashComputed: boolean;
    hashReason: string | null;
    rate: string;
    /** 判定来源（如「HPP 模块：一律最严」）；老接口没有就是 null。 */
    ratingSource: string | null;
    /** 完整判定串（自动判定：NC-17（HPP 模块：一律最严））。 */
    ratingSummary: string | null;
    /** 服务端自动识别结果；判不出为 null → 页面显示「自动识别失败」。 */
    protocol: string | null;
    contentType: string | null;
    /** 描述摘自源文档；文档里没有就是 null（不显示该行）。 */
    description: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const { preview, https, converted } = useMemo(() => previewOf(url), [url]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // 校验保持只收 https 绝对地址（拒绝 http / 相对路径）。
      if (!/^https:\/\//i.test(https)) {
        setError("媒体源原始地址必须是 https 绝对地址");
        return;
      }
      // 只传 源地址 / 名称：评级、协议、内容类型、描述一律由服务端读源文档判定 / 识别，
      // 客户端传了也不采信（评级 v1.0.5 起由服务端判定，用户不填）。
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, url: https }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? `提交失败（HTTP ${res.status}）`);
        return;
      }
      setDone({
        ppp: typeof json?.importUri === "string" && json.importUri ? json.importUri : null,
        // 服务端：hashComputed=true 表示算到了内容校验哈希；false 附带 hashReason 短原因。
        hashComputed: json?.hashComputed === true,
        hashReason: typeof json?.hashReason === "string" ? json.hashReason : null,
        rate: typeof json?.rate === "string" ? json.rate : "",
        ratingSource: typeof json?.ratingSource === "string" ? json.ratingSource : null,
        ratingSummary: typeof json?.ratingSummary === "string" ? json.ratingSummary : null,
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
        {done.ppp && (
          <span className="submit-done-link">
            导入链接：{done.ppp}
            <ImportPlayerButton uri={done.ppp} />
          </span>
        )}
        <span data-testid="submit-done-rating">
          {done.ratingSummary ?? (done.ratingSource ? `自动判定：${done.ratingSource}` : "评级已判定")}
          {done.rate ? ` · 评级 ${ratingBadge(done.rate)}` : ""}
          {matureFromRate(done.rate) ? "：未开启成人开关的播放器会拒绝导入" : ""}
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
              地址有效：提交后由服务端判定评级并给出导入链接（字母随评级自动选取）
            </span>
          )}
          {preview.state === "invalid" && (
            <span className="url-preview-invalid">地址无效：媒体源原始地址必须是 https 绝对地址</span>
          )}
          {preview.state === "empty" && (
            <span className="url-preview-empty">
              {preview.note ?? "粘贴媒体源原始地址后，这里显示校验结果"}
            </span>
          )}
          {converted && preview.state === "ok" && (
            <span className="url-preview-note">（已自动把 ppp:// 深链还原为 https）</span>
          )}
        </div>
        {/* 协议 / 内容类型 / 描述已改为服务端按源文档自动识别，表单不再让人工选填 */}
        <p className="field-hint" data-testid="submit-auto-hint">
          协议（L0 / PPP 插件 / HPP）、内容类型与描述由服务端读取源文档自动识别，无需手动填写。
        </p>
        {/* v1.0.5：评级不再让用户选 —— 服务端按源文档判定，提交后不可手改 */}
        <p className="field-hint" data-testid="submit-rating-auto">
          {RATING_AUTO_NOTE}
        </p>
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
