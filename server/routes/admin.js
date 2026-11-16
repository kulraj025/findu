// UC6 archive expired items (FR-8) and the numbers behind the business objectives.
const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');
const { archiveExpired } = require('../services');

const router = express.Router();

router.post('/archive', requireRole('admin'), (_req, res) => {
  res.json({ archived: archiveExpired() });
});

// BO-1 evidence: how many found items are returned, and how long it takes.
router.get('/stats', requireRole('staff', 'admin'), (_req, res) => {
  const byStatus = db.prepare('SELECT status, COUNT(*) AS n FROM items GROUP BY status').all();
  const found = db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'found'").get().n;
  const returned = db.prepare("SELECT COUNT(*) AS n FROM items WHERE type = 'found' AND status = 'Returned'").get().n;
  const avg = db.prepare(
    `SELECT AVG(julianday(h.handed_at) - julianday(i.created_at)) AS d
     FROM handovers h JOIN claims c ON c.id = h.claim_id JOIN items i ON i.id = c.item_id`
  ).get().d;
  res.json({
    byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])),
    foundItems: found,
    returnedItems: returned,
    foundReturnRate: found ? Math.round((returned / found) * 100) : 0, // percent, proxy for BO-1
    avgDaysToReturn: avg === null ? null : Math.round(avg * 10) / 10
  });
});

module.exports = router;
