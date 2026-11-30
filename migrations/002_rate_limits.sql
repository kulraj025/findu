-- Durable rate-limit counters shared across all serverless instances.
-- express-rate-limit's default MemoryStore is per-instance; on Vercel each
-- function invocation runs in isolation, so counters live in this shared table.
CREATE TABLE IF NOT EXISTS rate_limits (
  key        TEXT PRIMARY KEY,
  count      INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_start);
