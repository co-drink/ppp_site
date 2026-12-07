import type { Metadata } from "next";
import DiscussTab from "@/components/DiscussTab";
import { getSessionAddress } from "@/lib/session";

export const dynamic = "force-dynamic";

// title 用 absolute 绕开 layout.tsx 的 template「%s · PPP」，否则会拼成「… · PPP」。
// 逐字口径：「Bunker｜帮客讨论舱」。
export const metadata: Metadata = {
  title: { absolute: "Bunker｜帮客讨论舱" },
  description: "Bunker｜帮客讨论舱：提需求、报问题、聊源，都放这里。",
};

/**
 * Bunker｜帮客讨论舱（原 `/discuss`，Kevin 2026-12-07 定名；路由目录同步改名）。
 * 副行按会话状态分流：**未登录绝不写「身份已确认」**——
 *   有会话地址 → 「身份已确认，欢迎入舱。」（与 h1 连读 = 「Bunker｜帮客讨论舱—— 身份已确认，欢迎入舱。」）
 *   无会话     → 「连接钱包后可发言、参与讨论。」
 */
export default async function BunkerPage() {
  const address = await getSessionAddress();
  return (
    <div>
      <h1 className="page-title">Bunker｜帮客讨论舱</h1>
      <p className="page-sub">
        {address ? "身份已确认，欢迎入舱。" : "连接钱包后可发言、参与讨论。"}
      </p>
      <DiscussTab />
    </div>
  );
}
