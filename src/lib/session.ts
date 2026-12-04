// 会话读取（EVM 钱包签名登录 · 会话 = `ppp_session` httpOnly JWT cookie）。
// 未连接钱包时 `getSession()` 返回 null —— 站点读接口照常可用，仅写接口要求登录。
import { cookies } from "next/headers";
import { verifyJwt } from "./jwt";
import { jsonError } from "./validate";

export const SESSION_COOKIE = ["ppp", "session"].join("_");
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60; // 7 天

export type Session = { address: string };

const ADDRESS_RE = /^0x[a-f0-9]{40}$/;

/** 读 cookie → 验 JWT → 归一化小写地址；任何异常一律当未登录（绝不 500）。 */
export async function getSession(): Promise<Session | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const payload = verifyJwt(token);
    const address = String(payload.address ?? "").trim().toLowerCase();
    if (!ADDRESS_RE.test(address)) return null;
    return { address };
  } catch {
    return null;
  }
}

/**
 * 未登录抛 401：抛出的是一个 401 `Response`，路由处理器直接 `return` 它即可。
 * 用法：
 *   const session = await requireSession().catch((e: unknown) =>
 *     e instanceof Response ? e : jsonError("未登录", 401));
 *   if (session instanceof Response) return session;
 */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) throw jsonError("未登录", 401);
  return session;
}

/** 服务端组件用：拿登录地址（未登录 null，不抛）。 */
export async function getSessionAddress(): Promise<string | null> {
  const session = await getSession();
  return session ? session.address : null;
}

/** 会话 cookie（httpOnly + Secure + SameSite=Lax，7 天）。 */
export function buildSessionCookie(token: string): string {
  return [
    `${SESSION_COOKIE}=${token}`,
    "Path=/",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
    "HttpOnly",
    "Secure",
    "SameSite=Lax",
  ].join("; ");
}

/** 登出用的同名空 cookie（立即过期）。 */
export function buildClearedSessionCookie(): string {
  return [`${SESSION_COOKIE}=`, "Path=/", "Max-Age=0", "HttpOnly", "Secure", "SameSite=Lax"].join("; ");
}

/** ADMIN_ADDRESSES：逗号分隔的管理员钱包地址（小写比对）。**留空 = 不开放任何 admin 能力**。 */
export function adminAddresses(): string[] {
  return (process.env.ADMIN_ADDRESSES ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** ADMIN_ADDRESSES 是否配置了至少一个地址（为空 ⇒ /admin 404、admin 接口一律拒绝）。 */
export function isAdminConfigured(): boolean {
  return adminAddresses().length > 0;
}

export function isAdmin(address: string | null | undefined): boolean {
  if (!address) return false;
  return adminAddresses().includes(address.trim().toLowerCase());
}
