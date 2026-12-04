// 浏览器侧钱包登录流程（注入式钱包 window.ethereum）：
//   eth_requestAccounts → POST /api/auth/challenge → personal_sign → POST /api/auth/verify
// 与 seafood 前端 WalletAuthPanel 同构，只是会话落在 httpOnly cookie（ppp_session）上。
// 本模块只被客户端组件引用，不碰任何私钥 / 密钥。

export type Eip1193Provider = {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
};

/** 登录态变化事件：AuthBar 监听它重拉 /api/auth/me；服务端组件由 router.refresh() 重渲染。 */
export const AUTH_CHANGE_EVENT = "ppp:auth-change";

export function getInjectedProvider(): Eip1193Provider | null {
  if (typeof window === "undefined") return null;
  const eth = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
  return eth ?? null;
}

export function notifyAuthChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

export type WalletSignInResult =
  | { ok: true; address: string }
  | { ok: false; error: string };

/** 完整登录链路；失败返回中文错误文案（含「未检测到钱包」）。 */
export async function connectWalletSignIn(): Promise<WalletSignInResult> {
  const provider = getInjectedProvider();
  if (!provider) {
    return { ok: false, error: "未检测到钱包，请安装浏览器钱包插件（如 MetaMask）后刷新页面。" };
  }

  let accounts: string[];
  try {
    accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  } catch {
    return { ok: false, error: "连接钱包被拒绝" };
  }

  const selected = accounts?.[0];
  if (!selected) return { ok: false, error: "未获取到钱包地址" };
  const address = selected.toLowerCase();

  let challenge: { challengeToken?: string; message?: string; error?: string };
  try {
    const res = await fetch("/api/auth/challenge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address }),
    });
    challenge = await res.json();
    if (!res.ok) {
      return { ok: false, error: challenge?.error ?? "获取签名挑战失败" };
    }
  } catch {
    return { ok: false, error: "网络错误：获取签名挑战失败" };
  }
  if (!challenge.challengeToken || !challenge.message) {
    return { ok: false, error: "获取签名挑战失败" };
  }

  let signature: string;
  try {
    signature = (await provider.request({
      method: "personal_sign",
      params: [challenge.message, selected],
    })) as string;
  } catch {
    return { ok: false, error: "签名已取消" };
  }

  let session: { address?: string; error?: string };
  try {
    const res = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address, signature, challengeToken: challenge.challengeToken }),
    });
    session = await res.json();
    if (!res.ok) {
      return { ok: false, error: session?.error ?? "签名验证失败" };
    }
  } catch {
    return { ok: false, error: "网络错误：签名验证失败" };
  }

  notifyAuthChange();
  return { ok: true, address: session.address ?? address };
}

/** 退出：清 ppp_session cookie 并广播变化。 */
export async function signOut(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // 网络失败也照常广播（服务端 cookie 7 天后自然过期）
  }
  notifyAuthChange();
}
