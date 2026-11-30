// Small helpers: errors, masking (BR-3 / NFR-4), validation.
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (msg) => new HttpError(400, msg);

// a***@deu.ac.kr
function maskEmail(email) {
  const [name, domain] = String(email).split('@');
  return `${name.slice(0, 1)}***@${domain}`;
}

const clean = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);

// Answers are compared case-insensitively and ignoring extra spaces.
const normalize = (v) => clean(v, 200).toLowerCase();

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.getTime() <= Date.now() + 24 * 3600 * 1000; // not in the future
}

// Escape LIKE wildcards so user text is matched literally.
const like = (s) => '%' + s.replace(/[\\%_]/g, (c) => '\\' + c) + '%';

// Phone number pattern: international or local formats with 7+ digits.
const PHONE_RE = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/;
// Student ID / private ID patterns: 6-10 alphanumeric, often with year prefix.
const ID_RE = /\b(?:20\d{2}|19\d{2})?\d{5,8}\b/;
// Private room/flat number patterns: building + room like "3B-412", "Room 412".
const ROOM_RE = /\b(?:room|flat|apt|unit|#|bldg|building)\s*-?\s*\d{1,3}[A-Z]?[- ]?\d{2,4}\b/i;

function scanPii(text) {
  const t = String(text);
  const hits = [];
  if (PHONE_RE.test(t)) hits.push('phone number');
  if (ID_RE.test(t)) hits.push('possible ID number');
  if (ROOM_RE.test(t)) hits.push('possible room number');
  return hits;
}

function assertNoPii(text, field) {
  const hits = scanPii(text);
  if (hits.length) throw bad(`${field} contains ${hits.join(', ')}. Remove personal details before submitting.`);
}

module.exports = { HttpError, bad, maskEmail, clean, normalize, validDate, like, scanPii, assertNoPii };
