// 媒体源的三态投票（点赞 / 点踩 / 未选择，两者互斥）——与播放器 `player_votes` 同构。
//
// Kevin 2026-12-09：卡片上加点赞/点踩，交互与 CSS 与播放器卡片一致；
// **不涉 FUEL 账本**（不扣余额、不写 star_ledger、不碰 trust_weight / fuel 账户）。
import { query, queryOne, withTransaction } from "./db";
import { StarsError } from "./stars";

export type SourceVoteChoice = "up" | "down" | "cancel";
export type SourceVoteCounts = { up: number; down: number; mine: "up" | "down" | null };

async function readCounts(
  tx: { query: <T>(sql: string, params?: unknown[]) => Promise<T[]> },
  addr: string,
  sourceId: number
): Promise<SourceVoteCounts> {
  const rows = await tx.query<{ vote: string; n: string }>(
    `select vote::text as vote, count(*)::text as n
       from source_votes where source_id = $1 group by vote`,
    [sourceId]
  );
  const mine = await tx.query<{ vote: string }>(
    "select vote::text as vote from source_votes where address = $1 and source_id = $2",
    [addr, sourceId]
  );
  const up = Number(rows.find((r) => Number(r.vote) === 1)?.n ?? 0);
  const down = Number(rows.find((r) => Number(r.vote) === -1)?.n ?? 0);
  const m = mine[0] ? Number(mine[0].vote) : null;
  return { up, down, mine: m === 1 ? "up" : m === -1 ? "down" : null };
}

export async function setSourceVote(
  address: string,
  sourceId: number,
  vote: SourceVoteChoice
): Promise<SourceVoteCounts> {
  if (!Number.isInteger(sourceId) || sourceId <= 0) {
    throw new StarsError("INVALID_ID", 400, "源 id 必须是正整数");
  }
  const target: number | null = vote === "up" ? 1 : vote === "down" ? -1 : vote === "cancel" ? null : NaN;
  if (Number.isNaN(target as number) || (target !== null && vote !== "up" && vote !== "down")) {
    throw new StarsError("INVALID_VOTE", 400, "vote 必须是 up / down / cancel");
  }
  const addr = address.trim().toLowerCase();

  return await withTransaction(async (tx) => {
    // 三态：目标与现有相同 → 取消（删行）；否则写入/覆盖。
    await tx.query(
      `with existing as (
         select vote from source_votes where address = $1 and source_id = $2
       ),
       removed as (
         delete from source_votes
          where address = $1 and source_id = $2
            and ($3::smallint is null or exists (select 1 from existing where vote = $3::smallint))
       )
       insert into source_votes as sv (address, source_id, vote, updated_at)
       select $1, $2, $3::smallint, now()
        where $3::smallint is not null
          and not exists (select 1 from existing where vote = $3::smallint)
       on conflict (address, source_id) do update set vote = excluded.vote, updated_at = now()`,
      [addr, sourceId, target]
    );
    return await readCounts(tx, addr, sourceId);
  });
}

/** 列表页批量读：`sourceId → {up, down, mine}`。 */
export async function listSourceVotes(
  sourceIds: number[],
  addr: string | null
): Promise<Map<number, SourceVoteCounts>> {
  const out = new Map<number, SourceVoteCounts>();
  for (const id of sourceIds) out.set(id, { up: 0, down: 0, mine: null });
  if (sourceIds.length === 0) return out;

  const rows = await query<{ source_id: number; vote: string; n: string }>(
    "select source_id, vote::text as vote, count(*)::text as n from source_votes where source_id = any($1::int[]) group by source_id, vote",
    [sourceIds]
  );
  for (const r of rows) {
    const cur = out.get(Number(r.source_id)) ?? { up: 0, down: 0, mine: null };
    if (Number(r.vote) === 1) cur.up = Number(r.n);
    else cur.down = Number(r.n);
    out.set(Number(r.source_id), cur);
  }
  if (addr) {
    const mine = await query<{ source_id: number; vote: string }>(
      "select source_id, vote::text as vote from source_votes where address = $1 and source_id = any($2::int[])",
      [addr.trim().toLowerCase(), sourceIds]
    );
    for (const m of mine) {
      const cur = out.get(Number(m.source_id));
      if (cur) cur.mine = Number(m.vote) === 1 ? "up" : "down";
    }
  }
  return out;
}

/** 单源读（弹层/接口返回用）。 */
export async function getSourceVotes(sourceId: number, addr: string | null): Promise<SourceVoteCounts> {
  const map = await listSourceVotes([sourceId], addr);
  return map.get(sourceId) ?? { up: 0, down: 0, mine: null };
}
