// Durable image storage. Deployed instances always use Vercel Blob; memory storage
// exists only for isolated tests/dev runs and is never used on Vercel.
// EXIF/GPS metadata is stripped from every image before it is stored or served.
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

// Remove JPEG APP1 "Exif" segment (0xFFE1 with "Exif\0\0" identifier) which
// can carry GPS coordinates, camera serial numbers, and other private metadata.
// Returns the buffer unchanged if no Exif segment is present.
function stripJpegExif(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  let out = Buffer.alloc(0);
  let i = 0;
  out = Buffer.concat([out, buf.subarray(0, 2)]);
  i = 2;
  let exifRemoved = false;
  while (i < buf.length) {
    // End of image or SOS: keep the rest and stop.
    if (buf[i] === 0xff && (buf[i + 1] === 0xd9 || buf[i + 1] === 0xda)) {
      out = Buffer.concat([out, buf.subarray(i)]);
      break;
    }
    // APP1 with Exif identifier: skip the whole segment.
    if (buf[i] === 0xff && buf[i + 1] === 0xe1 && i + 10 <= buf.length) {
      const segLen = buf.readUInt16BE(i + 2);
      const ident = buf.subarray(i + 4, i + 10);
      if (ident.equals(Buffer.from('Exif\0\0', 'utf8')) && i + 2 + segLen <= buf.length) {
        i += 2 + segLen;
        exifRemoved = true;
        continue;
      }
    }
    // Any other marker segment: keep it.
    if (buf[i] === 0xff && buf[i + 1] >= 0xe0 && buf[i + 1] <= 0xef && i + 4 <= buf.length) {
      const segLen = buf.readUInt16BE(i + 2);
      const end = Math.min(i + 2 + segLen, buf.length);
      out = Buffer.concat([out, buf.subarray(i, end)]);
      i = end;
      continue;
    }
    // Unknown byte: copy and move on.
    out = Buffer.concat([out, buf.subarray(i, i + 1)]);
    i += 1;
  }
  return exifRemoved ? out : buf;
}

// Remove PNG textual metadata chunks (tEXt, zTXt, iTXt) that can carry
// GPS, author, or software information. Keeps all structural chunks.
function stripPngMetadata(buf) {
  if (buf.length < 8) return buf;
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buf.subarray(0, 8).equals(pngSig)) return buf;
  let out = buf.subarray(0, 8);
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.subarray(i + 4, i + 8);
    const isMeta = type.equals(Buffer.from('tEXt')) ||
      type.equals(Buffer.from('zTXt')) ||
      type.equals(Buffer.from('iTXt')) ||
      type.equals(Buffer.from('eXIf'));
    const end = i + 12 + len;
    if (!isMeta && end <= buf.length) {
      out = Buffer.concat([out, buf.subarray(i, end)]);
    }
    i = end;
  }
  if (i + 4 <= buf.length) out = Buffer.concat([out, buf.subarray(i, i + 4)]); // IEND
  return out.length === buf.length ? buf : out;
}

function stripMetadata(buf) {
  const ext = imageExt(buf);
  if (ext === '.jpg') return stripJpegExif(buf);
  if (ext === '.png') return stripPngMetadata(buf);
  return buf;
}

async function savePhoto(buf) {
  if (!Buffer.isBuffer(buf) || !buf.length) throw bad('Photo is empty');
  if (buf.length > cfg.maxPhotoBytes) throw bad('Photo is too large (2 MB maximum)');
  const ext = imageExt(buf);
  if (!ext) throw bad('Photo must be a real JPEG or PNG image');

  const stripped = stripMetadata(buf);

  const contentType = ext === '.png' ? 'image/png' : 'image/jpeg';
  const key = `${cfg.storage.bucket}/items/${crypto.randomUUID()}${ext}`;

  if (cfg.storage.driver === 'blob') {
    if (!cfg.storage.token) {
      throw bad('Photo uploads are not configured right now. Please submit without a photo or try again later.');
    }
    const { put } = require('@vercel/blob');
    const blob = await put(key, stripped, {
      access: 'public',
      contentType,
      token: cfg.storage.token,
      addRandomSuffix: false
    });
    return { url: blob.url, pathname: blob.pathname || key };
  }

  // Test/dev only: no filesystem writes, and the URL is self-contained in memory.
  const url = `data:${contentType};base64,${stripped.toString('base64')}`;
  memoryObjects.set(key, { buffer: stripped, contentType });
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

module.exports = { upload, imageExt, savePhoto, removePhoto, memoryObjects, stripJpegExif, stripPngMetadata, stripMetadata };
