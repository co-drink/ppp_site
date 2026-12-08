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
--    内部表名保留 star_ledger；用户可见口径统一为 TNT / Mt。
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

-- ── 稳定源标识（v1.1 §0.1 / §3.2 / §3.9）：sources.source_id = 导入深链里的 `&id=` 值。
--    规范口径：`^ppp_[a-z0-9]{10}$`（`ppp_` + 10 位小写字母 / 数字，共 14 字符），
--    源登记侧分配的**稳定不透明标识**；MUST NOT 由 URL / 域名 / 路径 / 内容哈希派生
--    （镜像替换会改域名，派生即失效）；跨内容版本与跨 URL 变更稳定 ——
--    管理员改 URL / 重算 sha256 / 重新发布一律**不动**本列。
--    生成：随机 40 bit（uuid 去横线 = hex，天然落在 [a-z0-9]），只给 NULL 行回填一次。
--    幂等：ADD COLUMN IF NOT EXISTS + 只 UPDATE NULL 行 + CREATE ... IF NOT EXISTS；
--    连跑两次 npm run migrate 不新增行、不重生成已有值。
ALTER TABLE sources ADD COLUMN IF NOT EXISTS source_id text;
UPDATE sources SET source_id = 'ppp_' || substr(replace(gen_random_uuid()::text,'-',''),1,10)
 WHERE source_id IS NULL;
-- 新 INSERT 不带 source_id 时由 DB 默认值生成一次（应用层无需参与，也绝不重复生成）。
ALTER TABLE sources ALTER COLUMN source_id SET DEFAULT
  'ppp_' || substr(replace(gen_random_uuid()::text,'-',''),1,10);
ALTER TABLE sources ALTER COLUMN source_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sources_source_id ON sources (source_id);
-- 字符集硬约束：只允许规范形态（`ppp_` + 10 位小写字母 / 数字）。
DO $ppp_source_id$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sources_source_id_check') THEN
    ALTER TABLE sources ADD CONSTRAINT sources_source_id_check
      CHECK (source_id ~ '^ppp_[a-z0-9]{10}$');
  END IF;
END $ppp_source_id$;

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
