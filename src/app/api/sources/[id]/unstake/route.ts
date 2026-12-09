// 410 Gone —— 「质押 / 冷却取回」通道已于 2026-12-09 退役。
//
// 新的口径：源卡片上的油桶按钮 = **添加燃料**（从自己余额划转到源账户，**不退**）；
// 源账户由 PIN（FUEL/天）持续消耗。见 `src/lib/source-fuel.ts` 与 `POST /api/sources/[id]/fuel`。
// 保留本路由只为给旧客户端一个可读的错误，而不是静默写进已退役的 `source_stakes`。
import { jsonFail } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST() {
  return jsonFail(
    {
      error: "GONE",
      message: "「质押/冷却」已取消：现在改叫「添加燃料」，划转到源账户后不退回。请在源卡片上点油桶按钮。",
    },
    410
  );
}
