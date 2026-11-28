// Guest browsing: open listings only, with no reporter identity, contact, or proof answer.
const express = require('express');
const db = require('../db');
const { HttpError } = require('../util');
const { listItems, shapePublicItem } = require('../services');

const router = express.Router();

router.get('/items', (req, res) => {
  res.json({ items: listItems(req.query, 'public').map(shapePublicItem) });
});

router.get('/items/:id', (req, res) => {
  const item = db.prepare("SELECT * FROM items WHERE id = ? AND status != 'Archived'").get(Number(req.params.id));
  if (!item) throw new HttpError(404, 'This item is not available to view');
  res.json({ item: shapePublicItem(item) });
});

module.exports = router;
