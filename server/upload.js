// Shared upload handling: declared type is not trusted; the file signature is checked too.
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cfg = require('./config');
const { bad } = require('./util');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: cfg.maxPhotoBytes, files: 1 },
  fileFilter: (_req, file, cb) =>
    ['image/jpeg', 'image/png'].includes(file.mimetype) ? cb(null, true) : cb(bad('Photo must be a JPEG or PNG image'))
});

function imageExt(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf.length > 4 && buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return '.png';
  return null;
}

function savePhoto(buf) {
  const ext = imageExt(buf);
  if (!ext) throw bad('Photo must be a real JPEG or PNG image');
  const name = crypto.randomUUID() + ext;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
  return name;
}

function removePhoto(name) {
  if (!name) return;
  try { fs.unlinkSync(path.join(UPLOAD_DIR, name)); } catch { /* already gone */ }
}

module.exports = { upload, imageExt, savePhoto, removePhoto, UPLOAD_DIR };
