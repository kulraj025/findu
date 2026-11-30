// Vercel Cron endpoint. It has no long-running timer and produces no side effect
// on repeat runs once the matching rows have been archived.
const crypto = require('crypto');
const express = require('express');
const cfg = require('../config');
const db = require('../db');
const { HttpError } = require('../util');
const { applyMigrations } = require('../migrate');
const { archiveExpired } = require('../services');

const router = express.Router();

function requireCronAuth(req, _res, next) {
  const header = String(req.get('authorization') || '');
  const token = /^Bearer (.+)$/.exec(header)?.[1] || '';
  const expected = cfg.cronSecret;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(401, 'Cron authentication failed');
  }
  next();
}

async function run(_req, res) {
  res.set('Cache-Control', 'no-store');
  const result = await archiveExpired();
  res.json({
    ok: true,
    idempotencyKey: new Date().toISOString().slice(0, 10),
    ranAt: new Date().toISOString(),
    ...result
  });
}

// Small allowlist of PostgreSQL/network codes gives deployers an actionable
// hint without leaking connection strings, stack traces, SQL or server internals.
function databaseHint(code) {
  if (code === '42P01') return 'Database schema is missing. Run npm run migrate against the configured DATABASE_URL.';
  if (code === '42703') return 'Database schema is out of date. Run npm run migrate against the configured DATABASE_URL.';
  if (code === '28P01' || code === '28000') return 'Database credentials were rejected. Check DATABASE_URL.';
  if (code === '53300') return 'Database rejected the connection because the connection limit was reached.';
  if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET'].includes(code)) {
    return 'Database host is unreachable. Check DATABASE_URL and network access.';
  }
  return null;
}

// One-shot/idempotent schema upgrade. Protected by the same secret as retention,
// POST-only, and returns only migration filenames — never SQL, rows or secrets.
// Disabled by default; enable with MIGRATION_ENDPOINT_ENABLED=true.
async function runMigrations(_req, res) {
  res.set('Cache-Control', 'no-store');
  if (!cfg.migrationEnabled) {
    return res.status(404).json({ error: 'Migration endpoint is disabled on this instance.' });
  }
  try {
    const files = await applyMigrations(db);
    res.json({ ok: true, files, ranAt: new Date().toISOString() });
  } catch (err) {
    const hint = databaseHint(err && err.code);
    if (hint) return res.status(500).json({ error: 'Database unavailable', detail: hint });
    // Safe class code only (first 2 chars of PostgreSQL SQLSTATE). Never the message.
    const pgCode = err && err.code ? String(err.code) : null;
    // pgCode is a SQLSTATE (e.g. 42P01). Never the message or connection string.
    res.status(500).json({ error: 'Migration failed', detail: pgCode ? `PostgreSQL error ${pgCode}. Check DATABASE_URL and existing table types.` : 'Migration could not complete against the configured DATABASE_URL.' });
  }
}

router.get('/retention', requireCronAuth, run);
router.post('/retention', requireCronAuth, run);
router.post('/migrate', requireCronAuth, runMigrations);

module.exports = router;
