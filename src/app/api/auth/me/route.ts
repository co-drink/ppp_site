// GET /api/auth/me —— 当前会话：{ address, displayName, isAdmin } 或 { address: null }。
import { queryOne } from "@/lib/db";
import { getSession, isAdmin } from "@/lib/session";
import { jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return jsonOk({ address: null });

  // users 表读取失败不致命（会话本身已成立）
  const user = await queryOne<{ display_name: string | null }>(
    "select display_name from users where address = $1",
    [session.address]
  ).catch(() => null);

  return jsonOk({
    address: session.address,
    displayName: user?.display_name ?? null,
    isAdmin: isAdmin(session.address),
  });
}
