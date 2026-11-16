// UC1 report lost, UC2 post found, UC3 search and browse (FR-1, FR-2, FR-3, FR-4).
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const db = require('../db');
const cfg = require('../config');
const { HttpError, bad, clean, validDate, like } = require('../util');
const { shapeItem, runMatching } = require('../services');

const router = express.Router();
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: cfg.maxPhotoBytes, files: 1 },
  fileFilter: (_req, file, cb) =>
    ['image/jpeg', 'image/png'].includes(file.mimetype) ? cb(null, true) : cb(bad('Photo must be a JPEG or PNG image'))
});

// Check the real file signature, not just the declared type.
function imageExt(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 4 && buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return '.png';
  return null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// FR-3: search by keyword, category, type, status and date range.
router.get('/', (req, res) => {
  const q = clean(req.query.q, 60);
  const where = [];
  const params = [];
  if (req.user.role === 'student') where.push("status != 'Archived'");
  if (q) {
    where.push("(title LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\')");
    params.push(like(q), like(q), like(q));
  }
  const category = clean(req.query.category, 30);
  if (category) { where.push('category = ?'); params.push(category); }
  const type = clean(req.query.type, 10);
  if (type === 'lost' || type === 'found') { where.push('type = ?'); params.push(type); }
  const status = clean(req.query.status, 20);
  if (status) { where.push('status = ?'); params.push(status); }
  const from = clean(req.query.from, 10);
  const to = clean(req.query.to, 10);
  if (DATE.test(from)) { where.push('event_date >= ?'); params.push(from); }
  if (DATE.test(to)) { where.push('event_date <= ?'); params.push(to); }

  const rows = db.prepare(
    `SELECT * FROM items ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY created_at DESC, id DESC LIMIT 100`
  ).all(...params);
  res.json({ items: rows.map((r) => shapeItem(r, req.user)) });
});

router.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(req.params.id));
  if (!row || (req.user.role === 'student' && row.status === 'Archived' && row.reporter_id !== req.user.id)) {
    throw new HttpError(404, 'Item not found');
  }
  res.json({ item: shapeItem(row, req.user) });
});

router.post('/', upload.single('photo'), (req, res) => {
  const b = req.body || {};
  const type = clean(b.type, 10);
  const category = clean(b.category, 30);
  const title = clean(b.title, 80);
  const location = clean(b.location, 80);
  const eventDate = clean(b.eventDate, 10);
  const question = clean(b.question, 120);
  const answer = clean(b.answer, 80).toLowerCase();

  if (!['lost', 'found'].includes(type)) throw bad('Type must be lost or found');
  if (!cfg.categories.includes(category)) throw bad('Choose a valid category');
  if (title.length < 3) throw bad('Describe the item (at least 3 characters)');
  if (location.length < 2) throw bad('Enter where it was lost or found');
  if (!validDate(eventDate)) throw bad('Enter a valid date that is not in the future');
  if (type === 'found' && (question.length < 5 || !answer)) {
    throw bad('Found items need a verification question and its answer (staff only)');
  }

  let photoPath = null;
  if (req.file) {
    const ext = imageExt(req.file.buffer);
    if (!ext) throw bad('Photo must be a real JPEG or PNG image');
    photoPath = crypto.randomUUID() + ext;
    fs.writeFileSync(path.join(UPLOAD_DIR, photoPath), req.file.buffer);
  }

  const info = db.prepare(
    `INSERT INTO items (type, category, title, location, event_date, photo_path, status, reporter_id, question, answer)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(type, category, title, location, eventDate, photoPath, type === 'lost' ? 'Lost' : 'Found',
    req.user.id, type === 'found' ? question : null, type === 'found' ? answer : null);

  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(info.lastInsertRowid);
  const matches = runMatching(item);
  res.status(201).json({
    item: shapeItem(item, req.user),
    matches: matches.map((m) => shapeItem(m, req.user))
  });
});

module.exports = router;
