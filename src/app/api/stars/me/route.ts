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
    const [available, deposits, fuel] = await Promise.all([
      getBalance(address),
      query<DepositRow>(
        "select tx_hash, usdc_amount, stars, block_number, log_index, created_at " +
          "from star_deposits where address = $1 order by created_at desc limit 10",
        [address]
      ),
      // 燃料投入（stake 通道已退役，FIXME 不再读 source_stakes）
      query<StakeRow>(
        "select l.source_id as \"sourceId\", coalesce(s.name, '未知源') as \"sourceName\", " +
          "       sum(-l.delta) as amount, max(l.created_at) as \"updatedAt\" " +
          "  from star_ledger l left join sources s on s.id = l.source_id " +
          " where l.address = $1 and l.kind = 'fuel_add' and l.source_id is not null " +
          " group by l.source_id, s.name order by 3 desc, 1 asc",
        [address]
      ),
    ]);

    return jsonOk({
      address,
      available,
      staked: 0, // 质押通道已退役（2026-12-09）：燃料是一次性划转，不再有"锁定量"
      total: available,
      deposits: deposits.map((d) => ({
        txHash: d.tx_hash,
        usdcAmount: Number(d.usdc_amount),
        stars: Number(d.stars), // 旧字段，保留不删（不破坏旧调用方）
        tnt: Number(d.stars), // 与 stars 同值的 FUEL 口径新字段
        blockNumber: d.block_number === null ? null : Number(d.block_number),
        logIndex: d.log_index ?? null,
        createdAt: d.created_at,
      })),
      fuel: fuel.map((s) => ({
        sourceId: s.sourceId,
        sourceName: s.sourceName,
        amount: Number(s.amount),
        updatedAt: s.updatedAt,
      })),
      stakes: [], // 兼容旧调用方：恒空
    });
  } catch {
    return jsonFail({ error: "DB_ERROR" }, 500);
  }
}
