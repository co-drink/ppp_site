"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import SignInButton from "@/components/SignInButton";

/** 可勾选平台（多选；服务端按字符串数组落库，不校验枚举）。 */
const PLATFORM_OPTIONS = ["macOS", "Windows", "Linux", "Android", "iOS"] as const;

const REPO_PLACEHOLDER = "https://github.com/<owner>/<repo>";

/**
 * 服务端错误码 → 中文可读提示（**不得静默失败**，未知码兜底服务端 message / HTTP 状态）。
 *
 * 注：匿名访问 GitHub 时**私有仓返回 404 而非 403**，所以线上几乎不会出现
 * `REPO_NOT_PUBLIC`，绝大多数「其实只是没公开」会被判成 `REPO_NOT_FOUND` ——
 * 因此 `REPO_NOT_FOUND` 的文案必须点明「或未公开 / 需先设为 public」，
 * `REPO_NOT_PUBLIC` 保留但同义。
 */
const PLAYER_ERROR_TEXT: Record<string, string> = {
  INVALID_REPO:
    "仓库地址必须是 https://github.com/<owner>/<repo> 形式（只接受 https，可带尾斜杠或 .git 结尾，不能带账号/密码/端口）",
  REPO_NOT_FOUND: "仓库不存在或未公开（GitHub 上私有仓需先设为 public 再提交）",
  REPO_NOT_PUBLIC: "该仓库不是公开仓库（需先设为 public 再提交）",
  NO_RELEASES: "仓库还没有任何 Release（至少需要一条公开 Release 才能下载）",
  DUPLICATE_PLAYER: "该仓库的播放器已提交过了",
  GITHUB_UNAVAILABLE: "GitHub 暂时不可用，请稍后再试",
  UNAUTHENTICATED: "请先连接钱包再提交",
  INVALID_NAME: "名称必填且不超过 80 字",
  INVALID_PLATFORMS: "平台取值不合法（每项 ≤40 字，最多 12 项）",
  INVALID_VERSION: "版本不合法（不超过 40 字）",
  DB_ERROR: "服务端出错了，请稍后重试",
  BAD_JSON: "请求格式错误，请刷新页面重试",
};

/** 服务端给的 `message` 优先（含限流剩余秒数等动态信息），否则按码查表，再兜底 HTTP 状态。 */
function readableError(code: unknown, serverMessage: unknown, status: number): string {
  const msg = typeof serverMessage === "string" && serverMessage.trim() ? serverMessage.trim() : "";
  if (typeof code === "string" && PLAYER_ERROR_TEXT[code]) return PLAYER_ERROR_TEXT[code];
  if (msg) return msg;
  return `提交失败（HTTP ${status}）`;
}

type Done = { name: string };

/** `/submit?type=player` 的播放器提交表单：社区提交，必含 GitHub 仓库地址。 */
export default function PlayerSubmitForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [repoUrl, setRepoUrl] = useState("");
  const [platforms, setPlatforms] = useState<string[]>([]);
  const [version, setVersion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needSignIn, setNeedSignIn] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState(false);

  function togglePlatform(option: string) {
    setPlatforms((prev) =>
      prev.includes(option) ? prev.filter((p) => p !== option) : [...prev, option]
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNeedSignIn(false);

    // 必填校验（同时保留原生 required 兜底），错误必须可见。
    if (!name.trim()) {
      setError("请填写播放器名称");
      return;
    }
    if (!repoUrl.trim()) {
      setError("请填写 GitHub 仓库地址");
      return;
    }
    if (!/^https:\/\/github\.com\/[^/?#\s]+\/[^/?#\s]+/i.test(repoUrl.trim())) {
      setError(PLAYER_ERROR_TEXT.INVALID_REPO);
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/players", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          repoUrl: repoUrl.trim(),
          platforms,
          version: version.trim(),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { error?: unknown; message?: unknown; existingName?: unknown }
        | null;
      if (!res.ok) {
        // 会话缺失 / 过期：`requireSession` 返回 401（body `{error:"未登录"}`），
        // 这里统一给「先连接钱包」的引导，不让用户看到裸 HTTP 码。
        if (res.status === 401) {
          setNeedSignIn(true);
          setError(null);
          return;
        }
        const code = json?.error;
        let text = readableError(code, json?.message, res.status);
        if (code === "DUPLICATE_PLAYER" && typeof json?.existingName === "string") {
          text = `该仓库的播放器已存在（${json.existingName}）`;
        }
        setError(text);
        return;
      }
      setDone({ name: name.trim() });
      router.refresh();
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="notice" role="status" data-testid="player-submit-done">
        <span>✅ 已提交（社区提交，非官方）：{done.name}</span>
        <button
          className="btn"
          type="button"
          onClick={() => {
            setDone(null);
            setName("");
            setRepoUrl("");
            setPlatforms([]);
            setVersion("");
          }}
        >
          再提交一个
        </button>
      </div>
    );
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      <div className="field">
        <label htmlFor="player-name">名称（必填）</label>
        <input
          id="player-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="播放器名称（≤80 字）"
          required
        />
      </div>

      <div className="field">
        <label htmlFor="player-repo">GitHub 仓库地址（必填）</label>
        <input
          id="player-repo"
          type="url"
          value={repoUrl}
          onChange={(e) => setRepoUrl(e.target.value)}
          maxLength={500}
          placeholder={REPO_PLACEHOLDER}
          required
        />
        <p className="field-hint">
          只接受 https 的 GitHub 仓库；仓库必须公开且至少有一条 Release。下载地址由该地址派生（仓库地址 +
          /releases）。
        </p>
      </div>

      <fieldset className="field player-platforms">
        <legend className="player-platforms-legend">平台（可多选）</legend>
        <div className="player-platform-grid">
          {PLATFORM_OPTIONS.map((option) => (
            <div className="field-check" key={option}>
              <input
                id={`platform-${option}`}
                type="checkbox"
                checked={platforms.includes(option)}
                onChange={() => togglePlatform(option)}
              />
              <label htmlFor={`platform-${option}`}>{option}</label>
            </div>
          ))}
        </div>
      </fieldset>

      <div className="field">
        <label htmlFor="player-version">版本（可选）</label>
        <input
          id="player-version"
          value={version}
          onChange={(e) => setVersion(e.target.value)}
          maxLength={40}
          placeholder="如 1.0.0"
        />
      </div>

      {needSignIn && (
        <div className="player-vote-signin" role="status" data-testid="player-submit-signin">
          连接钱包后可提交
          <SignInButton />
        </div>
      )}

      {error && (
        <div className="form-error" role="alert" data-testid="player-submit-error">
          {error}
        </div>
      )}

      <div>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? "提交中…" : "提交播放器"}
        </button>
      </div>
    </form>
  );
}
