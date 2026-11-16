// Business logic shared by routes: item visibility (BR-3), matching (FR-4), notifications, archive (BR-1).
const db = require('./db');
const cfg = require('./config');
const { maskEmail } = require('./util');

function notify(userId, itemId, message) {
  db.prepare('INSERT INTO notifications (user_id, item_id, message) VALUES (?, ?, ?)').run(userId, itemId, message);
}

function notifyStaff(itemId, message) {
  const staff = db.prepare("SELECT id FROM users WHERE role IN ('staff','admin')").all();
  for (const s of staff) notify(s.id, itemId, message);
}

// BR-3: contact details are visible only to staff, or to the parties of an approved claim.
function canSeeContact(user, item) {
  if (user.role !== 'student') return true;
  const approved = db.prepare(
    "SELECT 1 FROM claims WHERE item_id = ? AND decision = 'approved' AND (claimant_id = ? OR ? = ?)"
  ).get(item.id, user.id, user.id, item.reporter_id);
  return Boolean(approved);
}

// What the API returns for an item. The expected answer is only ever sent to staff.
function shapeItem(row, user) {
  const reporter = db.prepare('SELECT name, email FROM users WHERE id = ?').get(row.reporter_id);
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
    mine: row.reporter_id === user.id,
    reporter: canSeeContact(user, row) ? reporter.email : maskEmail(reporter.email),
    question: row.type === 'found' ? row.question : null
  };
  if (user.role !== 'student') out.expectedAnswer = row.answer;
  return out;
}

// FR-4: a new item is matched against open items of the opposite type, same category and overlapping location.
function findMatches(item) {
  const opposite = item.type === 'found' ? 'lost' : 'found';
  const openStatus = item.type === 'found' ? 'Lost' : 'Found';
  const rows = db.prepare(
    'SELECT * FROM items WHERE type = ? AND status = ? AND category = ? AND id != ?'
  ).all(opposite, openStatus, item.category, item.id);
  const here = item.location.toLowerCase();
  return rows.filter((r) => {
    const there = r.location.toLowerCase();
    return here.includes(there) || there.includes(here);
  });
}

function runMatching(item) {
  const matches = findMatches(item);
  for (const m of matches) {
    const lost = item.type === 'lost' ? item : m;
    const found = item.type === 'found' ? item : m;
    notify(lost.reporter_id, found.id,
      `Possible match for your lost item "${lost.title}": found item "${found.title}" at ${found.location}.`);
  }
  return matches;
}

// BR-1 / FR-8: archive found items nobody claimed within the holding period.
function archiveExpired(days = cfg.holdingDays) {
  const info = db.prepare(
    `UPDATE items SET status = 'Archived', updated_at = datetime('now')
     WHERE status = 'Found' AND created_at < datetime('now', ?)`
  ).run(`-${Math.floor(days)} days`);
  return info.changes;
}

const setStatus = (itemId, status) =>
  db.prepare("UPDATE items SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, itemId);

module.exports = { notify, notifyStaff, shapeItem, runMatching, archiveExpired, setStatus };
