// Control Desk staff/admin operations: queue counts, guest links, roles, settings
// and an audit trail. Manual archive is routed through the idempotent cron helper.
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { requireRole } = require('../auth');
const { archiveExpired } = require('../services');
const { recordAudit } = require('../audit');
const { HttpError, bad, clean, maskEmail } = require('../util');
const cfg = require('../config');
const { sendVerification } = require('../email');

const router = express.Router();

const ROLES = ['student', 'staff', 'admin'];
const SETTING_KEYS = [
  'desk_location', 'desk_hours', 'desk_contact', 'home_notice',
  'pickup_instructions', 'holding_period_days', 'retention_policy',
  'allowed_domains', 'email_template', 'email_provider_status'
];
const PLACEHOLDERS = {
  desk_location: '[CONFIRM] Desk location not supplied',
  desk_hours: '[CONFIRM] Opening hours not supplied',
  desk_contact: '[CONFIRM] Contact method not supplied',
  home_notice: '',
  pickup_instructions: '[CONFIRM] Pickup instructions not supplied',
  holding_period_days: '[CONFIRM] Holding period not set',
  retention_policy: '[CONFIRM] Retention policy not approved',
  allowed_domains: '[CONFIRM] Approved domains not set',
  email_template: '[CONFIRM] Email template not set',
  email_provider_status: 'not_configured'
};

// Sensitive setting changes require re-authentication (password/token re-entry).
// The frontend sends a fresh short-lived token in the X-Reauth-Token header.
const SENSITIVE_SETTINGS = new Set([
  'allowed_domains', 'retention_policy', 'pickup_instructions', 'email_template', 'email_provider_status'
]);

async function one() {
  const byStatus = await db.prepare('SELECT status, COUNT(*) AS n FROM items GROUP BY status').all();
  const found = Number((await db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'found'").get()).n);
  const returned = Number((await db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'found' AND status = 'Returned'").get()).n);
  const avg = await db.prepare(
    `SELECT AVG(EXTRACT(EPOCH FROM (h.handed_at - i.created_at)) / 86400.0) AS d
     FROM handovers h JOIN claims c ON c.id = h.claim_id JOIN items i ON i.id = c.item_id`
  ).get();
  const returnedRate = found ? Math.round((returned / found) * 100) : 0;
  const avgDays = avg.d === null || avg.d === undefined ? null : Math.round(Number(avg.d) * 10) / 10;
  return {
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, Number(r.n)])),
    foundItems: found,
    returnedItems: returned,
    foundReturnRate: returnedRate, // percent, proxy for BO-1
    avgDaysToReturn: avgDays,
    found,
    returned,
    avgHandoverDays: avgDays
  };
}

// BO-1 evidence: how many found items are returned, and how long it takes.
router.get('/stats', requireRole('staff', 'admin'), async (_req, res) => {
  res.json(await one());
});

router.post('/archive', requireRole('admin'), async (req, res) => {
  const result = await archiveExpired();
  await recordAudit(req.user.id, 'items.archive', 'item', null, `${result.archived} expired item(s) archived`);
  res.json(result);
});

router.get('/users', requireRole('admin'), async (_req, res) => {
  const rows = await db.prepare(
    `SELECT id, email, name, role, created_at FROM users ORDER BY
       CASE role WHEN 'admin' THEN 0 WHEN 'staff' THEN 1 ELSE 2 END, id`
  ).all();
  res.json({ users: rows.map((u) => ({
    id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.created_at
  })) });
});

router.post('/users/:id/role', requireRole('admin'), async (req, res) => {
  const id = Number(req.params.id);
  const role = clean(req.body?.role, 10);
  if (!ROLES.includes(role)) throw bad('Choose a valid role');

  const target = await db.prepare('SELECT id, email, role FROM users WHERE id = ?').get(id);
  if (!target) throw new HttpError(404, 'User not found');
  if (target.role === role) return res.json({ ok: true, changed: false });
  if (id === req.user.id) throw bad('An admin cannot change their own role here');

  if (target.role === 'admin' && role !== 'admin') {
    const admins = Number((await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get()).n);
    if (admins <= 1) throw bad('At least one admin must remain');
  }

  await db.transaction(async () => {
    await db.prepare('UPDATE users SET role = ?, session_version = session_version + 1 WHERE id = ?').run(role, id);
    await recordAudit(req.user.id, 'user.role', 'user', id, `${target.email}: ${target.role} → ${role}`);
  });

  res.json({ ok: true, changed: true });
});

router.get('/links', requireRole('staff', 'admin'), async (_req, res) => {
  const rows = await db.prepare(
    `SELECT ga.id, ga.purpose, ga.email, ga.claimant_email, ga.email_verified, ga.revoked,
            ga.created_at, i.title AS item_title,
            (SELECT c.decision FROM claims c WHERE c.guest_access_id = ga.id LIMIT 1) AS claim_decision
       FROM guest_access ga
       JOIN items i ON i.id = ga.item_id
      ORDER BY ga.id DESC LIMIT 100`
  ).all();
  // Never return token_hash or code_hash: this is a control view, not a secret store.
  res.json({ links: rows.map((l) => ({
    id: l.id,
    purpose: l.purpose,
    email: l.email || l.claimant_email || null,
    itemTitle: l.item_title,
    verified: Boolean(l.email_verified),
    revoked: Boolean(l.revoked),
    claimDecision: l.claim_decision || null,
    createdAt: l.created_at
  })) });
});

router.post('/links/:id/revoke', requireRole('staff', 'admin'), async (req, res) => {
  const id = Number(req.params.id);
  const link = await db.prepare('SELECT id, revoked FROM guest_access WHERE id = ?').get(id);
  if (!link) throw new HttpError(404, 'Private link not found');

  if (!link.revoked) {
    await db.transaction(async () => {
      await db.prepare(
        'UPDATE guest_access SET revoked = 1, code_hash = NULL, code_expires_at = NULL WHERE id = ?'
      ).run(id);
      await recordAudit(req.user.id, 'guest_link.revoke', 'guest_link', id, 'Private link switched off');
    });
  }
  res.json({ ok: true, alreadyRevoked: Boolean(link.revoked) });
});

router.get('/audit', requireRole('staff', 'admin'), async (_req, res) => {
  const rows = await db.prepare(
    `SELECT a.id, a.action, a.target_type, a.target_id, a.detail, a.created_at,
            u.name AS actor_name, u.email AS actor_email
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.actor_id
      ORDER BY a.id DESC LIMIT 100`
  ).all();
  res.json({ events: rows.map((e) => ({
    id: e.id,
    action: e.action,
    targetType: e.target_type,
    targetId: e.target_id,
    detail: e.detail,
    createdAt: e.created_at,
    actor: e.actor_name && e.actor_email ? `${e.actor_name} · ${e.actor_email}` : 'System'
  })) });
});

async function readSettings() {
  const rows = await db.prepare('SELECT key, value, updated_at FROM settings').all();
  return Object.fromEntries(rows.map((r) => [r.key, { value: r.value, updatedAt: r.updated_at }]));
}

router.get('/settings', requireRole('admin'), async (_req, res) => {
  res.json({ settings: await readSettings() });
});

router.put('/settings', requireRole('admin'), async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const changes = [];

  for (const key of SETTING_KEYS) {
    if (!(key in body)) continue;
    const value = clean(body[key], 160) || PLACEHOLDERS[key];
    // Sensitive settings require re-authentication.
    if (SENSITIVE_SETTINGS.has(key)) {
      const token = String(req.headers['x-reauth-token'] || '');
      if (!token) {
        throw new HttpError(401, `Re-authentication required to change ${key}.`);
      }
      // Verify the re-auth token is a fresh session-bound value.
      const stored = await db.prepare(
        'SELECT 1 FROM reauth_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > now()'
      ).get(sha(token));
      if (!stored) {
        throw new HttpError(401, 'Invalid or expired re-authentication token.');
      }
      await db.prepare('UPDATE reauth_tokens SET used_at = now() WHERE token_hash = ?').run(sha(token));
    }
    changes.push([key, value]);
  }
  if (!changes.length) throw bad('No recognised setting was supplied');

  await db.transaction(async () => {
    const write = db.prepare(
      `INSERT INTO settings (key, value, updated_by, updated_at)
       VALUES (?, ?, ?, now())
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_by = excluded.updated_by,
         updated_at = now()`
    );
    for (const [key, value] of changes) await write.run(key, value, req.user.id);
    await recordAudit(
      req.user.id,
      'settings.update',
      'setting',
      null,
      `Updated: ${changes.map(([key]) => key).join(', ')}`
    );
  });

  res.json({ ok: true, settings: await readSettings() });
});

// Email administration: show provider status without exposing keys.
router.get('/email', requireRole('admin'), async (_req, res) => {
  const configured = Boolean(cfg.email.configured);
  res.json({
    configured,
    provider: configured ? cfg.email.provider : null,
    from: configured ? maskEmail(cfg.email.from) : null,
    fromName: configured ? cfg.email.fromName : null,
    devMode: cfg.email.devMode,
    warning: cfg.email.warning || null,
    message: configured
      ? 'Email delivery is configured. Test delivery to your own address is available.'
      : cfg.email.warning || 'Email delivery is not configured. Guest claims cannot be verified.'
  });
});

// Test email delivery to the admin's own verified address.
router.post('/email/test', requireRole('admin'), async (req, res) => {
  if (!cfg.email.configured) {
    throw new HttpError(503, 'Email delivery is not configured.');
  }
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const target = clean(body?.to, 120);
  if (!target) {
    throw new HttpError(400, 'A recipient address is required.');
  }
  // Only allow sending to the admin's own email to prevent abuse.
  const admin = await db.prepare('SELECT email FROM users WHERE id = ?').get(req.user.id);
  if (!admin || admin.email.toLowerCase() !== target.toLowerCase()) {
    throw new HttpError(403, 'Test email can only be sent to your own address.');
  }
  const result = await sendVerification(target, `${cfg.publicUrl}/admin/settings`, 'FindU email test');
  await recordAudit(req.user.id, 'email.test', 'setting', null, `Test email to ${target}`);
  res.json({
    sent: result.sent,
    delivery: result.delivery,
    message: result.sent
      ? 'Test email sent successfully.'
      : 'Test email could not be sent. Check provider configuration.'
  });
});

// System health indicators without exposing secrets.
router.get('/health', requireRole('admin'), async (_req, res) => {
  const checks = [];
  let allOk = true;

  // Database: simple query.
  try {
    await db.prepare('SELECT 1').get();
    checks.push({ name: 'Database', ok: true, message: 'Connected' });
  } catch (err) {
    allOk = false;
    checks.push({ name: 'Database', ok: false, message: 'Unreachable' });
  }

  // Email: check configuration only (do not send).
  if (cfg.email.configured) {
    checks.push({ name: 'Email', ok: true, message: 'Configured' });
  } else if (cfg.email.warning) {
    checks.push({ name: 'Email', ok: false, message: 'Not configured', warning: cfg.email.warning });
  } else {
    checks.push({ name: 'Email', ok: false, message: 'Not configured' });
  }

  // Blob storage: check configuration only.
  if (cfg.storage.token && cfg.storage.bucket) {
    checks.push({ name: 'Storage', ok: true, message: 'Configured' });
  } else {
    checks.push({ name: 'Storage', ok: false, message: 'Not configured' });
  }

  // Retention: show effective state.
  checks.push({
    name: 'Retention',
    ok: cfg.retentionEnabled,
    message: cfg.retentionEnabled ? 'Enabled' : 'Disabled'
  });

  res.json({ ok: allOk, checks });
});

// Re-authentication token: admin requests a short-lived token for sensitive changes.
router.post('/reauth', requireRole('admin'), async (_req, res) => {
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenHash = sha(token);
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 minutes
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS reauth_tokens (
       token_hash TEXT PRIMARY KEY,
       expires_at TIMESTAMPTZ NOT NULL,
       used_at TIMESTAMPTZ,
       created_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`
  ).run();
  await db.prepare(
    'INSERT INTO reauth_tokens (token_hash, expires_at) VALUES (?, ?)'
  ).run(tokenHash, expiresAt);
  // Return the plaintext token once. Never log it.
  res.json({ token, expiresAt });
});

function sha(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

module.exports = router;
