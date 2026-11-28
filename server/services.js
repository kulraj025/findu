// Business logic shared by routes: visibility, matching, notifications, archive (BR-1..4, FR-4).
const db = require('./db');
const cfg = require('./config');
const { maskEmail, validDate, clean, like } = require('./util');

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function notify(userId, itemId, message) {
  if (!userId) return;
  db.prepare('INSERT INTO notifications (user_id, item_id, message) VALUES (?, ?, ?)').run(userId, itemId, message);
}

function notifyGuest(accessId, itemId, message) {
  if (!accessId) return;
  db.prepare('INSERT INTO notifications (guest_access_id, item_id, message) VALUES (?, ?, ?)').run(accessId, itemId, message);
}

function notifyStaff(itemId, message) {
  const staff = db.prepare("SELECT id FROM users WHERE role IN ('staff','admin')").all();
  for (const s of staff) notify(s.id, itemId, message);
}

// BR-3: contact details are visible only to staff, or to the parties of an approved claim.
function canSeeContact(user, item) {
  if (!item.reporter_id) return false; // guest reports never expose a reporter identity
  if (user.role !== 'student') return true;
  const approved = db.prepare(
    "SELECT 1 FROM claims WHERE item_id = ? AND decision = 'approved' AND (claimant_id = ? OR ? = ?)"
  ).get(item.id, user.id, user.id, item.reporter_id);
  return Boolean(approved);
}

// What authenticated users see. The expected answer is only ever sent to staff.
function shapeItem(row, user, matchReasons = []) {
  const reporter = row.reporter_id ? db.prepare('SELECT name, email FROM users WHERE id = ?').get(row.reporter_id) : null;
  const out = {
    id: row.id,
    type: row.type,
    category: row.category,
    title: row.title,
    location: row.location,
    eventDate: row.event_date,
    photoUrl: row.photo_path ? '/uploads/' + row.photo_path : null,
    status: row.status,
    createdAt: row.created_at,
    demo: Boolean(row.is_demo),
    mine: row.reporter_id === user.id,
    reporter: reporter ? (canSeeContact(user, row) ? reporter.email : maskEmail(reporter.email)) : 'Guest reporter',
    question: row.type === 'found' ? row.question : null,
    matchReasons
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
    photoUrl: row.photo_path ? '/uploads/' + row.photo_path : null,
    status: row.status,
    createdAt: row.created_at,
    demo: Boolean(row.is_demo),
    question: row.type === 'found' ? row.question : null
  };
}

// Shared filter builder for authenticated and public searches.
function itemFilters(query, viewer) {
  const where = [];
  const params = [];
  // Public visitors may see active statuses; archived records stay in the staff/record view.
  if (viewer === 'public') where.push("status != 'Archived'");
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
  if (['Lost', 'Found', 'Claim Pending', 'Claimed', 'Returned', 'Archived'].includes(status)) {
    where.push('status = ?');
    params.push(status);
  }

  const from = clean(query.from, 10);
  const to = clean(query.to, 10);
  if (DATE.test(from) && validDate(from)) { where.push('event_date >= ?'); params.push(from); }
  if (DATE.test(to) && validDate(to)) { where.push('event_date <= ?'); params.push(to); }

  return { where, params };
}

function listItems(query, viewer) {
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

function findMatches(item) {
  const opposite = item.type === 'found' ? 'lost' : 'found';
  const openStatus = item.type === 'found' ? 'Lost' : 'Found';
  const rows = db.prepare(
    'SELECT * FROM items WHERE type = ? AND status = ? AND category = ? AND id != ?'
  ).all(opposite, openStatus, item.category, item.id);
  return rows.filter((r) => matchReasons(item, r).includes('nearby area') || r.location.toLowerCase() === item.location.toLowerCase());
}

function notifyItemOwner(item, message) {
  if (item.is_guest) {
    const access = db.prepare("SELECT id FROM guest_access WHERE item_id = ? AND purpose = 'report' AND revoked = 0").get(item.id);
    notifyGuest(access && access.id, item.id, message);
  } else {
    notify(item.reporter_id, item.id, message);
  }
}

function runMatching(item) {
  const matches = findMatches(item);
  for (const m of matches) {
    const lost = item.type === 'lost' ? item : m;
    const found = item.type === 'found' ? item : m;
    notifyItemOwner(lost,
      `Possible match for your lost item "${lost.title}": found item "${found.title}" at ${found.location}.`);
  }
  return matches;
}

// BR-1 / FR-8: archive found items nobody claimed within the holding period.
// [CONFIRM with the desk whether the holding period starts on the event date.]
function archiveExpired(days = cfg.holdingDays) {
  const info = db.prepare(
    `UPDATE items SET status = 'Archived', updated_at = datetime('now')
     WHERE status = 'Found' AND created_at < datetime('now', ?)`
  ).run(`-${Math.floor(days)} days`);
  return info.changes;
}

const setStatus = (itemId, status) =>
  db.prepare("UPDATE items SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, itemId);

module.exports = {
  notify, notifyGuest, notifyStaff, notifyItemOwner, shapeItem, shapePublicItem, itemFilters, listItems,
  matchReasons, findMatches, runMatching, archiveExpired, setStatus
};
