// The single Control Desk must stay role-scoped, auditable and secret-free.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'false';
process.env.EMAIL_DEV_MODE = 'true'; // exposes a local code; never claims email delivery
delete process.env.BREVO_API_KEY;
delete process.env.EMAIL_FROM;

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server/index.js');

let base;
let server;
const today = () => new Date().toISOString().slice(0, 10);

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

async function api(method, url, { token, body, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  let payload;
  if (body) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers: h, body: payload });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, data };
}

async function login(email) {
  const r = await api('POST', '/api/auth/login', { body: { email } });
  assert.equal(r.status, 200);
  return r.data.token;
}

test('admin controls are role-scoped and expose no secrets', async () => {
  const student = await login('jun@deu.ac.kr');
  const staff = await login('staff@deu.ac.kr');
  const admin = await login('admin@deu.ac.kr');

  assert.equal((await api('GET', '/api/admin/users', { token: student })).status, 403);
  assert.equal((await api('GET', '/api/admin/users', { token: staff })).status, 403);
  assert.equal((await api('PUT', '/api/admin/settings', { token: staff, body: { home_notice: 'x' } })).status, 403);
  assert.equal((await api('GET', '/api/admin/links', { token: staff })).status, 200);
  assert.equal((await api('GET', '/api/admin/audit', { token: staff })).status, 200);

  const users = await api('GET', '/api/admin/users', { token: admin });
  assert.equal(users.status, 200);
  assert.ok(users.data.users.some((u) => u.email === 'jun@deu.ac.kr'));
});

test('desk settings update the public page and are audited', async () => {
  const admin = await login('admin@deu.ac.kr');
  const before = await api('GET', '/api/public/settings');
  assert.match(before.data.settings.desk_location, /CONFIRM/);

  const saved = await api('PUT', '/api/admin/settings', {
    token: admin,
    body: { desk_location: 'Confirmed test desk', home_notice: 'Confirmed test notice' }
  });
  assert.equal(saved.status, 200);

  const after = await api('GET', '/api/public/settings');
  assert.equal(after.data.settings.desk_location, 'Confirmed test desk');
  assert.equal(after.data.settings.home_notice, 'Confirmed test notice');

  const audit = await api('GET', '/api/admin/audit', { token: admin });
  assert.ok(audit.data.events.some((e) => e.action === 'settings.update'));
});

test('role changes revoke old sessions and cannot target your own account', async () => {
  const admin = await login('admin@deu.ac.kr');
  const users = await api('GET', '/api/admin/users', { token: admin });
  const adminRow = users.data.users.find((u) => u.email === 'admin@deu.ac.kr');
  const studentRow = users.data.users.find((u) => u.email === 'jun@deu.ac.kr');
  const oldStudentToken = await login('jun@deu.ac.kr');

  const self = await api('POST', `/api/admin/users/${adminRow.id}/role`, {
    token: admin, body: { role: 'staff' }
  });
  assert.equal(self.status, 400);

  const changed = await api('POST', `/api/admin/users/${studentRow.id}/role`, {
    token: admin, body: { role: 'staff' }
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.data.changed, true);
  assert.equal((await api('GET', '/api/items', { token: admin })).status, 200);
  assert.equal((await api('GET', '/api/items', { token: oldStudentToken })).status, 401);
  assert.equal((await api('GET', '/api/items', { token: await login('jun@deu.ac.kr') })).status, 200);
});

test('guest links can be revoked from the desk without exposing token hashes', async () => {
  const staff = await login('staff@deu.ac.kr');
  const created = await api('POST', '/api/guest/reports', {
    headers: { 'X-Requested-With': 'FindU' },
    body: {
      type: 'lost', category: 'Keys', title: 'Test keys',
      location: 'Test block', eventDate: today(), email: 'guest@example.com'
    }
  });
  assert.equal(created.status, 201);

  const links = await api('GET', '/api/admin/links', { token: staff });
  assert.equal(links.status, 200);
  const row = links.data.links.find((l) => l.email === 'guest@example.com');
  assert.ok(row);
  const json = JSON.stringify(links.data);
  assert.ok(!json.includes('token_hash'));
  assert.ok(!json.includes('code_hash'));
  assert.ok(!json.includes(created.data.access.token));

  const revoked = await api('POST', `/api/admin/links/${row.id}/revoke`, { token: staff, body: {} });
  assert.equal(revoked.status, 200);
  const page = await api('GET', `/api/guest/access/${created.data.access.token}`);
  assert.equal(page.status, 403);

  const audit = await api('GET', '/api/admin/audit', { token: staff });
  assert.ok(audit.data.events.some((e) => e.action === 'guest_link.revoke'));
});

test('staff decisions are recorded in the audit trail', async () => {
  const staff = await login('staff@deu.ac.kr');
  const admin = await login('admin@deu.ac.kr');
  // The role-change test above moves Jun to staff, so use the remaining student here.
  const owner = await login('jun@deu.ac.kr');
  const claimant = await login('minji@deu.ac.kr');

  const found = await api('POST', '/api/items', {
    token: owner,
    body: {
      type: 'found', category: 'Other', title: 'Audit test item', location: 'Test hall',
      eventDate: today(), question: 'Test question?', answer: 'test answer'
    }
  });
  assert.equal(found.status, 201);

  // New reports require verification before claims are allowed
  await api('POST', `/api/admin/items/${found.data.item.id}/verify`, {
    token: admin, body: {}
  });

  const claim = await api('POST', `/api/items/${found.data.item.id}/claims`, {
    token: claimant, body: { answer: 'test answer' }
  });
  assert.equal(claim.status, 201);

  const approve = await api('POST', `/api/claims/${claim.data.claim.id}/decision`, {
    token: staff, body: { decision: 'approve', reason: '' }
  });
  assert.equal(approve.status, 200);

  const audit = await api('GET', '/api/admin/audit', { token: staff });
  assert.ok(audit.data.events.some((e) => e.action === 'claim.approve'));
});

test('public stats publish no figures or private fields', async () => {
  const r = await api('GET', '/api/public/stats');
  assert.equal(r.status, 200);
  assert.equal(r.data.demo, true);
  assert.equal(r.data.stats, null);

  const json = JSON.stringify(r.data);
  assert.ok(!json.includes('itemsReturned'));
  assert.ok(!json.includes('matchRate'));
  assert.ok(!json.includes('avgHoursToReturn'));
  assert.ok(!json.includes('recentReturns'));
  assert.ok(!json.includes('token_hash'));
  assert.ok(!json.includes('code_hash'));
  assert.ok(!json.includes('claimant'));
  assert.ok(!json.includes('reporter'));
});
