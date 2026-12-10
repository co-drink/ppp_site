import { getSessionAddress } from "@/lib/session";
import FuelIcon from "@/components/FuelIcon";
import { getFuelRate } from "@/lib/settings";
import SignInButton from "@/components/SignInButton";
import WalletPanel from "@/components/WalletPanel";
import InviteCard from "@/components/InviteCard";
import { getInviteInfo } from "@/lib/referral";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "钱包",
};

/** /wallet —— FUEL 余额、充值（Base USDC 验链入账）、我的燃料记录。 */
export default async function WalletPage() {
  const address = await getSessionAddress();
  const treasury = (process.env.TREASURY_ADDRESS ?? "").trim();
  // 兑换率来自 settings（管理员可改）；读不到时回落 1000，页面绝不因此挂掉。
  const fuelRate = await getFuelRate();
  // 邀请链接：`/<在架源>/<base36(我的用户 id)>`；未登录 / 取不到源时不出卡片。
  const invite = address ? await getInviteInfo(address) : null;
  const inviteUrl = invite ? `https://love3p.com/${invite.sourceId}/${invite.code}` : null;

  return (
    <div>
      <h1 className="page-title">钱包 · 燃料</h1>
      <p className="page-sub">
        1 USDC（Base）= {fuelRate} <FuelIcon />。添加燃料 = 划转到源账户，**不退回**；发布者/管理员可 PIN，被 PIN 的源按火力（FUEL/天）排在前。
      </p>

      {!address && (
        <div className="notice" data-testid="connect-prompt" style={{ marginBottom: 16 }}>
          <span>未连接钱包：连接后可查看余额、我的燃料与充值记录。</span>
          <SignInButton />
        </div>
      )}

      {!treasury && (
        <p className="form-error" role="alert">
          收款地址未配置（TREASURY_ADDRESS）。
        </p>
      )}

      <WalletPanel address={address} treasury={treasury} fuelRate={fuelRate} />

      {inviteUrl && <InviteCard url={inviteUrl} />}
    </div>
  );
}
