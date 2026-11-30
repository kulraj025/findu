// Versioned PostgreSQL migrations. Each file runs once per database.
// This module is intentionally independent of server/db.js so the startup adapter
// can bootstrap an isolated PGlite test database without a circular dependency.
const fs = require('fs');
const path = require('path');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

async function applyMigrations(adapter) {
  await adapter.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const filename of files) {
    const already = await adapter.get('SELECT 1 FROM schema_migrations WHERE filename = ?', filename);
    if (already) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
    await adapter.transaction(async () => {
      await adapter.exec(sql);
      await adapter.run('INSERT INTO schema_migrations (filename) VALUES (?)', filename);
    });
  }
  return files;
}

module.exports = { applyMigrations, MIGRATIONS_DIR };
