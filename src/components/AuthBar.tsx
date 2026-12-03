"use client";

import { useSession, signIn, signOut } from "next-auth/react";

export default function AuthBar({ configured }: { configured: boolean }) {
  const { data, status } = useSession();

  if (!configured) {
    return (
      <span className="auth-note" title="Google OAuth 凭据缺失，站点处于只读模式">
        登录尚未配置
      </span>
    );
  }
  if (status === "loading") return <span className="auth-note">…</span>;
  if (status === "unauthenticated") {
    return (
      <button className="btn" type="button" onClick={() => signIn("google")}>
        Google 登录
      </button>
    );
  }
  return (
    <span className="auth-bar">
      <span className="auth-email">{data?.user?.email}</span>
      <button className="btn btn-ghost" type="button" onClick={() => signOut()}>
        退出
      </button>
    </span>
  );
}
