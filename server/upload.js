// Durable image storage. Deployed instances always use Vercel Blob; memory storage
// exists only for isolated tests/dev runs and is never used on Vercel.
const multer = require('multer');
const crypto = require('crypto');
const cfg = require('./config');
const { bad } = require('./util');

const memoryObjects = new Map();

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

async function savePhoto(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw bad('Photo is empty');
  if (buf.length > cfg.maxPhotoBytes) throw bad('Photo is too large (2 MB maximum)');
  const ext = imageExt(buf);
  if (!ext) throw bad('Photo must be a real JPEG or PNG image');

  const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';
  const key = `${cfg.storage.bucket}/items/${crypto.randomUUID()}${ext}`;

  if (cfg.storage.driver === 'blob') {
    const { put } = require('@vercel/blob');
    const blob = await put(key, buf, {
      access: 'public',
      contentType,
      token: cfg.storage.token,
      addRandomSuffix: false
    });
    return { url: blob.url, pathname: blob.pathname || key };
  }

  // Test/dev only: no filesystem writes, and the URL is self-contained in memory.
  const url = `data:${contentType};base64,${buf.toString('base64')}`;
  memoryObjects.set(key, { buffer: buf, contentType });
  return { url, pathname: key };
}

async function removePhoto(photo) {
  if (!photo) return;
  const url = typeof photo === 'string' ? photo : photo.url;
  if (!url || url.startsWith('data:')) return;
  if (cfg.storage.driver === 'blob') {
    const { del } = require('@vercel/blob');
    await del(url, { token: cfg.storage.token });
  }
}

module.exports = { upload, imageExt, savePhoto, removePhoto, memoryObjects };
