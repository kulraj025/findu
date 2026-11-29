// Explicit local/test-only seed. Never called at startup and never used in prod.
const db = require('../server/db');
const { seedDemo } = require('../server/seed');

(async () => {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
    throw new Error('Refusing to seed a deployed database');
  }
  await seedDemo(db);
  console.log('Local demo board seeded. All examples are marked is_demo = 1.');
})()
  .then(async () => db.close())
  .catch(async (err) => {
    console.error(err.message);
    await db.close().catch(() => {});
    process.exit(1);
  });
