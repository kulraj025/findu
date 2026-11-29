// Read-only data gate. With DATABASE_URL it checks the target managed database.
// Without one it applies migrations to an in-memory PGlite database and checks
// that the committed schema is free of demo/test records. It never touches the
// local SQLite file or a production database unless DATABASE_URL is explicit.
if (process.env.DATABASE_URL) {
  // Prevent a stale local DB_PATH from forcing PGlite when a managed DB is given.
  process.env.DB_PATH = '';
} else {
  process.env.DB_PATH = ':memory:';
  process.env.SEED_DEMO = 'false';
  process.env.SKIP_SEED = 'true';
}
require('dotenv').config();

const db = require('../server/db');

(async () => {
  await db.ready;
  const managed = db.driver === 'postgres';

  const demoItems = Number((await db.get('SELECT COUNT(*)::int AS n FROM items WHERE is_demo = 1')).n);
  const suspicious = await db.all(`
    SELECT id, title FROM items
    WHERE is_demo = 0 AND title ~* '(smoke|fixture|test item|demo)'
    ORDER BY id
  `);
  const demoUsers = await db.all(`
    SELECT email FROM users
    WHERE email IN ('minji@deu.ac.kr','jun@deu.ac.kr','sora@deu.ac.kr','min-ji@campus.edu','staff@campus.edu')
       OR sso_id IN ('sso-minji','sso-jun','sso-staff','sso-admin')
    ORDER BY email
  `);
  const report = {
    database: managed ? 'managed PostgreSQL' : 'in-memory PGlite (local gate)',
    managedDataChecked: managed,
    demoItems,
    suspiciousLiveItems: suspicious,
    localDemoUsersPresent: demoUsers.map((u) => u.email)
  };
  if (!managed) {
    report.notice = 'No DATABASE_URL was supplied; this verified the clean committed schema only, not a deployed database.';
  }
  const failed = demoItems > 0 || suspicious.length > 0 || demoUsers.length > 0;
  console.log(JSON.stringify({ ...report, verdict: failed ? 'FAIL' : 'PASS' }, null, 2));
  if (failed) process.exitCode = 1;
})()
  .then(async () => db.close())
  .catch(async (err) => {
    console.error(err.message);
    await db.close().catch(() => {});
    process.exit(1);
  });
