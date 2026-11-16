// SQLite schema, indexes and seed data. Mirrors the data dictionary in the report (section 5.1).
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
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  email      TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('student','staff','admin')),
  sso_id     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
  reporter_id INTEGER NOT NULL REFERENCES users(id),
  question    TEXT,
  answer      TEXT,            -- expected answer, staff only, never sent to students
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_status   ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_type     ON items(type);

CREATE TABLE IF NOT EXISTS claims (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL REFERENCES items(id),
  claimant_id INTEGER NOT NULL REFERENCES users(id),
  answer      TEXT NOT NULL,
  decision    TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','approved','rejected')),
  reason      TEXT,
  decided_by  INTEGER REFERENCES users(id),
  decided_at  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);

CREATE TABLE IF NOT EXISTS handovers (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  claim_id   INTEGER NOT NULL UNIQUE REFERENCES claims(id),
  staff_id   INTEGER NOT NULL REFERENCES users(id),
  handed_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id),
  item_id    INTEGER REFERENCES items(id),
  message    TEXT NOT NULL,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notes_user ON notifications(user_id, is_read);
`);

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
    (type, category, title, location, event_date, status, reporter_id, question, answer)
    VALUES (?, ?, ?, ?, date('now','-3 days'), ?, ?, ?, ?)`);
  addItem.run('found', 'Electronics', 'Black laptop charger', 'Library 2F', 'Found', jun,
    'Which brand logo is on the charger?', 'lenovo');
  addItem.run('found', 'Wallet or card', 'Brown leather wallet', 'Cafeteria', 'Found', jun,
    'What is the first card in the wallet?', 'library card');
  addItem.run('lost', 'Keys', 'Keys with blue lanyard', 'Building 3', 'Lost', minji, null, null);
}
seed();

module.exports = db;
