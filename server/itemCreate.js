// Shared validation + insert for authenticated and guest reports.
const db = require('./db');
const cfg = require('./config');
const { bad, clean, validDate, assertNoPii } = require('./util');
const { runMatching } = require('./services');

function validateItemInput(b) {
  const type = clean(b?.type, 10);
  const category = clean(b?.category, 30);
  const title = clean(b?.title, 80);
  const location = clean(b?.location, 80);
  const eventDate = clean(b?.eventDate, 10);
  const question = clean(b?.question, 120);
  const answer = clean(b?.answer, 80).toLowerCase();

  if (!['lost', 'found'].includes(type)) throw bad('Type must be lost or found');
  if (!cfg.categories.includes(category)) throw bad('Choose a valid category');
  if (title.length < 3) throw bad('Describe the item in at least 3 characters');
  if (location.length < 2) throw bad('Enter the general area where it was lost or found');
  if (!validDate(eventDate)) throw bad('Enter a valid date that is not in the future');
  if (type === 'found' && (question.length < 5 || !answer)) {
    throw bad('Found items need a verification question and its answer');
  }
  // Public fields must not contain phone numbers, ID numbers, or room numbers.
  assertNoPii(title, 'Description');
  assertNoPii(location, 'Area');
  assertNoPii(question, 'Ownership question');
  return { type, category, title, location, eventDate, question, answer };
}

async function createItem(values, { reporterId = null, isGuest = false, photo = null } = {}) {
  const info = await db.prepare(
    `INSERT INTO items
       (type, category, title, location, event_date, photo_url, photo_path, status,
        reporter_id, is_guest, question, answer, moderation_state)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
  ).run(values.type, values.category, values.title, values.location, values.eventDate,
    photo ? photo.url : null, photo ? photo.pathname : null,
    values.type === 'lost' ? 'Lost' : 'Found', reporterId, isGuest ? 1 : 0,
    values.type === 'found' ? values.question : null,
    values.type === 'found' ? values.answer : null);

  const item = await db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
  const matches = await runMatching(item);
  return { item, matches };
}

module.exports = { validateItemInput, createItem };
