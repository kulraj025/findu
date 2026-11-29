// Static deployment gates: these checks do not deploy or touch any database.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('dependencies replace SQLite with managed Postgres and durable blob storage', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies['better-sqlite3'], undefined);
  assert.ok(pkg.dependencies.pg);
  assert.ok(pkg.dependencies['@vercel/blob']);
  assert.ok(pkg.dependencies['@electric-sql/pglite']);
  assert.ok(pkg.scripts.migrate);
  assert.ok(pkg.scripts['verify:data']);
  assert.ok(pkg.scripts['verify:staging']);
});

test('migrations preserve all data structures and add durable photo storage', () => {
  const sql = fs.readdirSync(path.join(root, 'migrations'))
    .filter((f) => f.endsWith('.sql'))
    .map((f) => fs.readFileSync(path.join(root, 'migrations', f), 'utf8'))
    .join('\n');
  for (const table of ['users', 'items', 'guest_access', 'claims', 'handovers', 'notifications', 'audit_log', 'settings']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
  }
  assert.match(sql, /photo_url\s+TEXT/);
  assert.doesNotMatch(sql, /INSERT INTO users/i, 'migrations must not seed identities');
  assert.match(sql, /CONSTRAINT claim_owner_xor/);
  assert.match(sql, /ALTER TABLE items ADD COLUMN IF NOT EXISTS is_demo/);
  assert.match(sql, /ALTER TABLE items ADD COLUMN IF NOT EXISTS photo_url/);
  assert.match(sql, /ALTER TABLE items ADD COLUMN IF NOT EXISTS match_hint/);
  assert.match(sql, /ALTER TABLE settings ADD COLUMN IF NOT EXISTS updated_by/);
  assert.ok(
    sql.indexOf('ALTER TABLE settings ADD COLUMN IF NOT EXISTS updated_by') < sql.indexOf('INSERT INTO settings'),
    'settings defaults must be inserted only after an old settings table is upgraded'
  );
});

test('Vercel serves static files and routes only /api to the function', () => {
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.outputDirectory, 'public');
  assert.match(vercel.buildCommand, /npm run build/);
  assert.ok(vercel.routes.some((r) => r.src === '/api/(.*)' && r.dest === '/api/index.js'));
  const filesystem = vercel.routes.findIndex((r) => r.handle === 'filesystem');
  const spa = vercel.routes.findIndex((r) => r.src === '/(.*)' && r.dest === '/index.html');
  assert.ok(filesystem >= 0 && spa > filesystem, 'filesystem must be checked before SPA fallback');
  assert.ok(vercel.headers.some((h) => h.source === '/guest/(.*)' && h.headers.some((x) => x.key === 'Cache-Control')));
  assert.ok(vercel.crons.some((c) => c.path === '/api/cron/retention'));
});

test('Express never uses static middleware or disk uploads on Vercel', () => {
  const entry = read('api/index.js');
  assert.match(entry, /require\('\.\.\/server\/index'\)/);
  assert.match(entry, /module\.exports = app/);
  assert.match(entry, /Server configuration error/);

  const index = read('server/index.js');
  assert.ok(!/app\.use\('\/uploads'/.test(index));
  assert.match(index, /if \(!cfg\.onVercel && process\.env\.NODE_ENV !== 'production'\)/);
  assert.doesNotMatch(index, /archiveExpired\(\)|setInterval|setTimeout/);

  const upload = read('server/upload.js');
  assert.match(upload, /@vercel\/blob/);
  assert.match(upload, /memoryObjects/);
  assert.doesNotMatch(upload, /writeFileSync|UPLOAD_DIR/);
});

test('production configuration blocks demo access and requires deployment secrets', () => {
  const config = read('server/config.js');
  for (const required of ['JWT_SECRET', 'DATABASE_URL', 'BLOB_READ_WRITE_TOKEN', 'CRON_SECRET', 'MOCK_SSO', 'GOOGLE_ALLOW_ANY_DOMAIN']) {
    assert.match(config, new RegExp(required));
  }
  assert.match(config, /MOCK_SSO must never be enabled on a deployed instance/);
  assert.match(config, /Deployed instances must use STORAGE_DRIVER=blob/);

  const auth = read('server/auth.js');
  assert.match(auth, /publicRequest\(req\)[\s\S]{0,120}cfg\.isProd \|\| cfg\.onVercel/);
});

test('email delivery supports Resend without requiring Brevo', () => {
  const config = read('server/config.js');
  assert.match(config, /EMAIL_PROVIDER/);
  assert.match(config, /RESEND_API_KEY/);

  const email = read('server/email.js');
  assert.match(email, /api\.resend\.com\/emails/);
  assert.match(email, /authorization: `Bearer \$\{cfg\.email\.apiKey\}`/);
});

test('public preview boots without email while claims remain refused', () => {
  const config = read('server/config.js');
  assert.match(config, /Guest claims stay refused while absent/);
  const guest = read('server/routes/guest.js');
  assert.match(guest, /503, 'Guest claims need email confirmation/);
});

test('database errors return safe actionable hints without secrets', () => {
  const index = read('server/index.js');
  assert.match(index, /function databaseHint\(code\)/);
  assert.match(index, /Database schema is missing/);
  assert.match(index, /Database credentials were rejected/);
  assert.match(index, /Database host is unreachable/);
  assert.doesNotMatch(index, /detail: err\.message/);
});

test('rate limiting uses a durable shared store, not per-instance memory', () => {
  const index = read('server/index.js');
  assert.doesNotMatch(index, /express-rate-limit/);
  assert.match(index, /require\('\.\/rateLimit'\)/);
  assert.match(index, /app\.use\('\/api', rateLimit\('api'\)\)/);
  assert.match(index, /app\.use\('\/api\/auth\/login', rateLimit\('login', undefined, \{ failClosed: true \}\)\)/);
  assert.match(index, /app\.use\('\/api\/guest', rateLimit\('guest', undefined, \{ failClosed: true \}\)\)/);

  const rateLimit = read('server/rateLimit.js');
  assert.match(rateLimit, /INSERT INTO rate_limits/);
  assert.match(rateLimit, /ON CONFLICT/);
  assert.match(rateLimit, /RETURNING count/);
  assert.match(rateLimit, /RateLimit-Limit/);
  assert.match(rateLimit, /RateLimit-Remaining/);
  assert.match(rateLimit, /RateLimit-Reset/);
});

test('retention runs only through an authenticated cron endpoint', () => {
  const cron = read('server/routes/cron.js');
  assert.match(cron, /requireCronAuth/);
  assert.match(cron, /timingSafeEqual/);
  assert.match(cron, /archiveExpired\(\)/);
  assert.match(cron, /router\.post\('\/migrate', requireCronAuth, runMigrations\)/);
  assert.match(cron, /applyMigrations\(db\)/);
  const services = read('server/services.js');
  assert.match(services, /if \(!cfg\.retentionEnabled\)/);
});

test('a production data gate detects the known local smoke fixture pattern', () => {
  const gate = read('scripts/verify-production-data.js');
  assert.match(gate, /smoke\|fixture\|test item\|demo/);
  assert.match(gate, /demoItems/);
  assert.match(gate, /localDemoUsersPresent/);
});

test('migration endpoint is disabled by default behind an explicit flag', () => {
  const config = read('server/config.js');
  assert.match(config, /migrationEnabled/);
  const cron = read('server/routes/cron.js');
  assert.match(cron, /migrationEnabled/);
  assert.match(cron, /404.*Migration endpoint is disabled/);
});

test('rate limiter enforces shared counters across invocations', async () => {
  const { increment } = require('../server/rateLimit');
  const key = 'rl:api:test-shared-key';
  // Reset: delete any existing row.
  const db = require('../server/db');
  await db.run('DELETE FROM rate_limits WHERE key = ?', key);

  const r1 = await increment(key);
  assert.equal(r1.count, 1);
  assert.ok(r1.reset > Date.now());

  const r2 = await increment(key);
  assert.equal(r2.count, 2);
  assert.equal(r2.reset, r1.reset, 'same window shares the same reset time');

  await db.run('DELETE FROM rate_limits WHERE key = ?', key);
});

test('Migration 003 bootstrap_tokens is idempotent', async () => {
  const { applyMigrations } = require('../server/migrate');
  const db = require('../server/db');
  // Clean slate: remove any prior migration record and table.
  await db.run('DELETE FROM schema_migrations WHERE filename = ?', '003_bootstrap_tokens.sql');
  await db.run('DROP TABLE IF EXISTS bootstrap_tokens');
  // First run: should create the table.
  const files1 = await applyMigrations(db);
  assert.ok(files1.includes('003_bootstrap_tokens.sql'));
  const row1 = await db.prepare(
    "SELECT 1 FROM information_schema.tables WHERE table_name = 'bootstrap_tokens'"
  ).get();
  assert.ok(row1, 'bootstrap_tokens table should exist after first run');
  // Second run: should skip (already in schema_migrations).
  const files2 = await applyMigrations(db);
  assert.ok(files2.includes('003_bootstrap_tokens.sql'));
  const row2 = await db.prepare(
    "SELECT 1 FROM information_schema.tables WHERE table_name = 'bootstrap_tokens'"
  ).get();
  assert.ok(row2, 'bootstrap_tokens table should still exist after second run');
  // Clean up.
  await db.run('DELETE FROM schema_migrations WHERE filename = ?', '003_bootstrap_tokens.sql');
  await db.run('DROP TABLE IF EXISTS bootstrap_tokens');
});
