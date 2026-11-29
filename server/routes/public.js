// Guest browsing: open listings only, with no reporter identity, contact, or proof answer.
const express = require('express');
const db = require('../db');
const { HttpError } = require('../util');
const {
  listItems, shapePublicItem, listVerifiedReturns, shapePublicReturn, publicItemVisible
} = require('../services');

const router = express.Router();

// Only the four non-sensitive desk/display settings are public. Never expose audit
// data, user roles, guest links, email provider state or internal notes here.
router.get('/settings', async (_req, res) => {
  const keys = ['desk_location', 'desk_hours', 'desk_contact', 'home_notice'];
  const rows = await db.prepare(`SELECT key, value FROM settings WHERE key IN (${keys.map(() => '?').join(',')})`).all(...keys);
  res.json({ settings: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
});

// Figures derived from example rows would be demo output, not service performance,
// so no figures are published in either mode. The flag only describes the dataset.
router.get('/stats', async (_req, res) => {
  const row = await db.prepare('SELECT COUNT(*) FILTER (WHERE is_demo = 1) AS demo FROM items').get();
  const demo = db.driver === 'pglite' || Number(row.demo) > 0;
  res.json({
    demo,
    stats: null,
    notice: demo
      ? 'Example records only. This preview does not publish service-performance figures.'
      : 'This preview does not publish service-performance figures.'
  });
});

// Active noticeboard feed. Returned records are deliberately excluded here.
router.get('/items', async (req, res) => {
  const rows = await listItems(req.query, 'public');
  res.json({ items: rows.map(shapePublicItem) });
});

// Closed cases appear only here, and only when a handover row proves the return.
router.get('/returns', async (_req, res) => {
  const rows = await listVerifiedReturns();
  res.json({ items: rows.map(shapePublicReturn) });
});

router.get('/items/:id', async (req, res) => {
  const item = await db.prepare('SELECT * FROM items WHERE id = ?').get(Number(req.params.id));
  if (!item || !await publicItemVisible(item)) throw new HttpError(404, 'This item is not available to view');
  res.json({ item: shapePublicItem(item) });
});

module.exports = router;
