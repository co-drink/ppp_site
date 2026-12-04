-- PPP site schema (idempotent). Driver: pg / Neon Postgres.

CREATE TABLE IF NOT EXISTS sources (
  id serial PRIMARY KEY,
  name text NOT NULL,
  protocol text NOT NULL CHECK (protocol IN ('l0','hpp')),
  url text NOT NULL,
  content_type text NOT NULL,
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
