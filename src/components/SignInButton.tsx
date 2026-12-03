"use client";

import { signIn } from "next-auth/react";

export default function SignInButton({ label = "用 Google 登录" }: { label?: string }) {
  return (
    <button className="btn btn-primary" type="button" onClick={() => signIn("google")}>
      {label}
    </button>
  );
}
