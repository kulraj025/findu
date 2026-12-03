// UC4 claim and verify, UC5 hand over and close (FR-5, FR-6, FR-7; BR-2, BR-4).
const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');
const { HttpError, bad, clean, normalize } = require('../util');
const { notify, notifyGuest, notifyStaff, notifyItemOwner, setStatus } = require('../services');
const { recordAudit } = require('../audit');

const router = express.Router();

async function notifyClaimant(claim, itemId, message) {
  if (claim.guest_access_id) await notifyGuest(claim.guest_access_id, itemId, message);
  else await notify(claim.claimant_id, itemId, message);
}

// Ensure the handover columns exist (idempotent, mirroring migration 003).
async function ensureHandoverColumns() {
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT "approved"'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS requested_by INTEGER REFERENCES users(id)'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS approved_by INTEGER REFERENCES users(id)'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS decision_reason TEXT'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS reversed_by INTEGER REFERENCES users(id)'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ'
  ).run();
  await db.prepare(
    'ALTER TABLE handovers ADD COLUMN IF NOT EXISTS reversal_reason TEXT'
  ).run();
  await db.prepare('UPDATE handovers SET status = \'approved\' WHERE status IS NULL').run();
  await db.prepare('UPDATE handovers SET requested_by = staff_id WHERE requested_by IS NULL').run();
  await db.prepare('UPDATE handovers SET requested_at = handed_at WHERE requested_at IS NULL').run();
  await db.prepare('UPDATE handovers SET approved_by = staff_id WHERE approved_by IS NULL AND status = \'approved\'').run();
  await db.prepare('UPDATE handovers SET approved_at = handed_at WHERE approved_at IS NULL AND status = \'approved\'').run();
}

// Student submits a claim with an answer to the verification question.
router.post('/items/:id/claims', requireRole('student'), async (req, res) => {
  const itemId = Number(req.params.id);
  const answer = clean(req.body?.answer, 200);
  if (!answer) throw bad('Enter an answer so staff can compare it');

  const claim = await db.transaction(async () => {
    const item = await db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
    if (!item || item.type !== 'found') throw new HttpError(404, 'Found item not found');
    if (item.reporter_id === req.user.id) throw new HttpError(409, 'You cannot claim an item you posted');
    if (item.status !== 'Found') throw new HttpError(409, 'This item is not open for claims');
    if (item.moderation_state !== 'active') throw new HttpError(409, 'This item is not yet available for claims');
    const dup = await db.prepare("SELECT 1 FROM claims WHERE item_id = ? AND claimant_id = ? AND decision = 'pending'")
      .get(itemId, req.user.id);
    if (dup) throw new HttpError(409, 'You already have a claim waiting for review');

    const info = await db.prepare('INSERT INTO claims (item_id, claimant_id, answer) VALUES (?, ?, ?)')
      .run(itemId, req.user.id, answer);
    await setStatus(itemId, 'Claim Pending');
    await notifyStaff(itemId, `New claim for "${item.title}" is waiting for review.`);
    await notify(req.user.id, itemId, `Your claim for "${item.title}" was sent. Staff will review it.`);
    return { id: info.lastInsertRowid, itemId, decision: 'pending' };
  });
  res.status(201).json({ claim });
});

const staffRow = (c) => ({
  id: c.id,
  itemId: c.item_id,
  itemTitle: c.title,
  itemStatus: c.item_status,
  claimant: { name: c.claimant_name, email: c.claimant_email },
  claimVerified: c.guest_access_id ? Boolean(c.guest_verified) : true,
  answer: c.answer,
  expectedAnswer: c.expected,
  answerMatches: normalize(c.answer) === normalize(c.expected),
  decision: c.decision,
  reason: c.reason,
  handedOver: Boolean(c.handover_id),
  createdAt: c.created_at
});

const studentMessage = (c) => c.decision === 'approved'
  ? (c.handover_id
    ? 'Approved and handed over. Case closed.'
    : 'Approved. Pickup details are still being confirmed by the owner.')
  : c.decision === 'rejected'
    ? 'Not approved. Ask the desk for details.'
    : 'Sent. Staff are reviewing it. The item is not available for pickup yet.';

// Revoking a private link stops updates; it does not erase a verified claim.
async function claimVisible(claim) {
  if (!claim.guest_access_id) return true;
  const access = await db.prepare('SELECT email_verified FROM guest_access WHERE id = ?').get(claim.guest_access_id);
  return Boolean(access && access.email_verified);
}

router.get('/claims', async (req, res) => {
  const base = `SELECT c.*, i.title, i.status AS item_status, i.answer AS expected,
      COALESCE(u.name, ga.claimant_name) AS claimant_name,
      COALESCE(u.email, ga.claimant_email) AS claimant_email,
      ga.email_verified AS guest_verified,
      h.id AS handover_id
    FROM claims c
    JOIN items i ON i.id = c.item_id
    LEFT JOIN users u ON u.id = c.claimant_id
    LEFT JOIN guest_access ga ON ga.id = c.guest_access_id
    LEFT JOIN handovers h ON h.claim_id = c.id`;

  if (req.user.role === 'student') {
    const rows = await db.prepare(`${base} WHERE c.claimant_id = ? ORDER BY c.created_at DESC LIMIT 50`).all(req.user.id);
    return res.json({
      claims: rows.map((c) => ({
        id: c.id,
        itemId: c.item_id,
        itemTitle: c.title,
        decision: c.decision,
        message: studentMessage(c),
        createdAt: c.created_at
      }))
    });
  }

  // Unverified guest claims stay invisible to staff until email control is confirmed.
  const visible = '(c.guest_access_id IS NULL OR ga.email_verified = 1)';
  const decision = clean(req.query.decision, 10);
  const rows = ['pending', 'approved', 'rejected'].includes(decision)
    ? await db.prepare(`${base} WHERE ${visible} AND c.decision = ? ORDER BY c.created_at ASC LIMIT 100`).all(decision)
    : await db.prepare(`${base} WHERE ${visible} ORDER BY c.created_at DESC LIMIT 100`).all();
  res.json({ claims: rows.map(staffRow) });
});

// BR-2: only staff decide. A rejection needs a reason (alternate flow 5a).
router.post('/claims/:id/decision', requireRole('staff', 'admin'), async (req, res) => {
  const decision = clean(req.body?.decision, 10);
  const reason = clean(req.body?.reason, 200);
  if (!['approve', 'reject'].includes(decision)) throw bad('Decision must be approve or reject');
  if (decision === 'reject' && !reason) throw bad('Give a reason for rejecting the claim');

  let auditDetail = '';
  await db.transaction(async () => {
    const claim = await db.prepare('SELECT * FROM claims WHERE id = ?').get(Number(req.params.id));
    if (!claim || !await claimVisible(claim)) throw new HttpError(404, 'Claim not found');
    if (claim.decision !== 'pending') throw new HttpError(409, 'This claim was already decided');
    const item = await db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);

    const matches = normalize(claim.answer) === normalize(item.answer);
    let override = '';
    if (decision === 'approve' && !matches) {
      override = clean(req.body?.overrideReason, 200);
      if (!override) throw new HttpError(409, 'Proof answer does not match. Record an override reason to approve anyway.');
    }

    const mark = db.prepare("UPDATE claims SET decision = ?, reason = ?, decided_by = ?, decided_at = now() WHERE id = ?");
    if (decision === 'approve') {
      await mark.run('approved', matches ? reason || null : `Override: ${override}`, req.user.id, claim.id);
      await setStatus(item.id, 'Claimed');
      await notifyClaimant(claim, item.id, `Claim approved for "${item.title}". Staff will confirm pickup details.`);
      const others = await db.prepare("SELECT * FROM claims WHERE item_id = ? AND decision = 'pending' AND id != ?").all(item.id, claim.id);
      for (const o of others) {
        await mark.run('rejected', 'Another claim was approved for this item.', req.user.id, o.id);
        await notifyClaimant(o, item.id, `Your claim for "${item.title}" was not approved because another claim was approved.`);
      }
      auditDetail = matches
        ? `Approved "${item.title}"${reason ? `: ${reason}` : ''}`
        : `Approved "${item.title}" with override: ${override}`;
    } else {
      await mark.run('rejected', reason, req.user.id, claim.id);
      auditDetail = `Rejected "${item.title}": ${reason}`;
      // Ignore unverified guest claims when deciding whether the item is still open.
      const stillPending = await db.prepare(`
        SELECT 1 FROM claims c
        LEFT JOIN guest_access ga ON ga.id = c.guest_access_id
        WHERE c.item_id = ? AND c.decision = 'pending'
          AND (c.guest_access_id IS NULL OR ga.email_verified = 1)
      `).get(item.id);
      if (!stillPending) await setStatus(item.id, 'Found');
      // Do not echo internal staff notes to the claimant.
      await notifyClaimant(claim, item.id, `Your claim for "${item.title}" was not approved. The desk can explain why.`);
    }
  });
  await recordAudit(req.user.id, `claim.${decision}`, 'claim', Number(req.params.id), auditDetail);
  res.json({ ok: true });
});

// BR-4: only staff record a handover, and only after approval.
router.post('/claims/:id/handover', requireRole('staff', 'admin'), async (req, res) => {
  await ensureHandoverColumns();
  // Enforce admin approval policy: staff can finalize only if admin enables staff_can_finalize.
  // When no policy is set, staff can finalize (backward compatible).
  const policy = await db.prepare("SELECT value FROM settings WHERE key = 'handover_policy'").get();
  const adminApprovalRequired = policy && policy.value === 'admin_approval_required';
  const staffCanFinalize = policy && policy.value === 'staff_can_finalize';

  // Determine handover status based on policy and user role.
  let handoverStatus = 'pending';
  if (!adminApprovalRequired || (staffCanFinalize && req.user.role !== 'student')) {
    handoverStatus = 'approved';
  }

  await db.transaction(async () => {
    const claim = await db.prepare('SELECT * FROM claims WHERE id = ?').get(Number(req.params.id));
    if (!claim || !await claimVisible(claim)) throw new HttpError(404, 'Claim not found');
    if (claim.decision !== 'approved') throw new HttpError(409, 'Only approved claims can be handed over');
    if (await db.prepare('SELECT 1 FROM handovers WHERE claim_id = ? AND status <> \'reversed\'').get(claim.id)) {
      throw new HttpError(409, 'Handover already recorded');
    }
    const item = await db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);
    await db.prepare(
      'INSERT INTO handovers (claim_id, staff_id, status, requested_by, requested_at, approved_by, approved_at) VALUES (?, ?, ?, ?, now(), NULL, NULL)'
    ).run(claim.id, req.user.id, handoverStatus, req.user.id);

    // Only mark item as Returned when handover is approved.
    if (handoverStatus === 'approved') {
      await setStatus(item.id, 'Returned');
      await db.prepare(
        'UPDATE handovers SET approved_by = ?, approved_at = now() WHERE claim_id = ? AND status = \'approved\''
      ).run(req.user.id, claim.id);
    }

    if (handoverStatus === 'pending') {
      await notifyClaimant(claim, item.id, `Handover request submitted for "${item.title}". Pending admin approval.`);
      await notifyItemOwner(item, `A handover request has been submitted for your item ("${item.title}"). Pending admin approval.`);
      await recordAudit(req.user.id, 'handover.request', 'claim', claim.id, `Handover requested for "${item.title}"`);
    } else {
      await notifyClaimant(claim, item.id, `Handover recorded for "${item.title}". Case closed.`);
      await notifyItemOwner(item, `The item you posted ("${item.title}") was returned to its owner. Thank you!`);
      await recordAudit(req.user.id, 'claim.handover', 'claim', claim.id, `Handover recorded for "${item.title}"`);
    }
  });
  res.json({ ok: true, handoverStatus });
});

module.exports = router;
