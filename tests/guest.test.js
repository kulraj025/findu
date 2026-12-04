// Guest access, privacy and cookie-session security checks.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'false';
process.env.EMAIL_DEV_MODE = 'true'; // local-only: exposes a code instead of pretending to send email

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
  const cookies = r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')];
  const session = cookies.find((c) => c && c.startsWith('findu_session='));
  return { token: r.data.token, cookie: session ? session.split(';')[0] : null };
}

const guestHeaders = { 'X-Requested-With': 'FindU' };

test('public browsing hides reporter, contact and proof answers', async () => {
  const jun = await login('jun@deu.ac.kr');
  const admin = await login('admin@deu.ac.kr');
  const posted = await api('POST', '/api/items', { token: jun.token, body: {
    type: 'found', category: 'Electronics', title: 'Blue notebook', location: 'Library 2F',
    eventDate: today(), question: 'What colour is the cover?', answer: 'secretblue'
  } });
  assert.equal(posted.status, 201);

  // New reports require verification before public visibility
  await api('POST', `/api/admin/items/${posted.data.item.id}/verify`, {
    token: admin.token, body: {}
  });

  const list = await api('GET', '/api/public/items');
  assert.equal(list.status, 200);
  assert.equal(list.data.items.length, 1);

  const detail = await api('GET', '/api/public/items/' + posted.data.item.id);
  assert.equal(detail.status, 200);
  const json = JSON.stringify(detail.data);
  assert.ok(!json.includes('secretblue'));
  assert.equal(detail.data.item.reporter, undefined);
  assert.equal(detail.data.item.expectedAnswer, undefined);
  assert.equal(detail.data.item.reporterId, undefined);
  assert.equal(detail.data.item.question, 'What colour is the cover?');

  const unauthenticatedPrivate = await api('GET', '/api/items');
  assert.equal(unauthenticatedPrivate.status, 401);
});

test('guest report uses a high-entropy revocable link and verifies email control', async () => {
  const r = await api('POST', '/api/guest/reports', { headers: guestHeaders, body: {
    type: 'lost', category: 'Keys', title: 'Keys with blue tag', location: 'Building 3',
    eventDate: today(), email: 'guest@example.com'
  } });
  assert.equal(r.status, 201);
  const access = r.data.access;
  assert.equal(access.token.length, 43);
  assert.ok(access.link.includes(access.token));
  assert.equal(access.emailSent, false); // dev mode never pretends an email was sent
  assert.equal(access.delivery, 'dev');
  assert.match(access.devCode, /^\d{6}$/);

  const page = await api('GET', '/api/guest/access/' + access.token);
  assert.equal(page.status, 200);
  assert.equal(page.data.purpose, 'report');
  assert.equal(page.data.emailVerified, false);
  assert.equal(page.data.updatesEnabled, false);
  assert.equal(page.data.item.title, 'Keys with blue tag');

  // The emailed/copied link must survive a direct open or refresh.
  const html = await api('GET', '/guest/' + access.token + '?verify=1');
  assert.equal(html.status, 200);
  assert.match(html.text, /<main id="main"/);
  assert.match(html.headers.get('cache-control') || '', /no-store/);

  const badCode = await api('POST', '/api/guest/access/' + access.token + '/verify', {
    headers: guestHeaders, body: { code: '000000'.slice(0, 6) === access.devCode ? '111111' : '000000' }
  });
  assert.equal(badCode.status, 400);

  const ok = await api('POST', '/api/guest/access/' + access.token + '/verify', {
    headers: guestHeaders, body: { code: access.devCode }
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.emailVerified, true);
  assert.equal(ok.data.updatesEnabled, true);

  const revoked = await api('POST', '/api/guest/access/' + access.token + '/revoke', { headers: guestHeaders });
  assert.equal(revoked.status, 200);
  assert.equal((await api('GET', '/api/guest/access/' + access.token)).status, 403);
});

test('a confirmation code can be resent without exposing verification state publicly', async () => {
  const created = await api('POST', '/api/guest/reports', { headers: guestHeaders, body: {
    type: 'lost', category: 'Wallet or card', title: 'Student card', location: 'Cafeteria',
    eventDate: today(), email: 'resend@example.com'
  } });
  assert.equal(created.status, 201);
  const token = created.data.access.token;
  const firstCode = created.data.access.devCode;

  const resent = await api('POST', '/api/guest/access/' + token + '/resend', { headers: guestHeaders });
  assert.equal(resent.status, 200);
  assert.match(resent.data.devCode, /^\d{6}$/);
  assert.equal(resent.data.emailVerified, false);
  assert.equal(resent.data.updatesEnabled, false);
  assert.notEqual(resent.data.devCode, firstCode);

  const stale = await api('POST', '/api/guest/access/' + token + '/verify', {
    headers: guestHeaders, body: { code: firstCode }
  });
  assert.equal(stale.status, 400);
  const fresh = await api('POST', '/api/guest/access/' + token + '/verify', {
    headers: guestHeaders, body: { code: resent.data.devCode }
  });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.data.emailVerified, true);
  assert.equal(fresh.data.devCode, undefined);
});

test('guest claim is hidden from staff until email is confirmed', async () => {
  const staff = await login('staff@deu.ac.kr');
  const jun = await login('jun@deu.ac.kr');
  const found = await api('POST', '/api/items', { token: jun.token, body: {
    type: 'found', category: 'Bag', title: 'Grey backpack', location: 'Bus stop',
    eventDate: today(), question: 'What sticker is on it?', answer: 'cat'
  } });
  assert.equal(found.status, 201);

  const claim = await api('POST', '/api/guest/claims', { headers: guestHeaders, body: {
    itemId: found.data.item.id, name: 'A Guest', email: 'owner@example.com', answer: 'cat'
  } });
  assert.equal(claim.status, 201);
  const access = claim.data.access;

  const before = await api('GET', '/api/claims?decision=pending', { token: staff.token });
  assert.equal(before.data.claims.length, 0);

  const ok = await api('POST', '/api/guest/access/' + access.token + '/verify', {
    headers: guestHeaders, body: { code: access.devCode }
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.claim.status, 'pending');

  const after = await api('GET', '/api/claims?decision=pending', { token: staff.token });
  assert.equal(after.data.claims.length, 1);
  assert.equal(after.data.claims[0].claimVerified, true);
  assert.equal(after.data.claims[0].claimant.email, 'owner@example.com');
  assert.equal(after.data.claims[0].answerMatches, true);

  const decision = await api('POST', `/api/claims/${ok.data.updates[0].itemId}/decision`, {
    token: staff.token, body: { decision: 'approve' }
  });
  assert.equal(decision.status, 404); // guard: claim id is not the item id

  const claimId = (await api('GET', '/api/claims?decision=pending', { token: staff.token })).data.claims[0].id;
  assert.equal((await api('POST', `/api/claims/${claimId}/decision`, { token: staff.token, body: { decision: 'approve' } })).status, 200);
  const final = await api('GET', '/api/guest/access/' + access.token);
  assert.equal(final.data.claim.status, 'approved');

  // Revoking the private link stops updates, but must not erase a decided claim.
  const revoked = await api('POST', '/api/guest/access/' + access.token + '/revoke', { headers: guestHeaders });
  assert.equal(revoked.status, 200);
  const stillVisible = await api('GET', '/api/claims?decision=approved', { token: staff.token });
  assert.equal(stillVisible.data.claims.length, 1);
  assert.equal(stillVisible.data.claims[0].id, claimId);
});

test('verification codes are throttled and expire after repeated bad tries', async () => {
  const r = await api('POST', '/api/guest/reports', { headers: guestHeaders, body: {
    type: 'lost', category: 'Other', title: 'Throttled test item', location: 'Gate',
    eventDate: today(), email: 'throttle@example.com'
  } });
  assert.equal(r.status, 201);
  const access = r.data.access;
  const wrong = access.devCode === '000000' ? '111111' : '000000';

  for (let i = 0; i < 4; i += 1) {
    const bad = await api('POST', '/api/guest/access/' + access.token + '/verify', {
      headers: guestHeaders, body: { code: wrong }
    });
    assert.equal(bad.status, 400);
  }
  const locked = await api('POST', '/api/guest/access/' + access.token + '/verify', {
    headers: guestHeaders, body: { code: wrong }
  });
  assert.equal(locked.status, 429);

  const correct = await api('POST', '/api/guest/access/' + access.token + '/verify', {
    headers: guestHeaders, body: { code: access.devCode }
  });
  assert.equal(correct.status, 400); // code was cleared when the limit was hit
});

test('cookie sessions require a custom header and logout revokes old tokens', async () => {
  const staff = await login('staff@deu.ac.kr');
  assert.ok(staff.cookie);

  const noHeader = await api('POST', '/api/items', { cookie: staff.cookie, body: {
    type: 'lost', category: 'Other', title: 'No header item', location: 'Gate', eventDate: today()
  } });
  assert.equal(noHeader.status, 403);

  const withHeader = await api('POST', '/api/items', { cookie: staff.cookie, headers: guestHeaders, body: {
    type: 'lost', category: 'Other', title: 'Header item', location: 'Gate', eventDate: today()
  } });
  assert.equal(withHeader.status, 201);

  assert.equal((await api('GET', '/api/auth/me', { cookie: staff.cookie })).status, 200);
  assert.equal((await api('POST', '/api/auth/logout', { cookie: staff.cookie, headers: guestHeaders })).status, 200);
  assert.equal((await api('GET', '/api/auth/me', { cookie: staff.cookie })).status, 401);
});
