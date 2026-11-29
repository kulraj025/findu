// Vercel Cron endpoint. It has no long-running timer and produces no side effect
// on repeat runs once the matching rows have been archived.
const crypto = require('crypto');
const express = require('express');
const cfg = require('../config');
const { HttpError } = require('../util');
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

router.get('/retention', requireCronAuth, run);
router.post('/retention', requireCronAuth, run);

module.exports = router;
