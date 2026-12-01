-- Additive schema for admin/staff desk: moderation, handover approval/reversal,
-- and operational settings. Idempotent and safe for existing data.

-- Item moderation / visibility controls.
ALTER TABLE items ADD COLUMN IF NOT EXISTS moderation_state TEXT NOT NULL DEFAULT 'active';
ALTER TABLE items ADD COLUMN IF NOT EXISTS moderation_reason TEXT;
ALTER TABLE items ADD COLUMN IF NOT EXISTS moderated_by INTEGER REFERENCES users(id);
ALTER TABLE items ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ;
ALTER TABLE items ADD COLUMN IF NOT EXISTS archived_from_status TEXT;

-- Backfill moderation_state for any existing rows (idempotent).
UPDATE items SET moderation_state = 'active' WHERE moderation_state IS NULL;

-- Handover approval/reversal workflow.
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS requested_by INTEGER REFERENCES users(id);
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS approved_by INTEGER REFERENCES users(id);
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS decision_reason TEXT;
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS reversed_by INTEGER REFERENCES users(id);
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ;
ALTER TABLE handovers ADD COLUMN IF NOT EXISTS reversal_reason TEXT;

UPDATE handovers SET status = 'approved' WHERE status IS NULL;
UPDATE handovers SET requested_by = staff_id WHERE requested_by IS NULL;
UPDATE handovers SET requested_at = handed_at WHERE requested_at IS NULL;
UPDATE handovers SET approved_by = staff_id WHERE approved_by IS NULL AND status = 'approved';
UPDATE handovers SET approved_at = handed_at WHERE approved_at IS NULL AND status = 'approved';

-- Allow reversal history: a claim may have a reversed handover and later a new one.
-- Original schema created claim_id as UNIQUE; replace with partial unique index
-- for non-reversed handovers only.
ALTER TABLE handovers DROP CONSTRAINT IF EXISTS handovers_claim_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_handovers_active_claim ON handovers(claim_id) WHERE status <> 'reversed';

-- Reauth tokens used for sensitive admin actions.
CREATE TABLE IF NOT EXISTS reauth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Operational settings defaults (owner-confirmed values still required where noted).
INSERT INTO settings (key, value, updated_by)
VALUES
  ('handover_policy', 'admin_approval_required', NULL),
  ('reports_accepted', 'true', NULL),
  ('public_service_notice', '', NULL)
ON CONFLICT (key) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_items_moderation ON items(moderation_state);
CREATE INDEX IF NOT EXISTS idx_handovers_status ON handovers(status);
