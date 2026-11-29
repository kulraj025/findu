-- One-time bootstrap tokens for creating the first admin without direct database edits.
-- Tokens are generated out-of-band (e.g. Neon SQL), used once with Google OAuth,
-- and then permanently invalidated. Once any admin exists, bootstrap is closed.
CREATE TABLE IF NOT EXISTS bootstrap_tokens (
  id          SERIAL PRIMARY KEY,
  token_hash  TEXT NOT NULL UNIQUE,
  owner_email TEXT NOT NULL,
  owner_sso_id TEXT,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bootstrap_token_hash ON bootstrap_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_bootstrap_expires_at ON bootstrap_tokens(expires_at);
