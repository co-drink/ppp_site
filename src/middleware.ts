// 邀请链接分流：`/<sourceId>/<邀请码>` → 种 `ppp_ref` cookie + rewrite 回 `/<sourceId>`。
//
// 为什么放在 middleware：Next 15 的 server component **不能写 cookie**（只有 Server Action /
// Route Handler 可以），而邀请链接必须是「点开就记住邀请人」的普通 GET 页面。
// rewrite 让浏览器地址栏保留 `/<id>/<code>`（可分享、可收藏），实际渲染的仍是短链落地页，
// 因此 `/[id]` 的二维码、复制按钮、非导航请求 302 行为**一行都不用改**。
//
// 只认 `[a-z0-9]{8}` 的 sourceId（v1.2 形态）+ 1..8 位 `[0-9a-z]` 的邀请码；
// 其它两段式路径（`/posts/<id>`、`/wallet/x` …）原样放行，不做任何处理。
import { NextResponse, type NextRequest } from "next/server";
import { REFERRAL_COOKIE } from "@/lib/referral-cookie";

const SOURCE_ID_RE = /^[a-z0-9]{8}$/;
const REF_CODE_RE = /^[0-9a-z]{1,8}$/;

/** 30 天：足够覆盖「今天点开、过几天才连钱包」。 */
const REFERRAL_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export function middleware(req: NextRequest) {
  const segments = req.nextUrl.pathname.split("/").filter(Boolean);
  if (segments.length !== 2) return NextResponse.next();

  const [sourceId, code] = segments;
  if (!SOURCE_ID_RE.test(sourceId) || !REF_CODE_RE.test(code)) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = `/${sourceId}`;
  const res = NextResponse.rewrite(url);
  res.cookies.set(REFERRAL_COOKIE, code.toLowerCase(), {
    path: "/",
    maxAge: REFERRAL_COOKIE_MAX_AGE,
    sameSite: "lax",
    httpOnly: true,
    secure: true,
  });
  return res;
}

export const config = {
  // 跳过 API、静态资源与带扩展名的文件；其余走上面的两段式判定。
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
