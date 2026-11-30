// UC7 receive match alerts and status updates.
const express = require('express');
const db = require('../db');

const router = express.Router();

router.get('/', async (req, res) => {
  const rows = await db.prepare(
    'SELECT id, item_id, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50'
  ).all(req.user.id);
  res.json({
    unread: rows.filter((r) => !r.is_read).length,
    notifications: rows.map((r) => ({
      id: r.id, itemId: r.item_id, message: r.message, read: Boolean(r.is_read), createdAt: r.created_at
    }))
  });
});

router.post('/read-all', async (req, res) => {
  await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
});

module.exports = router;
