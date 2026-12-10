-- PPP site schema (idempotent). Driver: pg / Neon Postgres.

-- `protocol` / `content_type` 自 2026-12-06 起由**服务端按源文档自动识别**：
-- 判不出已知形态就写 NULL（不阻塞提交），故两列**可空**；`protocol` 的 CHECK 保留
-- （NULL 天然通过 CHECK）。老库由下面的幂等 DO 块 DROP NOT NULL，新库建表即为可空。
-- `protocol` 三值：`l0`（静态 JSON）/ `hpp`（第三方 HPP 模块）/ `ppp`（PPP 原生插件）。
CREATE TABLE IF NOT EXISTS sources (
  id serial PRIMARY KEY,
  name text NOT NULL,
  protocol text CHECK (protocol IN ('l0','hpp','ppp')),
  url text NOT NULL,
  content_type text,
  description text,
  risk_level text NOT NULL DEFAULT 'safe',
  status text NOT NULL DEFAULT 'pending',
  submitted_by_address text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz
);

CREATE TABLE IF NOT EXISTS posts (
  id serial PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  author_address text,
  author_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS replies (
  id serial PRIMARY KEY,
  post_id int NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  body text NOT NULL,
  author_address text,
  author_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- 钱包签名登录：一次性挑战码（nonce 单次使用，验证成功即删）。
CREATE TABLE IF NOT EXISTS wallet_auth_challenge (
  nonce text PRIMARY KEY,
  address text NOT NULL,
  message text NOT NULL,
  issued_at bigint NOT NULL,
  expires_at bigint NOT NULL
);

-- 钱包地址用户表（登录时 upsert，last_seen_at 每次登录刷新）。
CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  address text UNIQUE NOT NULL,
  display_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);

-- ── 自动识别迁移（幂等）：sources.protocol / sources.content_type 放宽为可空。──
-- 已有数据**一行不改**（只动列属性，不 UPDATE）；连跑两次 npm run migrate 输出一致。
DO $ppp_nullable$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sources'
      AND column_name = 'protocol' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE sources ALTER COLUMN protocol DROP NOT NULL;
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sources'
      AND column_name = 'content_type' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE sources ALTER COLUMN content_type DROP NOT NULL;
  END IF;
END
$ppp_nullable$;

-- ── protocol 三值迁移（幂等，2026-12-06 Kevin 裁定）：新增 `ppp` = PPP 原生插件模式。──
-- 先 DROP IF EXISTS 再 ADD：连跑两次 npm run migrate 不报错；已有数据**一行不改**。
ALTER TABLE sources DROP CONSTRAINT IF EXISTS sources_protocol_check;
ALTER TABLE sources ADD CONSTRAINT sources_protocol_check
  CHECK (protocol IS NULL OR protocol IN ('l0','hpp','ppp'));

CREATE INDEX IF NOT EXISTS idx_sources_status_created ON sources (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_replies_post_created ON replies (post_id, created_at);
CREATE INDEX IF NOT EXISTS idx_wallet_auth_challenge_expires ON wallet_auth_challenge (expires_at);

-- ── 列改名迁移（幂等）：author_email → author_address、submitted_by → submitted_by_address。
-- 旧 seed 值（邮箱 / 任意非地址文本）一律置为零地址；已是地址的值不动。
-- 注意：migrate.mjs 的语句切分支持 dollar-quoting（$ + 标签名 + $），故下面的 DO 块可安全内嵌分号。

DO $ppp_migrate$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'posts' AND column_name = 'author_email'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'posts' AND column_name = 'author_address'
  ) THEN
    ALTER TABLE posts RENAME COLUMN author_email TO author_address;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'replies' AND column_name = 'author_email'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'replies' AND column_name = 'author_address'
  ) THEN
    ALTER TABLE replies RENAME COLUMN author_email TO author_address;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sources' AND column_name = 'submitted_by'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sources' AND column_name = 'submitted_by_address'
  ) THEN
    ALTER TABLE sources RENAME COLUMN submitted_by TO submitted_by_address;
  END IF;
END
$ppp_migrate$;

UPDATE posts SET author_address = '0x0000000000000000000000000000000000000000'
 WHERE author_address IS NOT NULL AND author_address !~ '^0x[0-9a-fA-F]{40}$';

UPDATE replies SET author_address = '0x0000000000000000000000000000000000000000'
 WHERE author_address IS NOT NULL AND author_address !~ '^0x[0-9a-fA-F]{40}$';

UPDATE sources SET submitted_by_address = '0x0000000000000000000000000000000000000000'
 WHERE submitted_by_address IS NOT NULL AND submitted_by_address !~ '^0x[0-9a-fA-F]{40}$';

-- ── Star 积分体系（Base USDC 充值 → 账本 → 源质押 → trust_weight）──
-- 余额只来自账本（star_ledger），链上查询只用于「验证一笔充值」，绝不作为余额依据。

-- 1) 源的质押权重：由该源的质押总额重算（recomputeTrustWeight）。
ALTER TABLE sources ADD COLUMN IF NOT EXISTS trust_weight numeric(20,6) NOT NULL DEFAULT 0;

-- 2) 账本：delta > 0 入账、< 0 质押流出；available = sum(delta)。
--    unique(kind, ref) 部分唯一索引 = 幂等防双花的关键（deposit 的 ref = tx_hash）。
--    内部表名保留 star_ledger；用户可见口径统一为 FUEL（展示名，2026-12-08 起）。
CREATE TABLE IF NOT EXISTS star_ledger (
  id bigserial PRIMARY KEY,
  address text NOT NULL,
  delta numeric(20,6) NOT NULL,
  kind text NOT NULL,
  ref text,
  source_id int,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_star_ledger_kind_ref ON star_ledger (kind, ref) WHERE ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_star_ledger_address ON star_ledger (address);

-- 3) 已入账充值（tx_hash 主键 = 同一笔链上交易永远只能入账一次）。
CREATE TABLE IF NOT EXISTS star_deposits (
  tx_hash text PRIMARY KEY,
  address text NOT NULL,
  usdc_amount numeric(20,6) NOT NULL,
  stars numeric(20,6) NOT NULL,
  chain_id int NOT NULL,
  block_number bigint,
  log_index int,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 入账当时的兑换率（1 USDC = rate FUEL）。可空 = 老行没有记录；**只写不改**（历史不追溯）。
ALTER TABLE star_deposits ADD COLUMN IF NOT EXISTS rate numeric;

-- ── 成人标记（v0.8 §3.10 / §3.8）。
--    幂等加列：连跑两次 npm run migrate 不报错（ADD COLUMN IF NOT EXISTS）。
--    **@deprecated（v1.0.4）**：列保留但不再写入；成人 = `rate ∈ {u,v,w,x}` 派生，
--    真相源是 `sources.rate`（见 /api/sources 与 /api/sources.json）。──
ALTER TABLE sources ADD COLUMN IF NOT EXISTS mature boolean NOT NULL DEFAULT false;

-- ── 评级唯一来源（v1.0.4）：`rate` = 评级字母（a–x，值即字母，类由它推导）。
--    提交侧五选一（G / PG / PG-13 / R / NC-17）→ 落库唯一评级字母；
--    回填在 scripts/migrate.mjs（rating_class → 宽字母，再按 sha256(源 URL) % 2 选宽/严）。
--    幂等：ADD COLUMN IF NOT EXISTS + 约束存在性检查，连跑两次不报错。──
ALTER TABLE sources ADD COLUMN IF NOT EXISTS rate text;
DO $ppp_rate$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sources_rate_check') THEN
    ALTER TABLE sources ADD CONSTRAINT sources_rate_check
      CHECK (rate IS NULL OR rate ~ '^[a-x]$');
  END IF;
END $ppp_rate$;

-- ── 内容评级（v1.0 字母表）：`rating_class ∈ {g,pg,pg13,r,nc17}`。
--    **@deprecated（v1.0.4）**：列与约束保留但**不再写入**；评级唯一来源是 `sources.rate`。──
ALTER TABLE sources ADD COLUMN IF NOT EXISTS rating_class text;
DO $ppp_rating_class$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sources_rating_class_check') THEN
    ALTER TABLE sources ADD CONSTRAINT sources_rating_class_check
      CHECK (rating_class IS NULL OR rating_class IN ('g','pg','pg13','r','nc17'));
  END IF;
END $ppp_rating_class$;


-- ── 同 URL 去重（v0.8.1）：规范化地址列 url_norm + 唯一索引 uq_sources_url_norm。
--    规范化函数只有一处：site/src/lib/url-norm.ts（提交与回填共用）。
--    回填与建索引在 scripts/migrate.mjs 里按「加列 → 回填 → 查重 → 建索引」顺序执行，
--    故这里只保证列存在（避免建索引时列还没回填）。──
ALTER TABLE sources ADD COLUMN IF NOT EXISTS url_norm text;

-- ── 稳定源标识（v1.2 §0.1 / §3.2 / §3.9）：sources.source_id = 导入深链里的 `&id=` 值。
--    规范口径：`^[a-z0-9]{8}$`（8 位小写字母 / 数字、无前缀），源登记侧分配的**稳定不透明
--    标识**；MUST **只依赖该源在登记库里的标识（本表主键 id）生成**，MUST NOT 由 URL / 域名 /
--    路径 / 内容哈希 / 提交者地址派生 —— 镜像替换会改域名、源可转让换人维护、内容随版本变化、
--    提交者常只是转载者，任何派生值都会漂移，漂移就把同一源拆成两个。
--    实现：GENERATED ALWAYS AS (ppp_source_id(id)) STORED —— 由主键确定性派生，INSERT..RETURNING
--    直接拿到终值，应用层不参与、也不会重复生成；跨内容版本与跨 URL 变更天然稳定
--    （管理员改 URL / 重算 sha256 / 重新发布一律不动本列，因为 id 不变）。
--    v1.1 旧形态（`ppp_` + 10 位）已作废：v1.2 起整列重算，旧值不保留（无兼容层）。
--    幂等：函数 CREATE OR REPLACE + DO 块只在「列还不是生成列」时重建；连跑两次不重复执行。
CREATE OR REPLACE FUNCTION ppp_source_id(p_id bigint) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT AS $ppp_sid_fn$
DECLARE
  v bigint;
  s text := '';
  d int;
  alpha text := '0123456789abcdefghijklmnopqrstuvwxyz';
BEGIN
  -- 用 md5(id) 的前 48 位做基数，转 8 位 base36（字母表 [0-9a-z] ⊂ [a-z0-9]，规范允许）。
  v := ('x' || substr(md5(p_id::text), 1, 12))::bit(48)::bigint;
  FOR i IN 1..8 LOOP
    d := (v % 36)::int;
    s := substr(alpha, d + 1, 1) || s;
    v := v / 36;
  END LOOP;
  RETURN s;
END $ppp_sid_fn$;

DO $ppp_source_id$ BEGIN
  -- 只在旧形态（普通列 / 旧约束）存在时迁移一次；已是生成列就跳过。
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'sources'
       AND column_name = 'source_id'
       AND is_generated <> 'ALWAYS'
  ) THEN
    ALTER TABLE sources DROP CONSTRAINT IF EXISTS sources_source_id_check;
    DROP INDEX IF EXISTS uq_sources_source_id;
    ALTER TABLE sources DROP COLUMN source_id;
    ALTER TABLE sources ADD COLUMN source_id text
      GENERATED ALWAYS AS (ppp_source_id(id)) STORED;
    ALTER TABLE sources ALTER COLUMN source_id SET NOT NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sources_source_id_check') THEN
    ALTER TABLE sources ADD CONSTRAINT sources_source_id_check
      CHECK (source_id ~ '^[a-z0-9]{8}$');
  END IF;
END $ppp_source_id$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sources_source_id ON sources (source_id);

-- 4) 每地址对每个源的质押额（撤回即减少，随时可撤，Star 不消耗）。
CREATE TABLE IF NOT EXISTS source_stakes (
  source_id int NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  address text NOT NULL,
  amount numeric(20,6) NOT NULL CHECK (amount >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_id, address)
);
CREATE INDEX IF NOT EXISTS idx_source_stakes_address ON source_stakes (address);

-- ── 播放器（社区提交，Kevin 2026-12-06）：players + player_votes ──
-- 红线：
--   · 播放器由社区提交，**必须带 GitHub 仓库地址**；卡片下载地址**派生**为
--     repo_url + '/releases'（见 src/lib/players.ts#playerDownloadUrl），**不落库、不存死链**；
--   · 热度是**三态投票**（加热 / 冷却 / 未选择），**与 TNT 账本完全无关**：
--     不扣余额、不写 star_ledger、不碰 trust_weight；媒体源的 TNT 质押链路一字不改。
CREATE TABLE IF NOT EXISTS players (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  platforms text[] NOT NULL DEFAULT '{}',
  repo_url text NOT NULL,
  version text,
  status text NOT NULL DEFAULT 'active',
  submitted_by_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 同一 GitHub 仓库只收一次（大小写不敏感；uq_players_repo 冲突 = 「已存在」）。
CREATE UNIQUE INDEX IF NOT EXISTS uq_players_repo ON players (lower(repo_url));

-- 投票表：vote +1 = 加热、-1 = 冷却（CHECK 定死二值）。
-- **三态由行存在性表达：无行 = 未选择**（同一选项再点 = 删行回未选择，见 setPlayerVote）。
-- 主键 (address, player_id) = 每地址对每播放器至多一行 → 加热/冷却互斥、并发不产生重复行。
CREATE TABLE IF NOT EXISTS player_votes (
  address text NOT NULL,
  player_id int NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  vote smallint NOT NULL CHECK (vote IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (address, player_id)
);
CREATE INDEX IF NOT EXISTS idx_player_votes_player ON player_votes (player_id);

-- ── 运行时可配置项（settings，2026-12-08 阶段 A）：key → value 单表。──
-- 当前唯一项：`fuel_usdc_rate` = 1 USDC 兑换多少 FUEL（正整数，后台可改）。
-- 种子只在 key 缺失时写入（ON CONFLICT DO NOTHING）：连跑两次 npm run migrate
-- **不覆盖**管理员改过的人工值（硬验收 2）。
CREATE TABLE IF NOT EXISTS settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO settings (key, value) VALUES ('fuel_usdc_rate', '1000')
 ON CONFLICT (key) DO NOTHING;

-- ── 源的备用地址（source_mirrors，阶段 A 数据层；UI 属后一阶段）。──
-- 每条备用地址按斐波那契计费（第 n 个 = fib(n+1) FUEL，见 src/lib/fuel.ts#mirrorFee），
-- 扣费写 star_ledger(kind='mirror_fee', ref='mirror:<source_id>:<position>')，
-- unique(source_id, position) 与该 ref 的 unique(kind, ref) 双重防重复扣。
-- **扣了就扣**：删备域不退费（本阶段只有新增接口，删除留 soft-delete 列 deleted_at）。
CREATE TABLE IF NOT EXISTS source_mirrors (
  id bigserial PRIMARY KEY,
  source_id int NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  url text NOT NULL,
  position int NOT NULL,
  fee_paid numeric(20,6) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (source_id, position)
);
CREATE INDEX IF NOT EXISTS idx_source_mirrors_source ON source_mirrors (source_id) WHERE deleted_at IS NULL;

-- ── 源统计（CR-源统计stats能力与日更口径 §3.2，2026-12-08）：每源一行，**惰性计算**。──
-- 口径：
--   · `as_of` = 上游数据观测时刻（L0 取文档 generatedAt/updatedAt；L1 取插件返回的 asOf），
--     **绝不填当前时间**；拿不到就不写行（或保留旧行）。
--   · `captured_at` = 本站**上次成功**写入的时刻（限流依据：24h 内直接返回，不再打上游）。
--   · `attempts` / `last_attempt_at` / `failed` 只服务于限流与 stale：
--     抢锁 = `update ... where last_attempt_at is null or last_attempt_at < now() - interval '1 hour'`；
--     连续 2 次失败且 24h 内 → 当天不再打上游；失败只置 `failed = true`（保留旧数值）。
--   · `null` 与 `0` 严格区分：null = 拿不到（禁止编数），0 = 确实没有。
-- 幂等：CREATE TABLE IF NOT EXISTS；连跑两次 npm run migrate 不报错、不改已有行。
CREATE TABLE IF NOT EXISTS source_stats (
  source_id int PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  as_of timestamptz NOT NULL,
  items int,
  episodes int,
  daily_new int,
  daily_new_episodes int,
  confidence_items text NOT NULL CHECK (confidence_items IN ('exact','estimate')),
  confidence_daily text NOT NULL CHECK (confidence_daily IN ('exact','estimate')),
  algo_note text,
  captured_at timestamptz NOT NULL DEFAULT now(),
  attempts int NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  failed boolean NOT NULL DEFAULT false
);

-- ── 源燃料账户 / PIN / 点赞点踩（Kevin 2026-12-09）──────────────────────────────
-- 模型：
--   · **源燃料账户**（source_fuel）：每源一行。用户「添加燃料」= 从自己余额划转到该源账户，
--     **不退**；`balance` 是还没烧掉的结余，`consumed` 是历史累计已消耗（只增不减），
--     `accrued_at` 是上次结算时刻。
--   · **PIN**（source_pins）：发布者本人或管理员可设，`rate` = 火力（FUEL/天，整数 ≥1）。
--     PIN 会**持续消耗源账户**；账户烧到 0 ⇒ **PIN 自动失效（删行）**，排序回落；
--     账户之后重新充燃料也**不会自动恢复 PIN**（需重新 PIN）。
--   · **点赞/点踩**（source_votes）：三态（+1 / -1 / 无行），与 FUEL 无关，口径同 player_votes。
-- 结算：**惰性结算**（读列表 / 写操作时按 `accrued_at` 结算），不需要 cron。
CREATE TABLE IF NOT EXISTS source_fuel (
  source_id int PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  balance numeric(20,6) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  consumed numeric(20,6) NOT NULL DEFAULT 0 CHECK (consumed >= 0),
  accrued_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS source_pins (
  source_id int PRIMARY KEY REFERENCES sources(id) ON DELETE CASCADE,
  rate numeric(20,6) NOT NULL CHECK (rate >= 1),
  set_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_source_pins_rate ON source_pins (rate DESC);

CREATE TABLE IF NOT EXISTS source_votes (
  address text NOT NULL,
  source_id int NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  vote smallint NOT NULL CHECK (vote IN (-1, 1)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (address, source_id)
);
CREATE INDEX IF NOT EXISTS idx_source_votes_source ON source_votes (source_id);

-- 老「加热/质押」退役（Kevin 定：迁移、不退）：把每个源的质押总额转进源燃料账户，
-- 然后清空质押表。幂等：第二次跑时表已空，sum 为 0，不会重复加。
INSERT INTO source_fuel (source_id, balance)
SELECT source_id, sum(amount) FROM source_stakes GROUP BY source_id
ON CONFLICT (source_id) DO UPDATE SET balance = source_fuel.balance + EXCLUDED.balance, updated_at = now();
DELETE FROM source_stakes;

-- ── FUEL 整数化 + PIN 整天预扣（Kevin 2026-12-09）────────────────────────────
-- 口径：FUEL 最小单位 1（没有 0.5 / 0.01）；PIN 按「整天」预扣，没有半天颗粒度。
-- 幂等：靠 settings 里的标记只跑一次（保证 accrued_at 的相位不被每次 migrate 重置）。
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM settings WHERE key = 'fuel_integer_v1') THEN
    UPDATE source_fuel
       SET balance = floor(balance), consumed = floor(consumed), accrued_at = now(), updated_at = now();
    -- 余额不足一天火力的 PIN 直接清掉（新口径下它本来就该失效）
    DELETE FROM source_pins p
     USING source_fuel f
     WHERE f.source_id = p.source_id AND f.balance < p.rate;
    INSERT INTO settings (key, value) VALUES ('fuel_integer_v1', '1')
      ON CONFLICT (key) DO NOTHING;
  END IF;
END $$;

-- ── FUEL 整数化 v2：清理残余小数 + 加完整性约束（Kevin 2026-12-09）──────────
-- 背景：真实库里有 0.99885 / 0.00115 这类「历史遗留小数」（早期按秒结算留下的）。
-- 口径：FUEL 最小单位 1，库内 balance / consumed / delta / rate 一律整数。
DO $$
DECLARE
  r record;
  total numeric;
BEGIN
  IF EXISTS (SELECT 1 FROM settings WHERE key = 'fuel_integer_v2') THEN
    RETURN;
  END IF;

  -- ① 每个源：把 balance + consumed 视为整数总额，只在两边重排，不凭空增删燃料
  FOR r IN SELECT source_id, balance, consumed FROM source_fuel LOOP
    total := round(r.balance + r.consumed);
    UPDATE source_fuel
       SET consumed   = greatest(round(r.consumed), 0),
           balance    = greatest(total - greatest(round(r.consumed), 0), 0),
           updated_at = now()
     WHERE source_id = r.source_id;
  END LOOP;

  -- ② 其余金额字段：非整数四舍五入
  UPDATE star_ledger   SET delta  = round(delta)  WHERE delta  <> trunc(delta);
  UPDATE source_stakes SET amount = round(amount) WHERE amount <> trunc(amount);
  UPDATE star_deposits SET stars  = round(stars)  WHERE stars  <> trunc(stars);
  UPDATE source_pins   SET rate   = round(rate)   WHERE rate   <> trunc(rate);

  -- ③ 约束：从此库层面写不进小数
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_fuel_integer') THEN
    ALTER TABLE source_fuel ADD CONSTRAINT source_fuel_integer
      CHECK (balance = trunc(balance) AND consumed = trunc(consumed));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'star_ledger_delta_integer') THEN
    ALTER TABLE star_ledger ADD CONSTRAINT star_ledger_delta_integer
      CHECK (delta = trunc(delta));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'source_pins_rate_integer') THEN
    ALTER TABLE source_pins ADD CONSTRAINT source_pins_rate_integer
      CHECK (rate = trunc(rate) AND rate >= 1);
  END IF;

  INSERT INTO settings (key, value) VALUES ('fuel_integer_v2', '1')
    ON CONFLICT (key) DO NOTHING;
END $$;

-- ── 邀请注册 + 多级返点（Kevin 2026-12-09）──────────────────────────────────
-- 邀请链接 `/<sourceId>/<base36(用户id)>`：middleware 种 `ppp_ref` cookie，
-- 被邀请人首次连钱包时把 `referred_by` 绑到邀请人（先来后到，不覆盖）。
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by integer REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users (referred_by);

-- 返点明细：一笔充值 × 一级 = 一行；`(deposit_tx, level)` 唯一 ⇒ 同一笔不会重复发。
CREATE TABLE IF NOT EXISTS referral_rebates (
  id bigserial PRIMARY KEY,
  deposit_tx text NOT NULL,
  buyer_address text NOT NULL,
  beneficiary_address text NOT NULL,
  level smallint NOT NULL CHECK (level >= 1),
  rate_bp integer NOT NULL CHECK (rate_bp >= 0),
  base_fuel bigint NOT NULL CHECK (base_fuel >= 0),
  fuel bigint NOT NULL CHECK (fuel >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deposit_tx, level)
);
CREATE INDEX IF NOT EXISTS idx_referral_rebates_beneficiary ON referral_rebates (beneficiary_address);

-- 可配置项：级数 / 首级比例（基点）/ 每级递减比率（基点）。缺行时回落代码默认值 5 / 1000 / 3000。
INSERT INTO settings (key, value) VALUES
  ('referral_levels', '5'),
  ('referral_l1_bp', '1000'),
  ('referral_decay_bp', '3000')
ON CONFLICT (key) DO NOTHING;
