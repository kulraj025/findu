// Guest capabilities: high-entropy, revocable links stored only as SHA-256 hashes.
// A link is a bearer capability, so it never contains an item id or a guessable code alone.
const crypto = require('crypto');
const db = require('./db');
const cfg = require('./config');
const { HttpError, maskEmail } = require('./util');
const { sendVerification } = require('./email');
const { shapePublicItem, setStatus, notifyStaff, notifyGuest } = require('./services');

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const CODE_MINUTES = 30;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const attempts = new Map(); // process-local throttling; also clear the code after too many tries

function newToken() {
  return crypto.randomBytes(32).toString('base64url'); // ~43 URL-safe characters
}

function codeFor() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

function codeHash(code, tokenHash) {
  return sha(`${code}:${tokenHash}`);
}

async function createAccess({ purpose, itemId, email, name }) {
  const token = newToken();
  const tokenHash = sha(token);
  const canVerify = Boolean(email) && (cfg.email.configured || cfg.email.devMode);
  let method = canVerify ? 'email_link' : 'none';
  const code = canVerify ? codeFor() : null;
  const codeExpires = code ? new Date(Date.now() + CODE_MINUTES * 60 * 1000).toISOString() : null;

  const info = db.prepare(`
    INSERT INTO guest_access
      (token_hash, purpose, item_id, email, claimant_name, claimant_email, verification_method, code_hash, code_expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(tokenHash, purpose, itemId, email || null, name || null, email || null, method,
    code ? codeHash(code, tokenHash) : null, codeExpires);

  const link = `${cfg.publicUrl}/guest/${token}?verify=1`;
  let delivery = canVerify ? (cfg.email.devMode ? 'dev' : 'email') : 'not_configured';
  let emailSent = false;

  if (canVerify && cfg.email.configured) {
    const result = await sendVerification(email, link, code);
    emailSent = result.sent;
    delivery = result.delivery;
    // If delivery failed, never leave a verification path the owner did not receive.
    if (!result.sent) {
      db.prepare(`UPDATE guest_access SET verification_method='none', code_hash=NULL, code_expires_at=NULL WHERE id=?`)
        .run(info.lastInsertRowid);
      method = 'none';
    }
  }

  return {
    accessId: info.lastInsertRowid,
    purpose,
    token,
    link,
    emailSent,
    emailConfigured: cfg.email.configured,
    verificationMethod: method,
    delivery,
    // Only shown in explicit local dev mode; never in production.
    devCode: cfg.email.devMode ? code : null,
    updatesEnabled: false
  };
}

function findAccess(token) {
  const row = db.prepare('SELECT * FROM guest_access WHERE token_hash = ?').get(sha(String(token || '')));
  if (!row || row.revoked) throw new HttpError(403, 'This link is no longer active. Start a new report or claim.');
  return row;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function getAttempts(tokenHash) {
  const entry = attempts.get(tokenHash);
  if (!entry || entry.expires < Date.now()) return { count: 0, expires: Date.now() + ATTEMPT_WINDOW_MS };
  return entry;
}

function recordBadCode(access) {
  const entry = getAttempts(access.token_hash);
  entry.count += 1;
  attempts.set(access.token_hash, entry);
  if (entry.count >= MAX_CODE_ATTEMPTS) {
    db.prepare('UPDATE guest_access SET code_hash = NULL, code_expires_at = NULL WHERE id = ?').run(access.id);
    attempts.delete(access.token_hash);
    throw new HttpError(429, 'Too many incorrect codes. Open your private link again to request a new one.');
  }
}

function activateVerifiedClaim(access) {
  const claim = db.prepare('SELECT * FROM claims WHERE guest_access_id = ?').get(access.id);
  if (!claim || claim.decision !== 'pending') return;
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);
  if (!item) return;

  if (item.status !== 'Found') {
    db.prepare(`UPDATE claims SET decision='rejected', reason=?, decided_at=datetime('now') WHERE id=?`)
      .run('Item no longer available', claim.id);
    notifyGuest(access.id, item.id, `Your claim for "${item.title}" could not be reviewed because the item is no longer available.`);
    return;
  }

  setStatus(item.id, 'Claim Pending');
  notifyStaff(item.id, `A verified guest claim for "${item.title}" is waiting for review.`);
  notifyGuest(access.id, item.id, `Your claim for "${item.title}" is confirmed. Staff will review it.`);
}

function verifyAccess(access, { code, viaLink }) {
  if (access.email_verified) return { alreadyVerified: true };
  if (access.verification_method !== 'email_link') {
    throw new HttpError(400, 'Email confirmation is not available for this link.');
  }

  if (!viaLink) {
    if (!code || !access.code_hash || !access.code_expires_at) throw new HttpError(400, 'Enter the verification code.');
    if (new Date(access.code_expires_at).getTime() < Date.now()) throw new HttpError(400, 'That code expired. Start again.');
    if (!safeEqual(codeHash(String(code), access.token_hash), access.code_hash)) {
      recordBadCode(access);
      throw new HttpError(400, 'That code is not correct.');
    }
  }

  attempts.delete(access.token_hash);
  db.prepare(`UPDATE guest_access SET email_verified=1, code_hash=NULL, code_expires_at=NULL WHERE id=?`).run(access.id);
  if (access.purpose === 'claim') activateVerifiedClaim(access);
  else notifyGuest(access.id, access.item_id, 'Your report is saved. Updates will appear on this page.');
  return { alreadyVerified: false };
}

function shapeAccess(access) {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(access.item_id);
  const out = {
    purpose: access.purpose,
    verificationMethod: access.verification_method,
    emailVerified: Boolean(access.email_verified),
    updatesEnabled: Boolean(access.email_verified && !access.revoked),
    email: access.email ? maskEmail(access.email) : null,
    item: item ? shapePublicItem(item) : null
  };
  if (access.purpose === 'claim') {
    const claim = db.prepare(`
      SELECT c.decision, c.reason, c.created_at, h.id AS handover_id
      FROM claims c LEFT JOIN handovers h ON h.claim_id = c.id
      WHERE c.guest_access_id = ?
    `).get(access.id);
    out.claim = claim ? {
      status: claim.decision,
      handedOver: Boolean(claim.handover_id),
      message: claim.decision === 'approved'
        ? (claim.handover_id
          ? 'Handed over. Case closed.'
          : 'Approved. Pickup details are still being confirmed by the owner.')
        : claim.decision === 'rejected'
          ? 'Not approved. Ask the desk for details.'
          : access.email_verified
            ? 'Confirmed. Staff are reviewing it.'
            : 'Waiting for email confirmation.',
      createdAt: claim.created_at
    } : null;
  }
  return out;
}

module.exports = { createAccess, findAccess, verifyAccess, shapeAccess, sha };
