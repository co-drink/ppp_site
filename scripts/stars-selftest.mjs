// Star 积分自检（真后端 127.0.0.1:3100 + 真 Neon 库 + 真 Base 链）。
//
// 覆盖：
//   ① parseUsdcTransfer 纯函数单测（5 个 fixture：正常 / wrong sender / wrong treasury /
//      wrong token / 无 log）
//   ② 未登录调 stake → 401；余额 0 时 stake → 400
//   ③ 不存在的 tx hash → 404 TX_NOT_FOUND
//   ④ **真存在但不是你的** Base USDC 转账 → 400 WRONG_SENDER / NOT_TREASURY，且**绝不入账**
//      （star_deposits 无该 tx、账本余额不变）
//   ⑤ SQL seed 一笔 ledger deposit → stake 到源 id=2 → /api/sources 首条变 id=2 →
//      unstake 全部 → 排序恢复
//   ⑥ 防双花：star_deposits 主键、star_ledger unique(kind, ref) 重复插入必须 23505
//   ⑦ 余额不足 / 该源质押不足 / 金额位数非法
//
// 红线：临时私钥只进内存、绝不写文件或日志；不代签、不缓存链上余额；
//       自检结束清理自己造的测试数据（账本 / 质押 / 充值记录）。
//
// 用法：先 npm run build && npm start（或 npm run dev），再
//   node scripts/stars-selftest.mjs            # 默认 http://127.0.0.1:3100
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPublicClient, http, keccak256, toHex } from "viem";
import { base } from "viem/chains";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import pg from "pg";
import { parseUsdcTransfer, ERC20_TRANSFER_TOPIC } from "../src/lib/usdc.ts";

const { Client } = pg;

const BASE = (process.env.STARS_SELFTEST_URL ?? "http://127.0.0.1:3100").replace(/\/+$/, "");
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const USDC_DECIMALS = 6;
const CHAIN_ID = 8453;
const MIN_CONFIRMATIONS = 3;

let failures = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures += 1;
};

const postJson = async (path, body, extraHeaders = {}) => {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  const setCookie =
    typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return { status: res.status, json, setCookie };
};

const getJson = async (path, extraHeaders = {}) => {
  const res = await fetch(`${BASE}${path}`, { headers: extraHeaders });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
};

function dbUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const cands = [
    path.join(os.homedir(), ".config", "ppp", "neon.env"),
    path.join(process.cwd(), ".env.local"),
    path.join(path.dirname(new URL(import.meta.url).pathname), "..", ".env.local"),
  ];
  for (const p of cands) {
    if (!fs.existsSync(p)) continue;
    const m = fs.readFileSync(p, "utf8").match(/^DATABASE_URL=(.*)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, "");
  }
  throw new Error("DATABASE_URL 未找到");
}

// ── 小工具 ──────────────────────────────────────────────────────────────
const padAddr = (a) => "0x" + a.replace(/^0x/, "").toLowerCase().padStart(64, "0");
const u256 = (n) => "0x" + BigInt(n).toString(16).padStart(64, "0");
const mkLog = (address, from, to, amount, logIndex) => ({
  address,
  topics: [ERC20_TRANSFER_TOPIC, padAddr(from), padAddr(to)],
  data: u256(amount),
  logIndex,
});

async function main() {
  // ═══════ ① parseUsdcTransfer 纯函数单测 ═══════
  console.log("\n── ① parseUsdcTransfer 单测（fixture）──");
  const user = "0x1111111111111111111111111111111111111111";
  const other = "0x2222222222222222222222222222222222222222";
  const treasury = "0x0318FE58167aD78D2E2409098809f6f8777279e6";
  const notUsdc = "0x3333333333333333333333333333333333333333";
  const ONE = 10n ** BigInt(USDC_DECIMALS);

  const sigTopic = keccak256(toHex("Transfer(address,address,uint256)"));
  check(
    "ERC20_TRANSFER_TOPIC == keccak256('Transfer(address,address,uint256)')",
    sigTopic === ERC20_TRANSFER_TOPIC,
    sigTopic
  );

  // 1) 正常：from=user → to=treasury，1.5 USDC
  const ok1 = parseUsdcTransfer(
    { logs: [mkLog(USDC, user, treasury, (15n * ONE) / 10n, 7)] },
    { treasury, usdc: USDC, from: user }
  );
  check(
    "fixture1 正常 → {amount:1.5 USDC, logIndex:7}",
    ok1.amount === (15n * ONE) / 10n && ok1.logIndex === 7,
    JSON.stringify(ok1, (k, v) => (typeof v === "bigint" ? String(v) : v))
  );

  // 2) wrong sender：别人付的钱
  const ok2 = parseUsdcTransfer(
    { logs: [mkLog(USDC, other, treasury, ONE, 3)] },
    { treasury, usdc: USDC, from: user }
  );
  check("fixture2 wrong sender → WRONG_SENDER", ok2.reason === "WRONG_SENDER", JSON.stringify(ok2));

  // 3) wrong treasury：打给了别人
  const ok3 = parseUsdcTransfer(
    { logs: [mkLog(USDC, user, other, ONE, 3)] },
    { treasury, usdc: USDC, from: user }
  );
  check("fixture3 wrong treasury → NOT_TREASURY", ok3.reason === "NOT_TREASURY", JSON.stringify(ok3));

  // 4) wrong token：别的代币打给 treasury
  const ok4 = parseUsdcTransfer(
    { logs: [mkLog(notUsdc, user, treasury, ONE, 3)] },
    { treasury, usdc: USDC, from: user }
  );
  check("fixture4 wrong token → NOT_USDC", ok4.reason === "NOT_USDC", JSON.stringify(ok4));

  // 5) 无 log
  const ok5 = parseUsdcTransfer({ logs: [] }, { treasury, usdc: USDC, from: user });
  check("fixture5 无 log → NOT_USDC", ok5.reason === "NOT_USDC", JSON.stringify(ok5));

  // ═══════ 登录 ═══════
  console.log("\n── 登录（临时私钥只进内存）──");
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  const address = account.address.toLowerCase();
  console.log(`自检账户地址（私钥不打印）: ${address}`);

  const c = await postJson("/api/auth/challenge", { address });
  check("challenge 200", c.status === 200, `status=${c.status}`);
  const signature = await account.signMessage({ message: c.json.message });
  const v = await postJson("/api/auth/verify", {
    address,
    signature,
    challengeToken: c.json.challengeToken,
  });
  check("verify 200", v.status === 200, `status=${v.status}`);
  const cookieHeader = (v.setCookie?.[0] ?? "").split(";")[0];
  check("拿到 ppp_session cookie", cookieHeader.startsWith("ppp_session="));
  const auth = { cookie: cookieHeader };

  // ═══════ ② 未登录 / 余额 0 ═══════
  console.log("\n── ② 未登录与余额不足 ──");
  const anonStake = await postJson("/api/sources/2/stake", { amount: "1" });
  check("未登录 stake → 401", anonStake.status === 401, `status=${anonStake.status}`);
  const anonUnstake = await postJson("/api/sources/2/unstake", { amount: "1" });
  check("未登录 unstake → 401", anonUnstake.status === 401, `status=${anonUnstake.status}`);
  const anonMe = await getJson("/api/stars/me");
  check("未登录 GET /api/stars/me → 401", anonMe.status === 401, `status=${anonMe.status}`);

  const me0 = await getJson("/api/stars/me", auth);
  check(
    "新地址余额 available=0 / staked=0 / total=0",
    me0.status === 200 && me0.json.available === 0 && me0.json.staked === 0 && me0.json.total === 0,
    JSON.stringify({ status: me0.status, available: me0.json?.available, staked: me0.json?.staked })
  );

  const broke = await postJson("/api/sources/2/stake", { amount: "1" }, auth);
  check(
    "余额 0 时 stake → 400 INSUFFICIENT_BALANCE",
    broke.status === 400 && broke.json?.error === "INSUFFICIENT_BALANCE",
    `status=${broke.status} body=${JSON.stringify(broke.json)}`
  );

  const badAmt = await postJson("/api/sources/2/stake", { amount: "0.1234567" }, auth);
  check(
    "7 位小数 → 400 INVALID_AMOUNT",
    badAmt.status === 400 && badAmt.json?.error === "INVALID_AMOUNT",
    `status=${badAmt.status} body=${JSON.stringify(badAmt.json)}`
  );
  const zeroAmt = await postJson("/api/sources/2/stake", { amount: "0" }, auth);
  check(
    "金额 0 → 400 INVALID_AMOUNT",
    zeroAmt.status === 400 && zeroAmt.json?.error === "INVALID_AMOUNT",
    `status=${zeroAmt.status}`
  );

  // ═══════ ③ 不存在的 tx ═══════
  console.log("\n── ③ 不存在的 tx hash ──");
  const ghostTx = keccak256(toHex(`ppp-nonexistent-${Date.now()}-${Math.random()}`));
  const ghost = await postJson("/api/stars/deposit", { txHash: ghostTx }, auth);
  check(
    "不存在的 tx → 404 TX_NOT_FOUND",
    ghost.status === 404 && ghost.json?.error === "TX_NOT_FOUND",
    `status=${ghost.status} body=${JSON.stringify(ghost.json)}`
  );

  // ═══════ ④ 真存在但不是你的 tx ═══════
  console.log("\n── ④ 真存在但不是你的 Base USDC 转账 ──");
  const RPC_URL = process.env.BASE_RPC_URL || "https://base-rpc.publicnode.com";
  console.log(`  RPC=${RPC_URL}`);
  const rpc = createPublicClient({
    chain: base,
    transport: http(RPC_URL),
  });
  let head = 0n;
  try {
    head = await rpc.getBlockNumber();
  } catch (e) {
    console.log(`  getBlockNumber 失败: ${String(e?.message ?? e).slice(0, 160)}`);
  }
  let logs = [];
  let getLogsErr = null;
  // 公共 RPC 常对 eth_getLogs 返 429 / 块数限制：窗口 500 → 250 → 125 逐次减半重试
  for (const back of [500n, 250n, 125n]) {
    try {
      logs = await rpc.getLogs({
        address: USDC,
        fromBlock: head - back,
        toBlock: head,
        topics: [ERC20_TRANSFER_TOPIC],
      });
      getLogsErr = null;
      if (logs.length) break;
    } catch (e) {
      getLogsErr = e;
      console.log(`  getLogs(窗口 ${back}) 失败，缩小窗口重试: ${String(e?.message ?? e).slice(0, 160)}`);
    }
  }
  check(
    "在 Base 上找到真实 USDC Transfer 日志",
    logs.length > 0,
    `logs=${logs.length}${getLogsErr ? ` lastErr=${String(getLogsErr?.message ?? getLogsErr).slice(0, 120)}` : ""}`
  );
  if (logs.length === 0) {
    console.log("\nselftest: 环境失败——取不到链上样本（RPC 不可用或 eth_getLogs 被限流），如实报 FAIL，不伪装通过");
    process.exit(1);
  }
  const victimTx = logs[0].transactionHash;
  const victimLogIndex = Number(logs[0].logIndex);
  console.log(`  样本 tx=${victimTx} logIndex=${victimLogIndex}（发起人不是本测试地址）`);

  const foreign = await postJson("/api/stars/deposit", { txHash: victimTx }, auth);
  check(
    "别人的 tx → 400 且码为 WRONG_SENDER / NOT_TREASURY",
    foreign.status === 400 &&
      (foreign.json?.error === "WRONG_SENDER" || foreign.json?.error === "NOT_TREASURY"),
    `status=${foreign.status} body=${JSON.stringify(foreign.json)}`
  );

  // 确认**没有入账**
  const meAfter = await getJson("/api/stars/me", auth);
  check(
    "别人的 tx 未入账（available 仍为 0）",
    meAfter.json?.available === 0,
    `available=${meAfter.json?.available}`
  );
  {
    const client = new Client({ connectionString: dbUrl() });
    await client.connect();
    const dep = await client.query("select count(*)::int n from star_deposits where tx_hash = $1", [
      victimTx.toLowerCase(),
    ]);
    const led = await client.query("select count(*)::int n from star_ledger where address = $1", [address]);
    check(
      "star_deposits 无该 tx（防冒用）",
      dep.rows[0].n === 0,
      `count=${dep.rows[0].n}`
    );
    check("该地址账本仍为空", led.rows[0].n === 0, `count=${led.rows[0].n}`);
    await client.end();
  }

  // ═══════ ⑤ seed → stake → 排序变化 → unstake → 恢复 ═══════
  console.log("\n── ⑤ seed 账本 → 质押改变排序 → 撤回恢复 ──");
  const client = new Client({ connectionString: dbUrl() });
  await client.connect();
  const seedRef = `selftest-seed-${Date.now()}`;
  const SEED = "100.000000";
  await client.query(
    "insert into star_ledger (address, delta, kind, ref) values ($1, $2::numeric, 'deposit', $3)",
    [address, SEED, seedRef]
  );
  const afterSeed = await getJson("/api/stars/me", auth);
  check(
    "seed 后 available=100",
    afterSeed.json?.available === 100,
    `available=${afterSeed.json?.available}`
  );

  const before = await getJson("/api/sources");
  const beforeOrder = before.json.sources.map((s) => s.id);
  const beforeFirst = beforeOrder[0];
  const beforeTw2 = before.json.sources.find((s) => s.id === 2)?.trustWeight;
  console.log(`  质押前顺序: [${beforeOrder.join(", ")}]  id=2 trustWeight=${beforeTw2}`);
  check("质押前 id=2 trustWeight = 0", Number(beforeTw2) === 0, String(beforeTw2));

  const stakeRes = await postJson("/api/sources/2/stake", { amount: "40" }, auth);
  check(
    "stake 40 到源 id=2 → 200",
    stakeRes.status === 200,
    `status=${stakeRes.status} body=${JSON.stringify(stakeRes.json)}`
  );
  check(
    "stake 返回 available=60 / staked=40 / trustWeight=40",
    stakeRes.json?.available === 60 &&
      stakeRes.json?.staked === 40 &&
      stakeRes.json?.trustWeight === 40,
    JSON.stringify(stakeRes.json)
  );

  const mid = await getJson("/api/sources");
  const midOrder = mid.json.sources.map((s) => s.id);
  const midFirst = midOrder[0];
  const midTw2 = Number(mid.json.sources.find((s) => s.id === 2)?.trustWeight);
  console.log(`  质押后顺序: [${midOrder.join(", ")}]  id=2 trustWeight=${midTw2}`);
  check("/api/sources 首条变成 id=2", midFirst === 2, `first=${midFirst}`);
  check("id=2 trustWeight=40 且排第一", midTw2 === 40 && midOrder[0] === 2, `tw=${midTw2}`);
  check(
    "trustWeight 出现在返回体",
    mid.json.sources.every((s) => typeof s.trustWeight === "number"),
    JSON.stringify(mid.json.sources.map((s) => [s.id, s.trustWeight]))
  );

  // 该源质押不足
  const tooMuch = await postJson("/api/sources/2/unstake", { amount: "999" }, auth);
  check(
    "撤回超过该源质押 → 400 INSUFFICIENT_STAKE",
    tooMuch.status === 400 && tooMuch.json?.error === "INSUFFICIENT_STAKE",
    `status=${tooMuch.status} body=${JSON.stringify(tooMuch.json)}`
  );

  const unstake10 = await postJson("/api/sources/2/unstake", { amount: "10" }, auth);
  check(
    "撤回 10 → available=70 / staked=30 / trustWeight=30",
    unstake10.status === 200 &&
      unstake10.json?.available === 70 &&
      unstake10.json?.staked === 30 &&
      unstake10.json?.trustWeight === 30,
    JSON.stringify(unstake10.json)
  );

  const unstakeRest = await postJson("/api/sources/2/unstake", { amount: "30" }, auth);
  check(
    "撤回剩余 30 → available=100 / staked=0 / trustWeight=0",
    unstakeRest.status === 200 &&
      unstakeRest.json?.available === 100 &&
      unstakeRest.json?.staked === 0 &&
      unstakeRest.json?.trustWeight === 0,
    JSON.stringify(unstakeRest.json)
  );

  const after = await getJson("/api/sources");
  const afterOrder = after.json.sources.map((s) => s.id);
  const afterTw2 = Number(after.json.sources.find((s) => s.id === 2)?.trustWeight);
  console.log(`  撤回后顺序: [${afterOrder.join(", ")}]  id=2 trustWeight=${afterTw2}`);
  check("撤回后排序恢复", afterOrder.join(",") === beforeOrder.join(","), `now=[${afterOrder.join(",")}] was=[${beforeOrder.join(",")}]`);
  check("撤回后 id=2 trustWeight=0", afterTw2 === 0, String(afterTw2));

  // ═══════ ⑥ 防双花（DB 唯一约束）═══════
  console.log("\n── ⑥ 防双花：唯一约束 ──");
  const FAKE_TX = "0x" + "ab".repeat(32);
  const insFake = () =>
    client
      .query(
        "insert into star_deposits (tx_hash, address, usdc_amount, stars, chain_id) values ($1,$2,1,1,$3)",
        [FAKE_TX, address, CHAIN_ID]
      )
      .then(() => null)
      .catch((e) => e);
  await insFake(); // 先建立该 tx（若库里已有则忽略），保证第二次必然是重复插入
  const dupDeposit = await insFake();
  check("star_deposits 主键重复插入被拒（23505）", dupDeposit?.code === "23505", `code=${dupDeposit?.code}`);

  const dupLedger = await client
    .query("insert into star_ledger (address, delta, kind, ref) values ($1, 1, 'deposit', $2)", [
      address,
      seedRef,
    ])
    .then(() => null)
    .catch((e) => e);
  check(
    "star_ledger unique(kind, ref) 重复入账被拒（23505）",
    dupLedger?.code === "23505",
    `code=${dupLedger?.code}`
  );

  const meDup = await getJson("/api/stars/me", auth);
  check(
    "两次尝试后余额未被双花（仍 100）",
    meDup.json?.available === 100,
    `available=${meDup.json?.available}`
  );

  // ═══════ 清理测试数据 ═══════
  console.log("\n── 清理自检数据 ──");
  await client.query("delete from star_deposits where address = $1", [address]);
  await client.query("delete from source_stakes where address = $1", [address]);
  await client.query("delete from star_ledger where address = $1", [address]);
  const leftover = await client.query(
    "select (select count(*)::int from star_ledger where address=$1) a, " +
      "(select count(*)::int from star_deposits where address=$1) b, " +
      "(select count(*)::int from source_stakes where address=$1) c",
    [address]
  );
  check(
    "测试地址数据已清理（账本/充值/质押均为 0）",
    leftover.rows[0].a === 0 && leftover.rows[0].b === 0 && leftover.rows[0].c === 0,
    JSON.stringify(leftover.rows[0])
  );
  const clean = await client.query(
    "select id, trust_weight::text tw from sources where status='active' order by id"
  );
  check(
    "所有源 trust_weight 归零",
    clean.rows.every((r) => Number(r.tw) === 0),
    clean.rows.map((r) => `${r.id}:${r.tw}`).join(" ")
  );
  await client.end();

  const finalOrder = await getJson("/api/sources");
  console.log(
    `  最终顺序: [${finalOrder.json.sources.map((s) => s.id).join(", ")}]（质押前 [${beforeOrder.join(", ")}]）`
  );

  console.log(failures === 0 ? "\nstars-selftest: 全部通过" : `\nstars-selftest: ${failures} 项失败`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("stars-selftest 运行失败:", err?.message ?? err);
  process.exit(1);
});
