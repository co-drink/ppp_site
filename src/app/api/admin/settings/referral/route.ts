// GET  /api/admin/settings/referral —— 读返点配置（级数 / 首级基点 / 每级递减基点）
// POST /api/admin/settings/referral { levels, l1Bp, decayBp } —— 管理员改，写后回读确认。
//
// 口径见 `@/lib/referral`：第 1 级 = l1Bp/10000，第 n 级 = 第 n-1 级 × decayBp/10000；
// FUEL 不足 1 按 1 算。这里只做鉴权 + 校验 + 回读，业务计算全在 lib 里。
import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { getReferralConfig, setReferralConfig, validateReferralConfig, MAX_LEVELS } from "@/lib/referral";
import { jsonError, jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

async function requireAdmin(): Promise<{ address: string } | { error: Response }> {
  const session = await getSession();
  if (!session) return { error: jsonError("未登录", 401) };
  if (!isAdmin(session.address)) return { error: jsonError("无权访问", 403) };
  return { address: session.address };
}

export async function GET() {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;
  try {
    return jsonOk({ ok: true, ...(await getReferralConfig()), maxLevels: MAX_LEVELS });
  } catch {
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}

export async function POST(req: Request) {
  const guard = await requireAdmin();
  if ("error" in guard) return guard.error;

  const rl = checkRateLimit(guard.address);
  if (!rl.ok) {
    return jsonFail(
      { error: "RATE_LIMITED", message: `操作过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      429
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonFail({ error: "BAD_JSON" }, 400);
  }

  let cfg;
  try {
    cfg = validateReferralConfig(body);
  } catch (err) {
    return jsonFail({ error: "INVALID_CONFIG", message: (err as Error).message }, 400);
  }

  try {
    return jsonOk({ ok: true, ...(await setReferralConfig(cfg)), maxLevels: MAX_LEVELS });
  } catch {
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
