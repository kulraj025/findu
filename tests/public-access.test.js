// Public tunnel lockdown and server-side permission boundaries.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'false';
process.env.MOCK_SSO = 'true'; // deliberately on: request-level public guards must still hold
// Dummy non-secret values keep this test independent of local .env files.
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'test-client-id';
process.env.GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || 'test-client-secret';

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server/index.js');

let base;
let server;
const token = {};
const PUBLIC_HOST = 'findu-demo.trycloudflare.com';

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

async function req(method, url, { headers = {}, body, bearer } = {}) {
  const h = { ...headers };
  let payload;
  if (body !== undefined) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  if (bearer) h.authorization = 'Bearer ' + bearer;
  const res = await fetch(base + url, { method, headers: h, body: payload });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function localLogin(email) {
  const r = await req('POST', '/api/auth/login', { body: { email } });
  assert.equal(r.status, 200, r.data.error || 'local login failed');
  token[email] = r.data.token;
  return r;
}

test('providers hide demo sign-in on a public host but keep it locally', async () => {
  const local = await req('GET', '/api/auth/providers');
  assert.equal(local.status, 200);
  assert.equal(local.data.mock, true);
  assert.equal(local.data.google, true);

  const publicRes = await req('GET', '/api/auth/providers', {
    headers: { 'x-forwarded-host': PUBLIC_HOST }
  });
  assert.equal(publicRes.status, 200);
  assert.equal(publicRes.data.mock, false);
  assert.equal(publicRes.data.google, false, 'localhost-only Google callback must be hidden publicly');

  const spoofed = await req('GET', '/api/auth/providers', {
    headers: { 'x-forwarded-host': `localhost, ${PUBLIC_HOST}` }
  });
  assert.equal(spoofed.data.mock, false, 'a forwarded public host wins over a local-looking value');
});

test('public host cannot create a demo session or replay a local demo token', async () => {
  const publicLogin = await req('POST', '/api/auth/login', {
    headers: { 'x-forwarded-host': PUBLIC_HOST },
    body: { email: 'admin@deu.ac.kr' }
  });
  assert.equal(publicLogin.status, 501);
  assert.match(publicLogin.data.error, /disabled on public links/i);

  await localLogin('admin@deu.ac.kr');
  const replay = await req('GET', '/api/admin/users', {
    headers: { 'x-forwarded-host': PUBLIC_HOST },
    bearer: token['admin@deu.ac.kr']
  });
  assert.equal(replay.status, 401);
  assert.match(replay.data.error, /Demo sessions/i);
});

test('public stats endpoint publishes no performance figures', async () => {
  const r = await req('GET', '/api/public/stats', {
    headers: { 'x-forwarded-host': PUBLIC_HOST }
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.demo, true);
  assert.equal(r.data.stats, null);
  const raw = JSON.stringify(r.data);
  assert.doesNotMatch(raw, /itemsReturned|matchRate|avgHoursToReturn|recentReturns/);
});

test('staff and admin permissions are enforced on the server, not by hidden UI', async () => {
  await localLogin('min-ji@campus.edu');
  await localLogin('staff@campus.edu');
  await localLogin('admin@deu.ac.kr');
  const student = token['min-ji@campus.edu'];
  const staff = token['staff@campus.edu'];
  const admin = token['admin@deu.ac.kr'];

  assert.equal((await req('GET', '/api/admin/stats', { bearer: student })).status, 403);
  assert.equal((await req('GET', '/api/admin/links', { bearer: student })).status, 403);
  assert.equal((await req('GET', '/api/admin/audit', { bearer: student })).status, 403);
  assert.equal((await req('GET', '/api/admin/users', { bearer: student })).status, 403);
  assert.equal((await req('GET', '/api/admin/users', { bearer: staff })).status, 403);
  assert.equal((await req('GET', '/api/admin/settings', { bearer: staff })).status, 403);

  assert.equal((await req('GET', '/api/admin/stats', { bearer: staff })).status, 200);
  assert.equal((await req('GET', '/api/admin/links', { bearer: staff })).status, 200);
  assert.equal((await req('GET', '/api/admin/audit', { bearer: staff })).status, 200);
  assert.equal((await req('GET', '/api/admin/users', { bearer: admin })).status, 200);
  assert.equal((await req('GET', '/api/admin/settings', { bearer: admin })).status, 200);
});

test('private claim decisions and handover stay behind staff role checks', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const found = await req('POST', '/api/items', {
    bearer: token['staff@campus.edu'],
    body: {
      type: 'found', category: 'Keys', title: 'Permission boundary test keys',
      location: 'Library', eventDate: today, question: 'What colour is the lanyard?', answer: 'blue'
    }
  });
  assert.equal(found.status, 201);
  const itemId = found.data.item.id;

  // New reports require verification before claims are allowed
  await req('POST', `/api/admin/items/${itemId}/verify`, {
    bearer: token['staff@campus.edu'], body: {}
  });

  const claim = await req('POST', `/api/items/${itemId}/claims`, {
    bearer: token['min-ji@campus.edu'], body: { answer: 'blue' }
  });
  assert.equal(claim.status, 201);
  const claimId = claim.data.claim.id;

  const deniedDecision = await req('POST', `/api/claims/${claimId}/decision`, {
    bearer: token['min-ji@campus.edu'], body: { decision: 'approve' }
  });
  assert.equal(deniedDecision.status, 403);

  const staffClaims = await req('GET', '/api/claims?decision=pending', {
    bearer: token['staff@campus.edu']
  });
  assert.equal(staffClaims.status, 200);
  const staffRow = staffClaims.data.claims.find((c) => c.id === claimId);
  assert.ok(staffRow, 'authorized staff must still see the private queue');
  assert.equal(staffRow.answer, 'blue');
  assert.equal(staffRow.expectedAnswer, 'blue');

  const approved = await req('POST', `/api/claims/${claimId}/decision`, {
    bearer: token['staff@campus.edu'], body: { decision: 'approve' }
  });
  assert.equal(approved.status, 200);

  const deniedHandover = await req('POST', `/api/claims/${claimId}/handover`, {
    bearer: token['min-ji@campus.edu'], body: {}
  });
  assert.equal(deniedHandover.status, 403);

  const studentClaims = await req('GET', '/api/claims', {
    bearer: token['min-ji@campus.edu']
  });
  const row = studentClaims.data.claims.find((c) => c.id === claimId);
  assert.ok(row);
  assert.ok(!('answer' in row) && !('expectedAnswer' in row) && !('claimant' in row));
});
