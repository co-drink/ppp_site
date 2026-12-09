"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AUTH_CHANGE_EVENT,
  connectWalletSignIn,
  signOut,
} from "@/lib/wallet-client";
import { shortAddress } from "@/lib/format";

/**
 * 顶栏登录区：未登录 =「连接钱包」；已登录 = `0x1234…abcd` +「退出」。
 * 未安装钱包（无 window.ethereum）时给出「未检测到钱包」提示。
 */
export default function AuthBar() {
  const [address, setAddress] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      const json = (await res.json()) as { address?: string | null };
      setAddress(json.address ? json.address.toLowerCase() : null);
    } catch {
      setAddress(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener(AUTH_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, onChange);
  }, [refresh]);

  const connect = async () => {
    setBusy(true);
    setError(null);
    const result = await connectWalletSignIn();
    setBusy(false);
    if (!result.ok) setError(result.error);
    else setAddress(result.address);
  };

  if (address) {
    return (
      <span className="auth-bar">
        <Link className="btn btn-ghost" href="/wallet" data-testid="nav-wallet">
          钱包
        </Link>
        <span className="auth-email" title={shortAddress(address) ?? undefined}>
          {shortAddress(address)}
        </span>
        <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>
          退出
        </button>
      </span>
    );
  }

  return (
    <span className="auth-bar">
      <button className="btn" type="button" onClick={() => void connect()} disabled={busy}>
        {busy ? "连接中…" : "连接钱包"}
      </button>
      {error && (
        <span className="auth-note" role="alert">
          {error}
        </span>
      )}
    </span>
  );
}
