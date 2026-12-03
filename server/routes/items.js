// UC1 report lost, UC2 post found, UC3 search and browse (FR-1..4).
const express = require('express');
const db = require('../db');
const { HttpError, bad, clean, validDate, assertNoPii } = require('../util');
const cfg = require('../config');
const { upload, savePhoto, removePhoto } = require('../upload');
const { shapeItem, listItems, matchReasons } = require('../services');
const { validateItemInput, createItem } = require('../itemCreate');
const { createAccess } = require('../guest');
const { rateLimit } = require('../rateLimit');

const router = express.Router();

// Uploads are sensitive writes: fail closed if the rate-limit store is unavailable.
router.post('/', rateLimit('api', undefined, { failClosed: true }), upload.single('photo'), async (req, res) => {
  // Enforce posting control: if reports are paused, reject new submissions.
  const paused = await db.prepare("SELECT value FROM settings WHERE key = 'reports_accepted'").get();
  if (paused && paused.value === 'false') {
    throw new HttpError(409, 'New report submissions are currently paused. Please try again later.');
  }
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
  if (!item ||
      (req.user.role === 'student' && item.status === 'Archived' && item.reporter_id !== req.user.id) ||
      (item.moderation_state !== 'active' && !['staff', 'admin'].includes(req.user.role) && item.reporter_id !== req.user.id)) {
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

// Edit own report: only the reporter can edit while open (Lost or Found).
router.put('/:id', rateLimit('api', undefined, { failClosed: true }), upload.single('photo'), async (req, res) => {
  const item = await ownedItem(req);
  if (item.reporter_id !== req.user.id) {
    throw new HttpError(404, 'Report not found');
  }
  if (item.status !== 'Lost' && item.status !== 'Found') {
    throw new HttpError(409, 'This report can no longer be edited.');
  }

  // Build partial update: only validate fields that are present in the request.
  const updates = {};
  if (req.body.type !== undefined) updates.type = clean(req.body.type, 10);
  if (req.body.category !== undefined) updates.category = clean(req.body.category, 30);
  if (req.body.title !== undefined) updates.title = clean(req.body.title, 80);
  if (req.body.location !== undefined) updates.location = clean(req.body.location, 80);
  if (req.body.eventDate !== undefined) updates.eventDate = clean(req.body.eventDate, 10);
  if (req.body.question !== undefined) updates.question = clean(req.body.question, 120);
  if (req.body.answer !== undefined) updates.answer = clean(req.body.answer, 80).toLowerCase();

  // Validate only provided fields.
  if (updates.type !== undefined && !['lost', 'found'].includes(updates.type)) {
    throw bad('Type must be lost or found');
  }
  if (updates.category !== undefined && !cfg.categories.includes(updates.category)) {
    throw bad('Choose a valid category');
  }
  if (updates.title !== undefined) {
    if (updates.title.length < 3) throw bad('Describe the item in at least 3 characters');
    if (updates.title.length > 80) throw bad('Keep the description to 80 characters');
    assertNoPii(updates.title, 'Description');
  }
  if (updates.location !== undefined) {
    if (updates.location.length < 2) throw bad('Enter the general area where it was lost or found');
    assertNoPii(updates.location, 'Area');
  }
  if (updates.eventDate !== undefined && !validDate(updates.eventDate)) {
    throw bad('Enter a valid date that is not in the future');
  }
  if (updates.question !== undefined) {
    if (updates.question.length < 5) throw bad('Add an ownership question of at least 5 characters.');
    assertNoPii(updates.question, 'Ownership question');
  }
  if (updates.answer !== undefined && !updates.answer) {
    throw bad('Add the private answer for staff.');
  }

  let photo = null;
  let oldPhotoPath = item.photo_path;

  try {
    if (req.file) photo = await savePhoto(req.file.buffer);
    // Atomic update with re-check of status to prevent race condition where a
    // claim is created between the status check and the update.
    await db.transaction(async () => {
      const current = await db.prepare('SELECT status FROM items WHERE id = ?').get(item.id);
      if (current.status !== 'Lost' && current.status !== 'Found') {
        throw new HttpError(409, 'This report can no longer be edited.');
      }
      const info = await db.prepare(
        `UPDATE items
          SET type = COALESCE(?, type), category = COALESCE(?, category), title = COALESCE(?, title),
              location = COALESCE(?, location), event_date = COALESCE(?, event_date),
              photo_url = COALESCE(?, photo_url), photo_path = COALESCE(?, photo_path),
              question = COALESCE(?, question), answer = COALESCE(?, answer),
              updated_at = now()
          WHERE id = ?`
      ).run(
        updates.type, updates.category, updates.title, updates.location, updates.eventDate,
        photo ? photo.url : null,
        photo ? photo.pathname : null,
        updates.question, updates.answer,
        item.id
      );

      if (photo && oldPhotoPath) {
        await removePhoto({ url: oldPhotoPath });
      }

      const updated = await db.prepare('SELECT * FROM items WHERE id = ?').get(item.id);
      res.json({ item: await shapeItem(updated, req.user) });
    });
  } catch (err) {
    if (photo) await removePhoto(photo);
    throw err;
  }
});

// Delete own report: only the reporter can delete, and only if no claims exist.
router.delete('/:id', async (req, res) => {
  const item = await ownedItem(req);
  if (item.reporter_id !== req.user.id) {
    throw new HttpError(404, 'Report not found');
  }
  if (item.status !== 'Lost' && item.status !== 'Found') {
    throw new HttpError(409, 'This report can no longer be deleted.');
  }
  await db.transaction(async () => {
    const pending = await db.prepare("SELECT 1 FROM claims WHERE item_id = ?").get(item.id);
    if (pending) {
      throw new HttpError(409, 'This report has claims and cannot be deleted.');
    }
    if (item.photo_path) {
      await removePhoto({ url: item.photo_path });
    }
    await db.prepare('DELETE FROM items WHERE id = ?').run(item.id);
  });
  res.json({ ok: true, id: item.id });
});

// Withdraw pending claim: only the claimant can withdraw, only if decision is pending.
router.delete('/:id/claims', async (req, res) => {
  const itemId = Number(req.params.id);
  const claim = await db.prepare(
    'SELECT * FROM claims WHERE item_id = ? AND claimant_id = ? AND decision = ?'
  ).get(itemId, req.user.id, 'pending');
  if (!claim) {
    throw new HttpError(404, 'No pending claim to withdraw.');
  }

  await db.transaction(async () => {
    await db.prepare('DELETE FROM claims WHERE id = ?').run(claim.id);
    const stillPending = await db.prepare(
      "SELECT 1 FROM claims WHERE item_id = ? AND decision = ?"
    ).get(itemId, 'pending');
    if (!stillPending) {
      await db.prepare("UPDATE items SET status = ?, updated_at = now() WHERE id = ?")
        .run('Found', itemId);
    }
  });

  res.json({ ok: true, id: claim.id });
});

module.exports = router;
