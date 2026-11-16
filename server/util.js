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

module.exports = { HttpError, bad, maskEmail, clean, normalize, validDate, like };
