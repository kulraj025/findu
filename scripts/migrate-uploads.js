// One-time migration for legacy local uploads. Reads existing files, writes them
// to the configured Vercel Blob store, and records the durable public URL.
// It does not delete local files or change any other record field.
const fs = require('fs');
const path = require('path');
const db = require('../server/db');
const cfg = require('../server/config');
const { savePhoto } = require('../server/upload');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

(async () => {
  if (db.driver !== 'postgres') throw new Error('Set DATABASE_URL to the target managed database');
  if (cfg.storage.driver !== 'blob') throw new Error('Set STORAGE_DRIVER=blob and BLOB_READ_WRITE_TOKEN');

  const rows = await db.all('SELECT id, photo_path FROM items WHERE photo_url IS NULL AND photo_path IS NOT NULL');
  let migrated = 0;
  const missing = [];

  for (const row of rows) {
    const name = path.basename(String(row.photo_path));
    const file = path.join(UPLOAD_DIR, name);
    if (!fs.existsSync(file)) { missing.push(row.id); continue; }
    const photo = await savePhoto(fs.readFileSync(file));
    await db.run('UPDATE items SET photo_url = ? WHERE id = ?', photo.url, row.id);
    migrated += 1;
  }

  console.log(JSON.stringify({ migrated, stillMissing: missing }, null, 2));
})()
  .then(async () => db.close())
  .catch(async (err) => {
    console.error(err.message);
    await db.close().catch(() => {});
    process.exit(1);
  });
