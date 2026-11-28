// Carefully scoped guest flows: browse is public; reports and claims use revocable
// capability links and are never published with contact details.
const express = require('express');
const db = require('../db');
const cfg = require('../config');
const { bad, clean, HttpError } = require('../util');
const { upload, savePhoto, removePhoto } = require('../upload');
const { validateItemInput, createItem } = require('../itemCreate');
const { shapePublicItem } = require('../services');
const { createAccess, findAccess, verifyAccess, shapeAccess } = require('../guest');

const router = express.Router();
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Private capability pages must never be cached by a browser or shared cache.
router.use('/access/:token', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function validEmail(email) {
  return email.length <= 120 && EMAIL.test(email);
}

function accessParam(req, _res, next) {
  const token = String(req.params.token || '');
  if (!TOKEN.test(token)) throw new HttpError(403, 'This link is not valid.');
  req.guestAccess = findAccess(token);
  next();
}

function updatesFor(accessId) {
  return db.prepare(
    `SELECT id, item_id, message, is_read, created_at FROM notifications
     WHERE guest_access_id = ? ORDER BY id DESC LIMIT 50`
  ).all(accessId).map((r) => ({
    id: r.id, itemId: r.item_id, message: r.message, read: Boolean(r.is_read), createdAt: r.created_at
  }));
}

// Start a report without an account. Email is optional; updates require verification.
router.post('/reports', upload.single('photo'), async (req, res) => {
  const values = validateItemInput(req.body);
  const email = clean(req.body?.email, 120).toLowerCase();
  if (email && !validEmail(email)) throw bad('Enter a valid email address, or leave it blank');

  let photoPath = null;
  try {
    if (req.file) photoPath = savePhoto(req.file.buffer);
    const { item } = createItem(values, { isGuest: true, photoPath });
    const access = await createAccess({ purpose: 'report', itemId: item.id, email });

    res.status(201).json({
      item: shapePublicItem(item),
      access: {
        purpose: access.purpose,
        token: access.token,
        link: access.link,
        emailSent: access.emailSent,
        emailConfigured: access.emailConfigured,
        delivery: access.delivery,
        devCode: access.devCode,
        verificationMethod: access.verificationMethod,
        updatesEnabled: false
      },
      message: access.emailSent
        ? 'Report saved. Check your email to confirm and turn on updates.'
        : access.delivery === 'dev'
          ? 'Report saved. Local dev code is shown below; no email was sent.'
          : access.delivery === 'provider_error'
            ? 'Report saved, but the confirmation email could not be sent. Copy your private link now.'
            : 'Report saved. Copy your private link now — email delivery is not configured.'
    });
  } catch (err) {
    removePhoto(photoPath);
    throw err;
  }
});

// Start a claim without an account. Staff never see it until email control is confirmed.
router.post('/claims', async (req, res) => {
  const itemId = Number(req.body?.itemId);
  const answer = clean(req.body?.answer, 200);
  const email = clean(req.body?.email, 120).toLowerCase();
  const name = clean(req.body?.name, 80);

  const item = db.prepare("SELECT * FROM items WHERE id = ? AND type = 'found'").get(itemId);
  if (!item || item.status !== 'Found') throw new HttpError(404, 'This item is not open for claims');
  if (!answer) throw bad('Enter an answer so staff can compare it');
  if (!validEmail(email)) throw bad('Enter a valid email address so we can confirm your claim');
  if (name.length < 2) throw bad('Enter your name');

  // An unverified claim cannot be reviewed by staff. Do not create one when
  // there is no way to confirm that the claimant controls the email address.
  if (!cfg.email.configured && !cfg.email.devMode) {
    throw new HttpError(503, 'Guest claims need email confirmation. Email delivery is not configured on this server. Sign in to claim, or ask the owner to set up email.');
  }

  const dup = db.prepare(
    "SELECT 1 FROM claims WHERE item_id = ? AND decision = 'pending' AND claimant_email = ?"
  ).get(itemId, email);
  if (dup) throw new HttpError(409, 'A claim from this email is already waiting for review');

  const access = await createAccess({ purpose: 'claim', itemId, email, name });
  if (access.verificationMethod !== 'email_link') {
    // Delivery failed. Do not leave a claim that staff can never see.
    db.prepare(`UPDATE guest_access SET revoked = 1, code_hash = NULL, code_expires_at = NULL WHERE id = ?`)
      .run(access.accessId);
    throw new HttpError(503, 'We could not send the confirmation email. This claim was not sent. Try signing in instead.');
  }
  db.prepare(`
    INSERT INTO claims (item_id, guest_access_id, claimant_name, claimant_email, answer)
    VALUES (?, ?, ?, ?, ?)
  `).run(itemId, access.accessId, name, email, answer);

  res.status(201).json({
    item: shapePublicItem(item),
    access: {
      purpose: access.purpose,
      token: access.token,
      link: access.link,
      emailSent: access.emailSent,
      emailConfigured: access.emailConfigured,
      delivery: access.delivery,
      devCode: access.devCode,
      verificationMethod: access.verificationMethod,
      updatesEnabled: false
    },
    message: access.emailSent
      ? 'Almost there. Confirm your email to send this claim to staff.'
      : access.delivery === 'dev'
        ? 'Local dev code is shown below; no email was sent. Confirm to continue.'
        : access.delivery === 'provider_error'
          ? 'We could not send the confirmation email. Copy the private link now; this claim cannot be reviewed yet.'
          : 'Email delivery is not configured, so this claim cannot be reviewed yet.'
  });
});

router.get('/access/:token', accessParam, (req, res) => {
  const access = req.guestAccess;
  res.json({
    ...shapeAccess(access),
    updates: updatesFor(access.id),
    unread: updatesFor(access.id).filter((n) => !n.read).length
  });
});

router.post('/access/:token/verify', accessParam, (req, res) => {
  const viaLink = req.body?.viaLink === true;
  const code = clean(req.body?.code, 10);
  verifyAccess(req.guestAccess, { code, viaLink });
  const fresh = findAccess(req.params.token);
  res.json({ ...shapeAccess(fresh), updates: updatesFor(fresh.id), message: 'Email confirmed. Updates are on.' });
});

router.post('/access/:token/updates/read', accessParam, (req, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE guest_access_id = ?').run(req.guestAccess.id);
  res.json({ ok: true });
});

router.post('/access/:token/revoke', accessParam, (req, res) => {
  db.prepare('UPDATE guest_access SET revoked = 1, code_hash = NULL, code_expires_at = NULL WHERE id = ?')
    .run(req.guestAccess.id);
  res.json({ ok: true, message: 'This link is now inactive. You will not receive more updates through it.' });
});

module.exports = router;
