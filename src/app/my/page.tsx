import { getSessionAddress } from "@/lib/session";
import FuelIcon from "@/components/FuelIcon";
import { getFuelRate } from "@/lib/settings";
import WalletPanel from "@/components/WalletPanel";
import InviteCard from "@/components/InviteCard";
import { getInviteInfo } from "@/lib/referral";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "我的",
};

/**
 * /my（原 /wallet，Kevin 2026-12-10 改名）：余额、充值（模态框）、我的燃料投入、最近充值、邀请链接。
 *
 * 服务端只做三件事：读会话地址、读当前兑换率（settings，管理员可改）、拼邀请链接；
 * 其余交互都在客户端 `WalletPanel` 里。
 */
export default async function MyPage() {
  const address = await getSessionAddress();
  const treasury = (process.env.TREASURY_ADDRESS ?? "").trim();
  // 兑换率来自 settings（管理员可改）；读不到时回落 1000，页面绝不因此挂掉。
  const fuelRate = await getFuelRate();
  // 邀请链接：`/<在架源>/<base36(我的用户 id)>`；未登录 / 取不到源时不出卡片。
  const invite = address ? await getInviteInfo(address) : null;
  const inviteUrl = invite ? `https://love3p.com/${invite.sourceId}/${invite.code}` : null;

  return (
    <div>
      <h1 className="page-title">我的</h1>
      <p className="page-sub">
        1 USDC（Base）= {fuelRate} <FuelIcon />
        。添加燃料 = 划转到源账户，<b>不退回</b>；发布者/管理员可 PIN，被 PIN 的源按火力（FUEL/天）排在前。
      </p>

      <WalletPanel address={address} treasury={treasury} fuelRate={fuelRate} />

      {inviteUrl && <InviteCard url={inviteUrl} />}
    </div>
  );
}
