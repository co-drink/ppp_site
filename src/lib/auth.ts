import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

// Auth.js v5（next-auth@beta）Google provider。
// 硬要求：GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET 缺失时站点不得 500 ——
// 此时 providers 为空、googleConfigured=false，页面降级为只读模式。

export const googleConfigured = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
);

const providers = googleConfigured
  ? [
      Google({
        clientId: process.env.GOOGLE_CLIENT_ID as string,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      }),
    ]
  : [];

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: { strategy: "jwt" },
});

/** 取会话；任何 Auth.js 配置错误（缺 AUTH_SECRET 等）一律降级为未登录，绝不抛 500。 */
export async function getSession() {
  try {
    return await auth();
  } catch {
    return null;
  }
}

export async function getSessionEmail(): Promise<string | null> {
  const session = await getSession();
  const email = session?.user?.email;
  return email && email.includes("@") ? email : null;
}

/** ADMIN_EMAILS：逗号分隔的管理员邮箱（大小写不敏感）。 */
export function isAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}
