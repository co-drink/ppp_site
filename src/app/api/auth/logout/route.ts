// POST /api/auth/logout —— 清会话 cookie（httpOnly + Secure + SameSite=Lax 同名置空）。
import { buildClearedSessionCookie } from "@/lib/session";
import { jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST() {
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "set-cookie": buildClearedSessionCookie(),
    },
  });
}
