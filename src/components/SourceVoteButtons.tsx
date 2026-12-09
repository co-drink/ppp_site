"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { AUTH_CHANGE_EVENT } from "@/lib/wallet-client";

type MyVote = "up" | "down" | null;

/**
 * 媒体源卡片上的点赞 / 点踩（Kevin 2026-12-09）：
 * **交互与播放器卡片一致**（三态互斥，同一项再点 = 取消），只是尺寸压到 22px 高、
 * 两枚上下排成一行 44px，正好与左侧「添加燃料」按钮同高。
 */
export default function SourceVoteButtons({
  sourceId,
  up,
  down,
  mine,
  address,
}: {
  sourceId: number;
  up: number;
  down: number;
  mine: MyVote;
  address: string | null;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [needSignIn, setNeedSignIn] = useState(false);

  useEffect(() => {
    const onAuth = () => setNeedSignIn(false);
    window.addEventListener(AUTH_CHANGE_EVENT, onAuth);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onAuth);
  }, []);

  async function vote(kind: "up" | "down") {
    if (!address || needSignIn) {
      setNeedSignIn(true);
      notify("连接钱包后才能点赞 / 点踩", "error");
      return;
    }
    const next = mine === kind ? "cancel" : kind;
    setBusy(true);
    try {
      const res = await fetch(`/api/sources/${sourceId}/vote`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ vote: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        notify(data.message || "投票失败，请稍后重试", "error");
        return;
      }
      router.refresh();
    } catch {
      notify("网络异常，请重试", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card-votes" data-testid="source-votes">
      <button
        type="button"
        className="vote-btn vote-btn-sm"
        data-mine={mine === "up" ? "true" : "false"}
        onClick={() => void vote("up")}
        disabled={busy}
        aria-pressed={mine === "up"}
        aria-label={`点赞（${up}）`}
        title={`点赞（${up}）`}
        data-testid="source-vote-up"
      >
        <Icon name="thumb_up" size={12} />
        <span className="vote-count">{up}</span>
      </button>
      <button
        type="button"
        className="vote-btn vote-btn-sm"
        data-mine={mine === "down" ? "true" : "false"}
        onClick={() => void vote("down")}
        disabled={busy}
        aria-pressed={mine === "down"}
        aria-label={`点踩（${down}）`}
        title={`点踩（${down}）`}
        data-testid="source-vote-down"
      >
        <Icon name="thumb_down" size={12} />
        <span className="vote-count">{down}</span>
      </button>
    </div>
  );
}
