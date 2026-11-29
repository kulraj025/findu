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

test('CSP allows only the two hashed inline frontend scripts', async () => {
  const r = await api('GET', '/');
  const csp = r.headers.get('content-security-policy');
  assert.ok(csp, 'a Content-Security-Policy must be present');
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  const hashes = [...csp.matchAll(/'sha256-[^']+'/g)].map((m) => m[0]);
  assert.equal(hashes.length, 2);
  assert.match(csp, /script-src 'self' 'sha256-/);
  assert.match(r.headers.get('cache-control') || '', /no-store/);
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
