import { getSessionAddress } from "@/lib/session";
import SignInButton from "@/components/SignInButton";
import WalletPanel from "@/components/WalletPanel";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "钱包",
};

/** /wallet —— TNT 余额、充值（Base USDC 验链入账）、我的加热与充值记录。 */
export default async function WalletPage() {
  const address = await getSessionAddress();
  const treasury = (process.env.TREASURY_ADDRESS ?? "").trim();

  return (
    <div>
      <h1 className="page-title">钱包 · TNT</h1>
      <p className="page-sub">
        1 USDC（Base）= 1 Mt TNT。TNT 加热到源上随时可冷却，不消耗；源按社区加热的 TNT 排序。
      </p>

      {!address && (
        <div className="notice" data-testid="connect-prompt" style={{ marginBottom: 16 }}>
          <span>未连接钱包：连接后可查看余额、我的加热与充值记录。</span>
          <SignInButton />
        </div>
      )}

      {!treasury && (
        <p className="form-error" role="alert">
          收款地址未配置（TREASURY_ADDRESS）。
        </p>
      )}

      <WalletPanel address={address} treasury={treasury} />
    </div>
  );
}
