// Control Desk staff/admin operations: queue counts, guest links, roles, settings
// and an audit trail. Manual archive is routed through the idempotent cron helper.
const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');
const { archiveExpired } = require('../services');
const { recordAudit } = require('../audit');
const { HttpError, bad, clean } = require('../util');

const router = express.Router();

const ROLES = ['student', 'staff', 'admin'];
const SETTING_KEYS = ['desk_location', 'desk_hours', 'desk_contact', 'home_notice'];
const PLACEHOLDERS = {
  desk_location: '[CONFIRM] Desk location not supplied',
  desk_hours: '[CONFIRM] Opening hours not supplied',
  desk_contact: '[CONFIRM] Contact method not supplied',
  home_notice: ''
};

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

module.exports = router;
