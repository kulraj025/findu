// SQLite schema, indexes and seed data. Migrations are additive so existing data survives.
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const file = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'findu.db');
if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });

const db = new Database(file);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('student','staff','admin')),
  sso_id          TEXT,
  session_version INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS items (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL CHECK (type IN ('lost','found')),
  category    TEXT NOT NULL,
  title       TEXT NOT NULL,
  location    TEXT NOT NULL,
  event_date  TEXT NOT NULL,
  photo_path  TEXT,
  status      TEXT NOT NULL CHECK (status IN ('Lost','Found','Claim Pending','Claimed','Returned','Archived')),
  reporter_id INTEGER REFERENCES users(id),          -- NULL for guest reports
  is_guest    INTEGER NOT NULL DEFAULT 0,
  is_demo     INTEGER NOT NULL DEFAULT 0,            -- seeded example, never a real report
  question    TEXT,
  answer      TEXT,                                  -- staff only; never public
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_status   ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_type     ON items(type);

-- High-entropy capability tokens are stored as hashes, never in plain text.
CREATE TABLE IF NOT EXISTS guest_access (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash         TEXT NOT NULL UNIQUE,
  purpose            TEXT NOT NULL CHECK (purpose IN ('report','claim')),
  item_id            INTEGER NOT NULL REFERENCES items(id),
  email              TEXT,
  claimant_name      TEXT,
  claimant_email     TEXT,
  email_verified     INTEGER NOT NULL DEFAULT 0,
  verification_method TEXT NOT NULL DEFAULT 'none' CHECK (verification_method IN ('none','email_link')),
  code_hash          TEXT,
  code_expires_at    TEXT,
  revoked            INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_guest_token ON guest_access(token_hash);

CREATE TABLE IF NOT EXISTS claims (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id        INTEGER NOT NULL REFERENCES items(id),
  claimant_id    INTEGER REFERENCES users(id),
  guest_access_id INTEGER REFERENCES guest_access(id),
  claimant_name  TEXT,
  claimant_email TEXT,
  answer         TEXT NOT NULL,
  decision       TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','approved','rejected')),
  reason         TEXT,
  decided_by     INTEGER REFERENCES users(id),
  decided_at     TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((claimant_id IS NOT NULL AND guest_access_id IS NULL) OR
         (claimant_id IS NULL AND guest_access_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);

CREATE TABLE IF NOT EXISTS handovers (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id  INTEGER NOT NULL UNIQUE REFERENCES claims(id),
  staff_id  INTEGER NOT NULL REFERENCES users(id),
  handed_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         INTEGER REFERENCES users(id),
  guest_access_id INTEGER REFERENCES guest_access(id),
  item_id         INTEGER REFERENCES items(id),
  message         TEXT NOT NULL,
  is_read         INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((user_id IS NOT NULL AND guest_access_id IS NULL) OR
         (user_id IS NULL AND guest_access_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_notes_user  ON notifications(user_id, is_read);
`);

// ---------- additive migrations for existing installs ----------
const hasColumn = (table, column) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);

if (!hasColumn('users', 'session_version')) {
  db.exec('ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0');
}
if (!hasColumn('guest_access', 'claimant_email')) {
  db.exec('ALTER TABLE guest_access ADD COLUMN claimant_email TEXT');
}

if (!hasColumn('items', 'is_guest')) {
  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    db.exec(`
      CREATE TABLE items_new (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        type        TEXT NOT NULL CHECK (type IN ('lost','found')),
        category    TEXT NOT NULL,
        title       TEXT NOT NULL,
        location    TEXT NOT NULL,
        event_date  TEXT NOT NULL,
        photo_path  TEXT,
        status      TEXT NOT NULL CHECK (status IN ('Lost','Found','Claim Pending','Claimed','Returned','Archived')),
        reporter_id INTEGER REFERENCES users(id),
        is_guest    INTEGER NOT NULL DEFAULT 0,
        question    TEXT,
        answer      TEXT,
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO items_new
        (id,type,category,title,location,event_date,photo_path,status,reporter_id,is_guest,is_demo,question,answer,created_at,updated_at)
      SELECT id,type,category,title,location,event_date,photo_path,status,reporter_id,0,0,question,answer,created_at,updated_at
      FROM items;
      DROP TABLE items;
      ALTER TABLE items_new RENAME TO items;
      CREATE INDEX idx_items_status   ON items(status);
      CREATE INDEX idx_items_category ON items(category);
      CREATE INDEX idx_items_type     ON items(type);
    `);
  })();
  db.pragma('foreign_keys = ON');
}
if (!hasColumn('items', 'is_demo')) {
  db.exec('ALTER TABLE items ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0');
}
// Existing seeded examples should stay visibly marked as examples.
db.exec(`
  UPDATE items SET is_demo = 1
  WHERE is_demo = 0
    AND title IN ('Black laptop charger', 'Brown leather wallet', 'Keys with blue lanyard')
    AND reporter_id IN (SELECT id FROM users WHERE sso_id IN ('sso-minji', 'sso-jun'))
`);

if (!hasColumn('claims', 'guest_access_id')) {
  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    db.exec(`
      CREATE TABLE claims_new (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        item_id        INTEGER NOT NULL REFERENCES items(id),
        claimant_id    INTEGER REFERENCES users(id),
        guest_access_id INTEGER REFERENCES guest_access(id),
        claimant_name  TEXT,
        claimant_email TEXT,
        answer         TEXT NOT NULL,
        decision       TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','approved','rejected')),
        reason         TEXT,
        decided_by     INTEGER REFERENCES users(id),
        decided_at     TEXT,
        created_at     TEXT NOT NULL DEFAULT (datetime('now')),
        CHECK ((claimant_id IS NOT NULL AND guest_access_id IS NULL) OR
               (claimant_id IS NULL AND guest_access_id IS NOT NULL))
      );
      INSERT INTO claims_new
        (id,item_id,claimant_id,answer,decision,reason,decided_by,decided_at,created_at)
      SELECT id,item_id,claimant_id,answer,decision,reason,decided_by,decided_at,created_at FROM claims;
      DROP TABLE claims;
      ALTER TABLE claims_new RENAME TO claims;
      CREATE INDEX idx_claims_item ON claims(item_id);
    `);
  })();
  db.pragma('foreign_keys = ON');
}

if (!hasColumn('notifications', 'guest_access_id')) {
  db.pragma('foreign_keys = OFF');
  db.transaction(() => {
    db.exec(`
      CREATE TABLE notifications_new (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id         INTEGER REFERENCES users(id),
        guest_access_id INTEGER REFERENCES guest_access(id),
        item_id         INTEGER REFERENCES items(id),
        message         TEXT NOT NULL,
        is_read         INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
        CHECK ((user_id IS NOT NULL AND guest_access_id IS NULL) OR
               (user_id IS NULL AND guest_access_id IS NOT NULL))
      );
      INSERT INTO notifications_new (id,user_id,item_id,message,is_read,created_at)
      SELECT id,user_id,item_id,message,is_read,created_at FROM notifications;
      DROP TABLE notifications;
      ALTER TABLE notifications_new RENAME TO notifications;
      CREATE INDEX idx_notes_user  ON notifications(user_id, is_read);
      CREATE INDEX idx_notes_guest ON notifications(guest_access_id, is_read);
    `);
  })();
  db.pragma('foreign_keys = ON');
}
// Created after migration so an older notifications table is upgraded first.
db.exec('CREATE INDEX IF NOT EXISTS idx_notes_guest ON notifications(guest_access_id, is_read)');

// Seed demo accounts (mock SSO) and a few items. Safe to run repeatedly.
function seed() {
  const hasUsers = db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0;
  if (hasUsers) return;
  const addUser = db.prepare('INSERT INTO users (email, name, role, sso_id) VALUES (?, ?, ?, ?)');
  addUser.run('staff@deu.ac.kr', 'Desk Staff', 'staff', 'sso-staff');
  addUser.run('admin@deu.ac.kr', 'Admin', 'admin', 'sso-admin');
  const minji = addUser.run('minji@deu.ac.kr', 'Min-ji', 'student', 'sso-minji').lastInsertRowid;
  const jun = addUser.run('jun@deu.ac.kr', 'Jun', 'student', 'sso-jun').lastInsertRowid;

  if (process.env.SEED_DEMO === 'false') return;
  const addItem = db.prepare(`INSERT INTO items
    (type, category, title, location, event_date, status, reporter_id, is_demo, question, answer)
    VALUES (?, ?, ?, ?, date('now','-3 days'), ?, ?, 1, ?, ?)`);
  addItem.run('found', 'Electronics', 'Black laptop charger', 'Library 2F', 'Found', jun,
    'Which brand logo is on the charger?', 'lenovo');
  addItem.run('found', 'Wallet or card', 'Brown leather wallet', 'Cafeteria', 'Found', jun,
    'What is the first card in the wallet?', 'library card');
  addItem.run('lost', 'Keys', 'Keys with blue lanyard', 'Building 3', 'Lost', minji, null, null);
}
seed();

module.exports = db;
