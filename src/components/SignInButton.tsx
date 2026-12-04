"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { connectWalletSignIn } from "@/lib/wallet-client";

/**
 * 行内「连接钱包」按钮（讨论区 / 提交页 / 帖子页的登录 CTA）。
 * 成功后 router.refresh() 让服务端组件按新会话重渲染；AuthBar 经事件自行更新。
 */
export default function SignInButton({ label = "连接钱包" }: { label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onClick = async () => {
    setBusy(true);
    setError(null);
    const result = await connectWalletSignIn();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <>
      <button className="btn btn-primary" type="button" onClick={() => void onClick()} disabled={busy}>
        {busy ? "连接中…" : label}
      </button>
      {error && (
        <span className="auth-note" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
