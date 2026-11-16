// UC4 claim and verify, UC5 hand over and close (FR-5, FR-6, FR-7; BR-2, BR-4).
const express = require('express');
const db = require('../db');
const { requireRole } = require('../auth');
const { HttpError, bad, clean, normalize } = require('../util');
const { notify, notifyStaff, setStatus } = require('../services');

const router = express.Router();

// Student submits a claim with an answer to the verification question.
router.post('/items/:id/claims', requireRole('student'), (req, res) => {
  const itemId = Number(req.params.id);
  const answer = clean(req.body?.answer, 200);
  if (!answer) throw bad('Enter an answer so staff can compare it');

  const claim = db.transaction(() => {
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId);
    if (!item || item.type !== 'found') throw new HttpError(404, 'Found item not found');
    if (item.reporter_id === req.user.id) throw new HttpError(409, 'You cannot claim an item you posted');
    if (item.status !== 'Found') throw new HttpError(409, 'This item is not open for claims');
    const dup = db.prepare("SELECT 1 FROM claims WHERE item_id = ? AND claimant_id = ? AND decision = 'pending'")
      .get(itemId, req.user.id);
    if (dup) throw new HttpError(409, 'You already have a claim waiting for review');

    const info = db.prepare('INSERT INTO claims (item_id, claimant_id, answer) VALUES (?, ?, ?)')
      .run(itemId, req.user.id, answer);
    setStatus(itemId, 'Claim Pending');
    notifyStaff(itemId, `New claim for "${item.title}" is waiting for review.`);
    notify(req.user.id, itemId, `Your claim for "${item.title}" was sent. Staff will review it.`);
    return { id: info.lastInsertRowid, itemId, decision: 'pending' };
  })();
  res.status(201).json({ claim });
});

const staffRow = (c) => ({
  id: c.id,
  itemId: c.item_id,
  itemTitle: c.title,
  itemStatus: c.item_status,
  claimant: { name: c.claimant_name, email: c.claimant_email },
  answer: c.answer,
  expectedAnswer: c.expected,
  answerMatches: normalize(c.answer) === normalize(c.expected),
  decision: c.decision,
  reason: c.reason,
  handedOver: Boolean(c.handover_id),
  createdAt: c.created_at
});

router.get('/claims', (req, res) => {
  const base = `SELECT c.*, i.title, i.status AS item_status, i.answer AS expected,
      u.name AS claimant_name, u.email AS claimant_email, h.id AS handover_id
    FROM claims c
    JOIN items i ON i.id = c.item_id
    JOIN users u ON u.id = c.claimant_id
    LEFT JOIN handovers h ON h.claim_id = c.id`;
  if (req.user.role === 'student') {
    const rows = db.prepare(`${base} WHERE c.claimant_id = ? ORDER BY c.created_at DESC LIMIT 50`).all(req.user.id);
    return res.json({
      claims: rows.map((c) => ({
        id: c.id, itemId: c.item_id, itemTitle: c.title, decision: c.decision, reason: c.reason, createdAt: c.created_at
      }))
    });
  }
  const decision = clean(req.query.decision, 10);
  const rows = ['pending', 'approved', 'rejected'].includes(decision)
    ? db.prepare(`${base} WHERE c.decision = ? ORDER BY c.created_at ASC LIMIT 100`).all(decision)
    : db.prepare(`${base} ORDER BY c.created_at DESC LIMIT 100`).all();
  res.json({ claims: rows.map(staffRow) });
});

// BR-2: only staff decide. A rejection needs a reason (alternate flow 5a).
router.post('/claims/:id/decision', requireRole('staff', 'admin'), (req, res) => {
  const decision = clean(req.body?.decision, 10);
  const reason = clean(req.body?.reason, 200);
  if (!['approve', 'reject'].includes(decision)) throw bad('Decision must be approve or reject');
  if (decision === 'reject' && !reason) throw bad('Give a reason for rejecting the claim');

  db.transaction(() => {
    const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(Number(req.params.id));
    if (!claim) throw new HttpError(404, 'Claim not found');
    if (claim.decision !== 'pending') throw new HttpError(409, 'This claim was already decided');
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);

    const mark = db.prepare("UPDATE claims SET decision = ?, reason = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?");
    if (decision === 'approve') {
      mark.run('approved', reason || null, req.user.id, claim.id);
      setStatus(item.id, 'Claimed');
      notify(claim.claimant_id, item.id, `Claim approved for "${item.title}". Pick it up at the lost-and-found desk.`);
      // Other waiting claims on the same item are closed.
      const others = db.prepare("SELECT * FROM claims WHERE item_id = ? AND decision = 'pending' AND id != ?").all(item.id, claim.id);
      for (const o of others) {
        mark.run('rejected', 'Another claim was approved for this item.', req.user.id, o.id);
        notify(o.claimant_id, item.id, `Your claim for "${item.title}" was not approved: another claim was approved.`);
      }
    } else {
      mark.run('rejected', reason, req.user.id, claim.id);
      const stillPending = db.prepare("SELECT 1 FROM claims WHERE item_id = ? AND decision = 'pending'").get(item.id);
      if (!stillPending) setStatus(item.id, 'Found');
      notify(claim.claimant_id, item.id, `Claim rejected for "${item.title}". Reason: ${reason}`);
    }
  })();
  res.json({ ok: true });
});

// BR-4: only staff record a handover, and only after approval.
router.post('/claims/:id/handover', requireRole('staff', 'admin'), (req, res) => {
  db.transaction(() => {
    const claim = db.prepare('SELECT * FROM claims WHERE id = ?').get(Number(req.params.id));
    if (!claim) throw new HttpError(404, 'Claim not found');
    if (claim.decision !== 'approved') throw new HttpError(409, 'Only approved claims can be handed over');
    if (db.prepare('SELECT 1 FROM handovers WHERE claim_id = ?').get(claim.id)) {
      throw new HttpError(409, 'Handover already recorded');
    }
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(claim.item_id);
    db.prepare('INSERT INTO handovers (claim_id, staff_id) VALUES (?, ?)').run(claim.id, req.user.id);
    setStatus(item.id, 'Returned');
    notify(claim.claimant_id, item.id, `Handover recorded for "${item.title}". Case closed.`);
    notify(item.reporter_id, item.id, `The item you posted ("${item.title}") was returned to its owner. Thank you!`);
  })();
  res.json({ ok: true });
});

module.exports = router;
