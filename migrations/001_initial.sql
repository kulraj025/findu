-- Initial managed-PostgreSQL schema for FindU.
-- Mirrors the verified SQLite structures. Timestamps become TIMESTAMPTZ;
-- INTEGER flags are kept as integers so existing authorization checks are unchanged.
-- Seeded examples are intentionally NOT inserted by migrations.

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('student','staff','admin')),
  sso_id          TEXT,
  session_version INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS items (
  id          SERIAL PRIMARY KEY,
  type        TEXT NOT NULL CHECK (type IN ('lost','found')),
  category    TEXT NOT NULL,
  title       TEXT NOT NULL,
  location    TEXT NOT NULL,
  event_date  TEXT NOT NULL,
  photo_path  TEXT,
  photo_url   TEXT,
  status      TEXT NOT NULL CHECK (status IN ('Lost','Found','Claim Pending','Claimed','Returned','Archived')),
  reporter_id INTEGER REFERENCES users(id),
  is_guest    INTEGER NOT NULL DEFAULT 0,
  is_demo     INTEGER NOT NULL DEFAULT 0,
  question    TEXT,
  answer      TEXT,
  match_hint  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Capability tokens and verification codes are stored only as SHA-256 hashes.
CREATE TABLE IF NOT EXISTS guest_access (
  id                  SERIAL PRIMARY KEY,
  token_hash          TEXT NOT NULL UNIQUE,
  purpose             TEXT NOT NULL CHECK (purpose IN ('report','claim')),
  item_id             INTEGER NOT NULL REFERENCES items(id),
  email               TEXT,
  claimant_name       TEXT,
  claimant_email      TEXT,
  email_verified      INTEGER NOT NULL DEFAULT 0,
  verification_method TEXT NOT NULL DEFAULT 'none' CHECK (verification_method IN ('none','email_link')),
  code_hash           TEXT,
  code_expires_at     TIMESTAMPTZ,
  revoked             INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS claims (
  id             SERIAL PRIMARY KEY,
  item_id        INTEGER NOT NULL REFERENCES items(id),
  claimant_id    INTEGER REFERENCES users(id),
  guest_access_id INTEGER REFERENCES guest_access(id),
  claimant_name  TEXT,
  claimant_email TEXT,
  answer         TEXT NOT NULL,
  decision       TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','approved','rejected')),
  reason         TEXT,
  decided_by     INTEGER REFERENCES users(id),
  decided_at     TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT claim_owner_xor CHECK (
    (claimant_id IS NOT NULL AND guest_access_id IS NULL) OR
    (claimant_id IS NULL AND guest_access_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS handovers (
  id        SERIAL PRIMARY KEY,
  claim_id  INTEGER NOT NULL UNIQUE REFERENCES claims(id),
  staff_id  INTEGER NOT NULL REFERENCES users(id),
  handed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER REFERENCES users(id),
  guest_access_id INTEGER REFERENCES guest_access(id),
  item_id         INTEGER REFERENCES items(id),
  message         TEXT NOT NULL,
  is_read         INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT notification_owner_xor CHECK (
    (user_id IS NOT NULL AND guest_access_id IS NULL) OR
    (user_id IS NULL AND guest_access_id IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          SERIAL PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   INTEGER,
  detail      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Additive upgrades for databases created by older FindU versions. CREATE TABLE
-- IF NOT EXISTS cannot add missing columns, so every column added since the
-- original schema is explicitly ensured here. These statements never drop or
-- rewrite a table and never invent demo records.
ALTER TABLE users ADD COLUMN IF NOT EXISTS sso_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE items ADD COLUMN IF NOT EXISTS photo_path TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS photo_url TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS is_guest INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN IF NOT EXISTS is_demo INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN IF NOT EXISTS question TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS answer TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS match_hint TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS claimant_name TEXT;
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS claimant_email TEXT;
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS email_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS verification_method TEXT NOT NULL DEFAULT 'none';
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS code_hash TEXT;
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS code_expires_at TIMESTAMPTZ;
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS revoked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE guest_access ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE claims ADD COLUMN IF NOT EXISTS claimant_id INTEGER;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS guest_access_id INTEGER;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS claimant_name TEXT;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS claimant_email TEXT;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS decision TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE claims ADD COLUMN IF NOT EXISTS reason TEXT;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS decided_by INTEGER;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;
ALTER TABLE claims ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE handovers ADD COLUMN IF NOT EXISTS staff_id INTEGER;
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS handed_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS user_id INTEGER;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS guest_access_id INTEGER;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS item_id INTEGER;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_read INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS actor_id INTEGER;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS action TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS target_type TEXT;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS target_id INTEGER;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS detail TEXT;
ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE settings ADD COLUMN IF NOT EXISTS updated_by INTEGER;
ALTER TABLE settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_sso ON users(sso_id) WHERE sso_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_items_status   ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_type     ON items(type);
CREATE INDEX IF NOT EXISTS idx_items_created  ON items(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_guest_token ON guest_access(token_hash);
CREATE INDEX IF NOT EXISTS idx_guest_item  ON guest_access(item_id);
CREATE INDEX IF NOT EXISTS idx_claims_item   ON claims(item_id);
CREATE INDEX IF NOT EXISTS idx_claims_access ON claims(guest_access_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(decision, created_at);
CREATE INDEX IF NOT EXISTS idx_notes_user  ON notifications(user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_notes_guest ON notifications(guest_access_id, is_read);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

-- Placeholder-only defaults; nothing here claims a real desk, hours or contact.
INSERT INTO settings (key, value, updated_by)
VALUES
  ('desk_location', '[CONFIRM] Desk location not supplied', NULL),
  ('desk_hours', '[CONFIRM] Opening hours not supplied', NULL),
  ('desk_contact', '[CONFIRM] Contact method not supplied', NULL),
  ('home_notice', '', NULL)
ON CONFLICT (key) DO NOTHING;
