// Durable rate limiting backed by PostgreSQL.
// express-rate-limit's default MemoryStore is per-instance; on Vercel each
// function invocation runs in isolation, so counters must live in the shared
// database so rate limits are enforced globally across all instances.
const db = require('./db');

// Window size in milliseconds (15 minutes).
const WINDOW_MS = 15 * 60 * 1000;

// Rate limit configurations: key => max requests per window.
const LIMITS = {
  api: 600,
  login: 30,
  guest: 60
};

// Key prefix for different rate-limit buckets.
function bucketKey(bucket, identifier) {
  return `rl:${bucket}:${identifier}`;
}

// Atomically increment a counter and return { count, reset }.
// If the window has expired, the counter resets to 1.
// Uses a single atomic UPSERT so concurrent invocations cannot double-count.
async function increment(key) {
  const now = new Date();
  // Truncate to the start of the current 15-minute window.
  const windowStart = new Date(now.getTime() - (now.getTime() % WINDOW_MS));
  const result = await db.run(
    `INSERT INTO rate_limits (key, count, window_start)
     VALUES (?, 1, ?)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE
         WHEN rate_limits.window_start <= now() - interval '15 minutes' THEN 1
         ELSE rate_limits.count + 1
       END,
       window_start = CASE
         WHEN rate_limits.window_start <= now() - interval '15 minutes' THEN ?
         ELSE rate_limits.window_start
       END
     RETURNING count, window_start`,
    key, windowStart.toISOString(), windowStart.toISOString()
  );
  const row = result.rows && result.rows[0] ? result.rows[0] : {};
  return {
    count: Number(row.count) || 1,
    reset: row.window_start ? new Date(row.window_start).getTime() + WINDOW_MS : now.getTime() + WINDOW_MS
  };
}

// Middleware factory. `bucket` selects the limit config; `identifier` extracts
// the rate-limit key from the request (IP by default, or user id when signed in).
function rateLimit(bucket, identifier = (req) => req.ip || req.socket?.remoteAddress || 'unknown') {
  const limit = LIMITS[bucket];
  if (!limit) throw new Error(`Unknown rate-limit bucket: ${bucket}`);

  return async (req, res, next) => {
    const ident = String(identifier(req) || 'unknown');
    const key = bucketKey(bucket, ident);

    try {
      const { count, reset } = await increment(key);
      const remaining = Math.max(0, limit - count);

      res.set('RateLimit-Limit', String(limit));
      res.set('RateLimit-Remaining', String(remaining));
      res.set('RateLimit-Reset', String(Math.ceil(reset / 1000)));

      if (count > limit) {
        return res.status(429).json({
          error: 'Too many requests. Try again later.',
          retryAfter: Math.ceil((reset - Date.now()) / 1000)
        });
      }
      next();
    } catch (err) {
      // Never let a database hiccup block legitimate traffic.
      console.error('Rate limiter error:', err.message);
      next();
    }
  };
}

module.exports = { rateLimit, increment };