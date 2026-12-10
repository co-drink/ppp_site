/**
 * 邀请 cookie 名 —— **单独一个零依赖文件**：`src/middleware.ts` 跑在 Edge runtime，
 * 不能把它会连库的 `@/lib/referral`（import 了 pg）拉进去。
 */
export const REFERRAL_COOKIE = "ppp_ref";
