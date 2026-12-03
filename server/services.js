// Business logic shared by routes: visibility, matching, notifications, retention.
const db = require('./db');
const cfg = require('./config');
const { maskEmail, validDate, clean, like } = require('./util');

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const photoUrl = (row) => row.photo_url || (row.photo_path ? `/uploads/${row.photo_path}` : null);

async function notify(userId, itemId, message) {
  if (!userId) return;
  await db.prepare('INSERT INTO notifications (user_id, item_id, message) VALUES (?, ?, ?)')
    .run(userId, itemId, message);
}

async function notifyGuest(accessId, itemId, message) {
  if (!accessId) return;
  await db.prepare('INSERT INTO notifications (guest_access_id, item_id, message) VALUES (?, ?, ?)')
    .run(accessId, itemId, message);
}

async function notifyStaff(itemId, message) {
  const staff = await db.prepare("SELECT id FROM users WHERE role IN ('staff','admin')").all();
  await Promise.all(staff.map((s) => notify(s.id, itemId, message)));
}

// BR-3: contact details are visible only to staff, or to the parties of an approved claim.
async function canSeeContact(user, item) {
  if (!item.reporter_id) return false; // guest reports never expose a reporter identity
  if (user.role !== 'student') return true;
  const approved = await db.prepare(
    "SELECT 1 FROM claims WHERE item_id = ? AND decision = 'approved' AND (claimant_id = ? OR ? = ?)"
  ).get(item.id, user.id, user.id, item.reporter_id);
  return Boolean(approved);
}

// What authenticated users see. The expected answer is only ever sent to staff.
async function shapeItem(row, user, matchReasons = []) {
  const reporter = row.reporter_id
    ? await db.prepare('SELECT name, email FROM users WHERE id = ?').get(row.reporter_id)
    : null;
  const out = {
    id: row.id,
    type: row.type,
    category: row.category,
    title: row.title,
    location: row.location,
    eventDate: row.event_date,
    photoUrl: photoUrl(row),
    status: row.status,
    moderationState: row.moderation_state || 'active',
    createdAt: row.created_at,
    demo: Boolean(row.is_demo),
    mine: row.reporter_id === user.id,
    reporter: reporter ? (await canSeeContact(user, row) ? reporter.email : maskEmail(reporter.email)) : 'Guest reporter',
    question: row.type === 'found' ? row.question : null,
    matchReasons: [...(row.match_hint ? [row.match_hint] : []), ...matchReasons]
  };
  if (user.role !== 'student') out.expectedAnswer = row.answer;
  return out;
}

// Public/guest shape: no reporter, no contact, no expected answer, no ownership data.
function shapePublicItem(row) {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    title: row.title,
    location: row.location,
    locationNote: 'Area shared by the reporter',
    eventDate: row.event_date,
    photoUrl: photoUrl(row),
    status: row.status,
    createdAt: row.created_at,
    demo: Boolean(row.is_demo),
    question: row.type === 'found' ? row.question : null,
    matchReasons: row.match_hint ? [row.match_hint] : []
  };
}

// A returned record is public only when a handover was actually recorded.
// No claimant, staff id, answer or internal note is ever included here.
function shapePublicReturn(row) {
  return {
    ...shapePublicItem(row),
    verifiedByHandover: true,
    handoverAt: row.handover_at
  };
}

async function listVerifiedReturns(limit = 12) {
  return db.prepare(
    `SELECT i.*, MAX(h.handed_at) AS handover_at
     FROM items i
     JOIN claims c ON c.item_id = i.id AND c.decision = 'approved'
     JOIN handovers h ON h.claim_id = c.id
     WHERE i.status = 'Returned'
     GROUP BY i.id
     ORDER BY handover_at DESC, i.id DESC
     LIMIT ?`
  ).all(limit);
}

async function verifiedReturnExists(itemId) {
  const row = await db.prepare(
    `SELECT 1
     FROM items i
     JOIN claims c ON c.item_id = i.id AND c.decision = 'approved'
     JOIN handovers h ON h.claim_id = c.id
     WHERE i.id = ? AND i.status = 'Returned'
     LIMIT 1`
  ).get(itemId);
  return Boolean(row);
}

async function publicItemVisible(row) {
  // A report is publicly visible only when it is active AND not hidden/archived/removed
  // AND meets the current public status rules.
  if ((row.moderation_state || 'active') !== 'active') return false;
  if (row.status === 'Lost' || row.status === 'Found') return true;
  if (row.status === 'Returned') {
    return await verifiedReturnExists(row.id);
  }
  return false;
}

// Shared filter builder for authenticated and public searches.
function itemFilters(query, viewer) {
  const where = [];
  const params = [];
  // The public board is an active noticeboard only. Review, handover-pending,
  // returned and archived records belong to separate staff/verified-return views.
  if (viewer === 'public') {
    where.push("status IN ('Lost', 'Found')");
    where.push("(moderation_state IS NULL OR moderation_state = 'active')");
  }
  if (viewer && viewer.role === 'student') {
    where.push("(status != 'Archived' OR reporter_id = ?)");
    params.push(viewer.id);
  }

  const q = clean(query.q, 60);
  if (q) {
    where.push("(title LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')");
    params.push(like(q), like(q), like(q));
  }
  const category = clean(query.category, 30);
  if (category) { where.push('category = ?'); params.push(category); }
  const type = clean(query.type, 10);
  if (type === 'lost' || type === 'found') { where.push('type = ?'); params.push(type); }

  const status = clean(query.status, 20);
  const allowedStatuses = viewer === 'public'
    ? ['Lost', 'Found']
    : ['Lost', 'Found', 'Claim Pending', 'Claimed', 'Returned', 'Archived'];
  if (allowedStatuses.includes(status)) {
    where.push('status = ?');
    params.push(status);
  }

  const from = clean(query.from, 10);
  const to = clean(query.to, 10);
  if (DATE.test(from) && validDate(from)) { where.push('event_date >= ?'); params.push(from); }
  if (DATE.test(to) && validDate(to)) { where.push('event_date <= ?'); params.push(to); }

  return { where, params };
}

async function listItems(query, viewer) {
  const { where, params } = itemFilters(query, viewer);
  return db.prepare(
    `SELECT * FROM items ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY created_at DESC, id DESC LIMIT 100`
  ).all(...params);
}

// FR-4: explain a match using only non-private signals.
function matchReasons(item, other) {
  const reasons = [];
  if (item.category === other.category) reasons.push('same category');
  if (item.event_date === other.event_date) reasons.push('same date');
  const here = String(item.location || '').toLowerCase();
  const there = String(other.location || '').toLowerCase();
  if (here && there && (here.includes(there) || there.includes(here))) reasons.push('nearby area');
  return reasons;
}

async function findMatches(item) {
  const opposite = item.type === 'found' ? 'lost' : 'found';
  const openStatus = item.type === 'found' ? 'Lost' : 'Found';
  const rows = await db.prepare(
    'SELECT * FROM items WHERE type = ? AND status = ? AND category = ? AND id != ?'
  ).all(opposite, openStatus, item.category, item.id);
  return rows.filter((r) => matchReasons(item, r).includes('nearby area') || r.location.toLowerCase() === item.location.toLowerCase());
}

async function notifyItemOwner(item, message) {
  if (item.is_guest) {
    const access = await db.prepare("SELECT id FROM guest_access WHERE item_id = ? AND purpose = 'report' AND revoked = 0").get(item.id);
    await notifyGuest(access && access.id, item.id, message);
  } else {
    await notify(item.reporter_id, item.id, message);
  }
}

async function runMatching(item) {
  const matches = await findMatches(item);
  await Promise.all(matches.map(async (m) => {
    const lost = item.type === 'lost' ? item : m;
    const found = item.type === 'found' ? item : m;
    await notifyItemOwner(lost,
      `Possible match for your lost item "${lost.title}": found item "${found.title}" at ${found.location}.`);
  }));
  return matches;
}

// BR-1 / FR-8: idempotent archive job. Disabled until the desk confirms retention.
// [CONFIRM with the desk whether the holding period starts on the event date.]
async function archiveExpired(days = cfg.holdingDays) {
  if (!cfg.retentionEnabled) {
    return { archived: 0, enabled: false, holdingDays: days };
  }
  const info = await db.prepare(
    `UPDATE items SET status = 'Archived', updated_at = now()
     WHERE status = 'Found' AND created_at < (now() - (?::int || ' days')::interval)`
  ).run(Math.floor(days));
  return { archived: info.changes, enabled: true, holdingDays: days };
}

const setStatus = (itemId, status) =>
  db.prepare("UPDATE items SET status = ?, updated_at = now() WHERE id = ?").run(status, itemId);

async function applyModeration(itemId, state, reason, actorId) {
  await db.prepare(
    'UPDATE items SET moderation_state = ?, moderation_reason = ?, moderated_by = ?, moderated_at = now() WHERE id = ?'
  ).run(state, reason, actorId, itemId);
}

async function clearModeration(itemId) {
  await db.prepare(
    'UPDATE items SET moderation_state = ?, moderation_reason = NULL, moderated_by = NULL, moderated_at = NULL WHERE id = ?'
  ).run('active', itemId);
}

async function recordItemModeration(actorId, action, targetId, reason) {
  await db.prepare(
    'INSERT INTO audit_log (actor_id, action, target_type, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, now())'
  ).run(actorId, action, 'item', targetId, reason);
}

module.exports = {
  notify, notifyGuest, notifyStaff, shapeItem, shapePublicItem,
  shapePublicReturn, listVerifiedReturns, verifiedReturnExists, publicItemVisible,
  itemFilters, listItems, matchReasons, findMatches, runMatching, notifyItemOwner,
  archiveExpired, setStatus, applyModeration, clearModeration, recordItemModeration
};
