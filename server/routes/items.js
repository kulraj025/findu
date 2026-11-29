// UC1 report lost, UC2 post found, UC3 search and browse (FR-1..4).
const express = require('express');
const db = require('../db');
const { HttpError } = require('../util');
const { upload, savePhoto, removePhoto } = require('../upload');
const { shapeItem, listItems, matchReasons } = require('../services');
const { validateItemInput, createItem } = require('../itemCreate');
const { createAccess } = require('../guest');
const { rateLimit } = require('../rateLimit');

const router = express.Router();

// Uploads are sensitive writes: fail closed if the rate-limit store is unavailable.
router.post('/', rateLimit('api', undefined, { failClosed: true }), upload.single('photo'), async (req, res) => {
  const values = validateItemInput(req.body);
  let photo = null;
  try {
    if (req.file) photo = await savePhoto(req.file.buffer);
    const { item, matches } = await createItem(values, { reporterId: req.user.id, photo });
    const shaped = await Promise.all([
      shapeItem(item, req.user),
      ...matches.map((m) => shapeItem(m, req.user, matchReasons(item, m)))
    ]);
    res.status(201).json({ item: shaped[0], matches: shaped.slice(1) });
  } catch (err) {
    await removePhoto(photo);
    throw err;
  }
});

router.get('/', async (req, res) => {
  const rows = await listItems(req.query, req.user);
  const items = await Promise.all(rows.map((r) => shapeItem(r, req.user)));
  res.json({ items });
});

router.get('/:id', async (req, res) => {
  const item = await db.prepare('SELECT * FROM items WHERE id = ?').get(Number(req.params.id));
  if (!item || (req.user.role === 'student' && item.status === 'Archived' && item.reporter_id !== req.user.id)) {
    throw new HttpError(404, 'Item not found');
  }
  res.json({ item: await shapeItem(item, req.user) });
});

async function ownedItem(req) {
  const item = await db.prepare('SELECT * FROM items WHERE id = ?').get(Number(req.params.id));
  const allowed = item && (item.reporter_id === req.user.id || ['staff', 'admin'].includes(req.user.role));
  if (!allowed) throw new HttpError(404, 'Report not found');
  return item;
}

// A signed-in owner can mint a fresh private link because tokens are hash-only.
router.post('/:id/report-link', async (req, res) => {
  const item = await ownedItem(req);
  const access = await createAccess({
    purpose: 'report', itemId: item.id, email: req.user.email, name: req.user.name
  });
  res.status(201).json({
    itemId: item.id,
    link: access.link,
    token: access.token,
    emailSent: access.emailSent,
    delivery: access.delivery,
    devCode: access.devCode
  });
});

router.post('/:id/report-link/revoke', async (req, res) => {
  const item = await ownedItem(req);
  await db.prepare("UPDATE guest_access SET revoked = 1, code_hash = NULL, code_expires_at = NULL WHERE item_id = ? AND purpose = 'report'")
    .run(item.id);
  res.json({ ok: true, itemId: item.id });
});

module.exports = router;
