"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import SignInButton from "@/components/SignInButton";
import { AUTH_CHANGE_EVENT } from "@/lib/wallet-client";

/** 我的三态：点赞（字段仍叫 `heat`）/ 点踩（字段仍叫 `cool`）/ 未选择（与 `src/lib/players.ts` 的 `PlayerVoteState` 一致）。 */
type MyVote = "heat" | "cool" | null;

type Props = {
  playerId: number;
  /** 聚合计数（服务端 `listPlayers` 算好后传下来）。 */
  heat: number;
  cool: number;
  mine: MyVote;
  /** 会话地址；`null` = 未登录 → 点击只给「连接钱包后可投票」引导，不发请求、不抛错。 */
  address: string | null;
};

/**
 * 播放器三态投票（点赞 / 点踩 / 未选择，两者互斥）。
 * 只调 `POST /api/players/[id]/vote`：同一选项再点 → 传 `cancel` 回到未选择。
 * **不涉 FUEL 账本**（不扣余额、不写 star_ledger）。
 * 成功后 `router.refresh()` 让服务端的计数与高亮重渲染。
 */
export default function PlayerVoteButtons({ playerId, heat, cool, mine, address }: Props) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [needSignIn, setNeedSignIn] = useState(false);
  const [busy, setBusy] = useState(false);

  // 重新连接成功（或登出）后清掉引导，否则 needSignIn 会一直为 true、把投票永久短路。
  useEffect(() => {
    const onAuthChange = () => setNeedSignIn(false);
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
  }, []);

  async function vote(kind: "heat" | "cool") {
    setError(null);
    // 未登录，或引导已出现（会话过期）：只给引导，不发投票请求。
    if (!address || needSignIn) {
      setNeedSignIn(true);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/players/${playerId}/vote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // 同一选项再点 = 取消（回到「未选择」）。
        body: JSON.stringify({ vote: mine === kind ? "cancel" : kind }),
      });
      const json = (await res.json().catch(() => null)) as { message?: unknown } | null;
      if (!res.ok) {
        // 会话过期（requireSession 返回 401）：给「重新连接钱包」引导，不显示裸 HTTP 码。
        if (res.status === 401) {
          setNeedSignIn(true);
          setError("登录已过期，请重新连接钱包");
          return;
        }
        const reason =
          typeof json?.message === "string" && json.message
            ? json.message
            : `投票失败（HTTP ${res.status}）`;
        setError(reason);
        return;
      }
      router.refresh();
    } catch {
      setError("网络错误，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* 右上角投票区：两枚按钮**上下竖排**（点赞在上、点踩在下），不再用 "/" 分隔；
          外层 .player-vote-row 由 CSS 绝对定位到 .player-card 右上角（卡片 position:relative）。
          引导行 / 错误行留在普通流里（卡片网格的独立一行），绝不浮到正文或按钮下面。 */}
      <div className="player-vote-row" role="group" aria-label="播放器热度投票">
        <button
          type="button"
          className="vote-btn"
          data-kind="heat"
          data-mine={mine === "heat" ? "true" : undefined}
          aria-pressed={mine === "heat"}
          aria-label="点赞"
          title="点赞"
          disabled={busy}
          onClick={() => void vote("heat")}
        >
          <Icon name="thumb_up" size={16} />
          <span className="vote-count">{heat}</span>
        </button>
        <button
          type="button"
          className="vote-btn"
          data-kind="cool"
          data-mine={mine === "cool" ? "true" : undefined}
          aria-pressed={mine === "cool"}
          aria-label="点踩"
          title="点踩"
          disabled={busy}
          onClick={() => void vote("cool")}
        >
          <Icon name="thumb_down" size={16} />
          <span className="vote-count">{cool}</span>
        </button>
      </div>

      {(needSignIn || error) && (
        <div className="player-vote-notes">
          {needSignIn && (
            <div className="player-vote-signin" role="status">
              {/* 已有地址却要引导 = 会话过期（401）；无地址 = 从未连接。 */}
              {address ? "登录已过期，请重新连接钱包后投票" : "连接钱包后可投票"}
              <SignInButton />
            </div>
          )}

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>
      )}
    </>
  );
}
