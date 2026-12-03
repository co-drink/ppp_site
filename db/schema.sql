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
  submitted_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz
);

CREATE TABLE IF NOT EXISTS posts (
  id serial PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  author_email text,
  author_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE IF NOT EXISTS replies (
  id serial PRIMARY KEY,
  post_id int NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  body text NOT NULL,
  author_email text,
  author_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_sources_status_created ON sources (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_replies_post_created ON replies (post_id, created_at);
