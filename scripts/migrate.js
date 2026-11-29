// Apply versioned PostgreSQL migrations to DATABASE_URL. Run explicitly before
// deploying a new version; never implicitly from a Vercel Function.
const db = require('../server/db');
const { applyMigrations } = require('../server/migrate');

(async () => {
  if (db.driver !== 'postgres') {
    throw new Error('Run migrations with DATABASE_URL set to a managed PostgreSQL database');
  }
  const files = await applyMigrations(db);
  console.log(`Applied/verified ${files.length} migration(s) on ${db.driver}.`);
})()
  .then(async () => db.close())
  .catch(async (err) => {
    console.error(err.message);
    await db.close().catch(() => {});
    process.exit(1);
  });
