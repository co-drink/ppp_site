// POST /api/admin/settings/fuel-rate { rate } —— 管理员改 FUEL 兑换率（1 USDC = rate FUEL）。
//
// 入参：正整数（1..MAX_FUEL_RATE）。鉴权沿用仓里 `isAdmin`（ADMIN_ADDRESSES 为空 ⇒ 一律 403）。
// 写库后**回读确认**（`setFuelRate` 内部回读并比对），响应里的 rate 是库里的值，不是入参。
import { getSession, isAdmin } from "@/lib/session";
import { checkRateLimit } from "@/lib/ratelimit";
import { getFuelRate, setFuelRate, MAX_FUEL_RATE } from "@/lib/settings";
import { jsonError, jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

/** GET /api/admin/settings/fuel-rate —— 管理员读当前值（回读用，公开面不暴露）。 */
export async function GET() {
  const session = await getSession();
  if (!session) return jsonError("未登录", 401);
  if (!isAdmin(session.address)) return jsonError("无权访问", 403);
  try {
    return jsonOk({ ok: true, key: "fuel_usdc_rate", rate: await getFuelRate() });
  } catch {
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return jsonError("未登录", 401);
  if (!isAdmin(session.address)) return jsonError("无权访问", 403);

  const rl = checkRateLimit(session.address);
  if (!rl.ok) {
    return jsonError(`操作过于频繁，请 ${rl.retryAfterSec} 秒后再试`, 429, {
      "Retry-After": String(rl.retryAfterSec),
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("请求体必须是 JSON", 400);
  }
  const raw = (body ?? {}) as { rate?: unknown };
  const rate =
    typeof raw.rate === "number"
      ? raw.rate
      : typeof raw.rate === "string" && /^\d+$/.test(raw.rate.trim())
        ? Number(raw.rate.trim())
        : NaN;

  if (!Number.isInteger(rate) || rate < 1 || rate > MAX_FUEL_RATE) {
    return jsonFail(
      { error: "INVALID_RATE", message: `rate 必须是 1..${MAX_FUEL_RATE} 的正整数` },
      400
    );
  }

  try {
    const saved = await setFuelRate(rate);
    // 再回读一次（走库，不是入参）：写库与回读不一致时 setFuelRate 已经抛错。
    const readback = await getFuelRate();
    return jsonOk({ ok: true, key: "fuel_usdc_rate", rate: saved, readback });
  } catch (err) {
    if (err instanceof RangeError) return jsonFail({ error: "INVALID_RATE", message: err.message }, 400);
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
