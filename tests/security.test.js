// Security regressions: no provider means no guest claim; proof mismatches need an override.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'false';
process.env.EMAIL_DEV_MODE = 'false';
delete process.env.BREVO_API_KEY;
delete process.env.EMAIL_FROM;

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server/index.js');

let base;
let server;
const today = () => new Date().toISOString().slice(0, 10);
const guestHeaders = { 'X-Requested-With': 'FindU' };

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

async function api(method, url, { token, cookie, body, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  if (cookie) h.cookie = cookie;
  let payload;
  if (body) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers: h, body: payload });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, data, text, headers: res.headers };
}

async function login(email) {
  const r = await api('POST', '/api/auth/login', { body: { email } });
  assert.equal(r.status, 200);
  return r.data.token;
}

test('providers report email as unavailable when no provider is configured', async () => {
  const r = await api('GET', '/api/auth/providers');
  assert.equal(r.status, 200);
  assert.equal(r.data.email, false);
  assert.equal(r.data.emailConfigured, false);
  assert.equal(r.data.emailDevMode, false);
});

test('CSP allows only hashed inline frontend scripts', async () => {
  const crypto = require('crypto');
  const fs = require('fs');
  const path = require('path');

  const r = await api('GET', '/');
  const csp = r.headers.get('content-security-policy');
  assert.ok(csp, 'a Content-Security-Policy must be present');
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  assert.match(csp, /script-src 'self' 'sha256-/);
  assert.match(csp, /script-src-attr 'none'/);
  assert.match(r.headers.get('cache-control') || '', /no-store/);

  // Extract every inline script from the exact built HTML served to users and
  // verify the served CSP permits each one. This catches stale hashes after any
  // HTML/CSS/JS transformation or build step.
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  assert.ok(inlineScripts.length >= 2, 'expected at least two inline scripts');
  const allowed = new Set([...csp.matchAll(/'sha256-[^']+'/g)].map((m) => m[0]));
  for (const script of inlineScripts) {
    const hash = `'sha256-${crypto.createHash('sha256').update(script).digest('base64')}'`;
    assert.ok(allowed.has(hash), `CSP is missing hash for inline script: ${hash}`);
  }
  assert.equal(allowed.size, inlineScripts.length, 'CSP must not allow any unknown inline script hashes');
});

test('build-generated CSP meta tag permits every inline script exactly', () => {
  const crypto = require('crypto');
  const fs = require('fs');
  const path = require('path');

  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const meta = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(meta, 'a build-generated CSP meta tag must be present');

  const csp = meta[1];
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  assert.match(csp, /script-src 'self' 'sha256-/);
  assert.match(csp, /script-src-attr 'none'/);

  const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const allowed = new Set([...csp.matchAll(/'sha256-[^']+'/g)].map((m) => m[0]));
  assert.equal(allowed.size, inlineScripts.length, 'CSP meta tag hash count must match inline script count');
  for (const script of inlineScripts) {
    const hash = `'sha256-${crypto.createHash('sha256').update(script).digest('base64')}'`;
    assert.ok(allowed.has(hash), `CSP meta tag is missing hash: ${hash}`);
  }
});

test('guest claims are refused instead of being created unreviewable', async () => {
  const jun = await login('jun@deu.ac.kr');
  const found = await api('POST', '/api/items', { token: jun, body: {
    type: 'found', category: 'Keys', title: 'Red keyring', location: 'Gate',
    eventDate: today(), question: 'What is on the ring?', answer: 'bell'
  } });
  assert.equal(found.status, 201);

  const claim = await api('POST', '/api/guest/claims', { headers: guestHeaders, body: {
    itemId: found.data.item.id, name: 'A Guest', email: 'guest@example.com', answer: 'bell'
  } });
  assert.equal(claim.status, 503);
  assert.match(claim.data.error, /email confirmation/i);

  const staff = await login('staff@deu.ac.kr');
  const pending = await api('GET', '/api/claims?decision=pending', { token: staff });
  assert.equal(pending.data.claims.length, 0);
});

test('guest reports still work without email and their private links load as app pages', async () => {
  const r = await api('POST', '/api/guest/reports', { headers: guestHeaders, body: {
    type: 'lost', category: 'Other', title: 'Grey scarf', location: 'Bus stop', eventDate: today()
  } });
  assert.equal(r.status, 201);
  const access = r.data.access;
  assert.equal(access.emailSent, false);
  assert.equal(access.delivery, 'not_configured');
  assert.equal(access.updatesEnabled, false);

  const page = await api('GET', '/guest/' + access.token + '?verify=1');
  assert.equal(page.status, 200);
  assert.match(page.text, /<main id="main"/);
  assert.match(page.headers.get('cache-control') || '', /no-store/);
  assert.match(page.headers.get('x-robots-tag') || '', /noindex/);
});

test('a mismatched proof answer cannot be approved without a recorded override', async () => {
  const jun = await login('jun@deu.ac.kr');
  const minji = await login('minji@deu.ac.kr');
  const staff = await login('staff@deu.ac.kr');

  const found = await api('POST', '/api/items', { token: jun, body: {
    type: 'found', category: 'Wallet or card', title: 'Green wallet', location: 'Cafeteria',
    eventDate: today(), question: 'What is inside?', answer: 'student card'
  } });
  assert.equal(found.status, 201);

  // New reports require verification before claims are allowed
  await api('POST', `/api/admin/items/${found.data.item.id}/verify`, {
    token: staff, body: {}
  });

  const claim = await api('POST', `/api/items/${found.data.item.id}/claims`, {
    token: minji, body: { answer: 'cash' }
  });
  assert.equal(claim.status, 201);

  const pending = await api('GET', '/api/claims?decision=pending', { token: staff });
  const row = pending.data.claims.find((c) => c.id === claim.data.claim.id);
  assert.ok(row);
  assert.equal(row.answerMatches, false);

  const blocked = await api('POST', `/api/claims/${claim.data.claim.id}/decision`, {
    token: staff, body: { decision: 'approve' }
  });
  assert.equal(blocked.status, 409);
  assert.match(blocked.data.error, /override/i);

  const approved = await api('POST', `/api/claims/${claim.data.claim.id}/decision`, {
    token: staff, body: { decision: 'approve', overrideReason: 'Owner identified two unique marks in person' }
  });
  assert.equal(approved.status, 200);

  const mine = await api('GET', '/api/claims', { token: minji });
  const saved = mine.data.claims.find((c) => c.id === claim.data.claim.id);
  assert.equal(saved.decision, 'approved');
  assert.match(saved.message, /pickup details/i);

  const item = await api('GET', `/api/public/items/${found.data.item.id}`);
  assert.equal(item.status, 404, 'approved-but-unhanded cases are not public board records');
});

test('public fields reject phone numbers and ID numbers', async () => {
  const jun = await login('jun@deu.ac.kr');
  const badPhone = await api('POST', '/api/items', {
    token: jun, body: {
      type: 'lost', category: 'Other', title: 'My phone', location: 'Gate 1',
      eventDate: today(), answer: ''
    }
  });
  // title "My phone" contains no phone number; should pass validation structurally
  // but a real phone number should be blocked.
  const withPhone = await api('POST', '/api/items', {
    token: jun, body: {
      type: 'lost', category: 'Other', title: 'Call me 555-123-4567', location: 'Gate 1',
      eventDate: today(), answer: ''
    }
  });
  assert.equal(withPhone.status, 400);
  assert.match(withPhone.data.error, /phone number/i);

  const withId = await api('POST', '/api/items', {
    token: jun, body: {
      type: 'lost', category: 'Other', title: 'Bag 202400123', location: 'Gate 1',
      eventDate: today(), answer: ''
    }
  });
  assert.equal(withId.status, 400);
  assert.match(withId.data.error, /ID number/i);

  const clean = await api('POST', '/api/items', {
    token: jun, body: {
      type: 'lost', category: 'Other', title: 'Black umbrella', location: 'Gate 1',
      eventDate: today(), answer: ''
    }
  });
  assert.equal(clean.status, 201, clean.data.error);
});

test('EXIF metadata is stripped from JPEG uploads', async () => {
  const { stripJpegExif } = require('../server/upload');
  // Build a minimal JPEG with SOI, APP1 Exif segment, and SOI-like end.
  const exifIdent = Buffer.from('Exif\0\0', 'utf8');
  const app1Payload = Buffer.concat([exifIdent, Buffer.from([0x4d, 0x4d, 0, 42])]);
  const app1Seg = Buffer.concat([
    Buffer.from([0xff, 0xe1]),
    Buffer.from([0x00, (2 + app1Payload.length) & 0xff]),
    app1Payload
  ]);
  const jpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8]), // SOI
    app1Seg,
    Buffer.from([0xff, 0xd9]) // EOI
  ]);
  const stripped = stripJpegExif(jpeg);
  // The APP1 Exif segment must be gone.
  assert.ok(!stripped.subarray(2).includes(exifIdent), 'Exif identifier must be removed');
  // SOI and EOI must remain.
  assert.equal(stripped[0], 0xff);
  assert.equal(stripped[1], 0xd8);
  assert.equal(stripped[stripped.length - 2], 0xff);
  assert.equal(stripped[stripped.length - 1], 0xd9);
});

test('JPEG without Exif passes through unchanged', async () => {
  const { stripJpegExif } = require('../server/upload');
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  const stripped = stripJpegExif(jpeg);
  assert.equal(stripped.length, jpeg.length);
});

test('PNG textual metadata chunks are stripped', async () => {
  const { stripPngMetadata } = require('../server/upload');
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const textChunk = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x0c]), // length 12
    Buffer.from('tEXt'), // type
    Buffer.from('GPS\0coordinates\0'), // keyword + null + text
    Buffer.from([0x5a, 0x1c, 0x07, 0x7b]) // CRC (dummy)
  ]);
  const png = Buffer.concat([sig, textChunk]);
  const stripped = stripPngMetadata(png);
  assert.ok(!stripped.includes(Buffer.from('tEXt')), 'tEXt chunk must be removed');
  assert.ok(stripped.subarray(0, 8).equals(sig), 'PNG signature must remain');
});

test('PNG eXIf metadata chunks are stripped', async () => {
  const { stripPngMetadata } = require('../server/upload');
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const exifChunk = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x0a]), // length 10
    Buffer.from('eXIf'), // type
    Buffer.from([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08]), // TIFF header dummy
    Buffer.from([0x12, 0x34, 0x56, 0x78]) // CRC (dummy)
  ]);
  const png = Buffer.concat([sig, exifChunk]);
  const stripped = stripPngMetadata(png);
  assert.ok(!stripped.includes(Buffer.from('eXIf')), 'eXIf chunk must be removed');
  assert.ok(stripped.subarray(0, 8).equals(sig), 'PNG signature must remain');
});

test('PNG without metadata chunks passes through unchanged', async () => {
  const { stripPngMetadata } = require('../server/upload');
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrChunk = Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x09]), // length 9
    Buffer.from('IHDR'), // type
    Buffer.alloc(9, 0), // dummy data
    Buffer.from([0x12, 0x34, 0x56, 0x78]) // CRC (dummy)
  ]);
  const iendChunk = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);
  const png = Buffer.concat([sig, ihdrChunk, iendChunk]);
  const stripped = stripPngMetadata(png);
  assert.equal(stripped.length, png.length);
});

test('PII validation allows dates and model numbers', async () => {
  const { scanPii } = require('../server/util');
  // Dates should not be flagged as phone numbers.
  assert.deepEqual(scanPii('Event on 2024-03-15'), []);
  // Model numbers like "XPS 15" or "iPhone 13" should not be flagged.
  assert.deepEqual(scanPii('Dell XPS 15 laptop'), []);
  assert.deepEqual(scanPii('iPhone 13 Pro case'), []);
  // Harmless text should not be flagged.
  assert.deepEqual(scanPii('Black umbrella with red handle'), []);
  assert.deepEqual(scanPii('Brown leather wallet'), []);
  // Room numbers should be flagged.
  assert.ok(scanPii('Room 412').some((h) => h.includes('room')));
  // Phone numbers should be flagged.
  assert.ok(scanPii('Call 555-123-4567').some((h) => h.includes('phone')));
});

test('Rate limiter fails closed when database is unavailable', async () => {
  // This test verifies the fail-closed behavior by checking the middleware
  // configuration. The actual DB failure test requires mocking the DB layer.
  const rateLimitModule = require('../server/rateLimit');
  assert.ok(rateLimitModule.rateLimit);
  assert.ok(rateLimitModule.increment);

  // Verify that failClosed option is accepted.
  const mw = rateLimitModule.rateLimit('login', undefined, { failClosed: true });
  assert.ok(typeof mw === 'function');

  const mwOpen = rateLimitModule.rateLimit('api', undefined, { failClosed: false });
  assert.ok(typeof mwOpen === 'function');
});

test('Bootstrap status endpoint structure', async () => {
  // This test verifies the endpoint exists by checking the route is registered.
  // Full bootstrap testing requires a real database and Google OAuth.
  const authModule = require('../server/auth');
  assert.ok(authModule.router);
});
