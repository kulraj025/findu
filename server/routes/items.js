// UC1 report lost, UC2 post found, UC3 search and browse (FR-1..4).
const express = require('express');
const db = require('../db');
const { HttpError } = require('../util');
const { upload, savePhoto, removePhoto } = require('../upload');
const { shapeItem, listItems, matchReasons } = require('../services');
const { validateItemInput, createItem } = require('../itemCreate');

const router = express.Router();

router.get('/', (req, res) => {
  const rows = listItems(req.query, req.user);
  res.json({ items: rows.map((r) => shapeItem(r, req.user)) });
});

router.get('/:id', (req, res) => {
  const item = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(req.params.id));
  if (!item || (req.user.role === 'student' && item.status === 'Archived' && item.reporter_id !== req.user.id)) {
    throw new HttpError(404, 'Item not found');
  }
  res.json({ item: shapeItem(item, req.user) });
});

router.post('/', upload.single('photo'), (req, res) => {
  const values = validateItemInput(req.body);
  let photoPath = null;
  try {
    if (req.file) photoPath = savePhoto(req.file.buffer);
    const { item, matches } = createItem(values, { reporterId: req.user.id, photoPath });
    res.status(201).json({
      item: shapeItem(item, req.user),
      matches: matches.map((m) => ({ ...shapeItem(m, req.user), matchReasons: matchReasons(item, m) }))
    });
  } catch (err) {
    removePhoto(photoPath);
    throw err;
  }
});

module.exports = router;
