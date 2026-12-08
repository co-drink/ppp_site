// GET /api/stars/me —— 当前登录地址的 Star 余额视图（全部来自账本，不查链）。
import { query } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getBalance, getStaked } from "@/lib/stars";
import { jsonFail, jsonOk } from "@/lib/validate";

export const dynamic = "force-dynamic";

type DepositRow = {
  tx_hash: string;
  usdc_amount: string;
  stars: string;
  block_number: string | number | null;
  log_index: number | null;
  created_at: string;
};

type StakeRow = {
  sourceId: number;
  sourceName: string;
  amount: string;
  updatedAt: string;
};

export async function GET() {
  const session = await requireSession().catch((e: unknown) =>
    e instanceof Response ? e : jsonFail({ error: "UNAUTHENTICATED" }, 401)
  );
  if (session instanceof Response) return session;

  const address = session.address;
  try {
    const [available, staked, deposits, stakes] = await Promise.all([
      getBalance(address),
      getStaked(address),
      query<DepositRow>(
        "select tx_hash, usdc_amount, stars, block_number, log_index, created_at " +
          "from star_deposits where address = $1 order by created_at desc limit 10",
        [address]
      ),
      query<StakeRow>(
        "select ss.source_id as \"sourceId\", s.name as \"sourceName\", ss.amount, ss.updated_at as \"updatedAt\" " +
          "from source_stakes ss join sources s on s.id = ss.source_id " +
          "where ss.address = $1 order by ss.amount desc, ss.source_id asc",
        [address]
      ),
    ]);

    return jsonOk({
      address,
      available,
      staked,
      total: available + staked,
      deposits: deposits.map((d) => ({
        txHash: d.tx_hash,
        usdcAmount: Number(d.usdc_amount),
        stars: Number(d.stars), // 旧字段，保留不删（不破坏旧调用方）
        tnt: Number(d.stars), // 与 stars 同值的 FUEL 口径新字段
        blockNumber: d.block_number === null ? null : Number(d.block_number),
        logIndex: d.log_index ?? null,
        createdAt: d.created_at,
      })),
      stakes: stakes.map((s) => ({
        sourceId: s.sourceId,
        sourceName: s.sourceName,
        amount: Number(s.amount),
        updatedAt: s.updatedAt,
      })),
    });
  } catch {
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
