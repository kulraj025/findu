// Full guest report -> claim -> staff decision -> handover -> verified return workflow
// Run against a disposable in-memory PGlite database. Never touches production.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'true'; // seeds staff@deu.ac.kr, admin@deu.ac.kr, minji@deu.ac.kr, jun@deu.ac.kr
process.env.EMAIL_DEV_MODE = 'false'; // production-like: no email delivery
process.env.CRON_SECRET = 'test-cron-secret';
process.env.MIGRATION_ENDPOINT_ENABLED = 'true';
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

async function api(method, url, { token, cookie, body, headers = {}, form } = {}) {
  const h = { ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  if (cookie) h.cookie = cookie;
  let payload;
  if (form) {
    // Do NOT set content-type manually — fetch sets the multipart boundary.
    payload = form;
  } else if (body) {
    h['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(base + url, { method, headers: h, body: payload });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, data, text, headers: res.headers };
}

async function login(email) {
  const r = await api('POST', '/api/auth/login', { body: { email } });
  assert.equal(r.status, 200, `login ${email} failed: ${JSON.stringify(r.data)}`);
  return r.data.token;
}

const guestHeaders = { 'X-Requested-With': 'FindU' };

test('Full workflow: guest report -> verify -> claim -> staff decision -> handover -> verified return', async () => {
  const staff = await login('staff@deu.ac.kr');
  const admin = await login('admin@deu.ac.kr');
  const owner = await login('jun@deu.ac.kr');
  const claimant = await login('minji@deu.ac.kr');

  // ── 1. Owner reports a found item ──
  const form = new FormData();
  form.append('type', 'found');
  form.append('category', 'Wallet or card');
  form.append('title', 'Brown leather wallet');
  form.append('location', 'Library 2F');
  form.append('eventDate', today());
  form.append('question', 'What colour is the stitching?');
  form.append('answer', 'red');
  const photoBuf = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFfSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  form.append('photo', new Blob([photoBuf], { type: 'image/png' }), 'wallet.png');

  const reported = await api('POST', '/api/items', { token: owner, form });
  assert.equal(reported.status, 201, JSON.stringify(reported.data));
  assert.equal(reported.data.item.status, 'Found');
  const itemId = reported.data.item.id;
  assert.ok(reported.data.item.photoUrl, 'photo URL should be set');

  // ── 2. Admin verifies and publishes the item ──
  const verified = await api('POST', `/api/admin/items/${itemId}/verify`, {
    token: admin, body: {}
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  assert.equal(verified.data.moderationState, 'active');

  // ── 3. Public browse shows the item ──
  const publicItems = await api('GET', '/api/public/items');
  assert.equal(publicItems.status, 200);
  assert.ok(publicItems.data.items.some((i) => i.id === itemId));
  const publicDetail = await api('GET', `/api/public/items/${itemId}`);
  assert.equal(publicDetail.status, 200);
  assert.equal(publicDetail.data.item.question, 'What colour is the stitching?');
  assert.equal(publicDetail.data.item.expectedAnswer, undefined);
  assert.equal(publicDetail.data.item.reporterId, undefined);

  // ── 4. Claimant submits a signed-in claim ──
  const claimed = await api('POST', `/api/items/${itemId}/claims`, {
    token: claimant, body: { answer: 'red' }
  });
  assert.equal(claimed.status, 201, JSON.stringify(claimed.data));
  assert.equal(claimed.data.claim.decision, 'pending');

  // ── 5. Staff reviews: answer matches, approve ──
  const pending = await api('GET', '/api/claims?decision=pending', { token: staff });
  assert.equal(pending.status, 200);
  const row = pending.data.claims.find((c) => c.id === claimed.data.claim.id);
  assert.ok(row, 'staff must see pending claim');
  assert.equal(row.answerMatches, true);

  const decided = await api('POST', `/api/claims/${claimed.data.claim.id}/decision`, {
    token: staff, body: { decision: 'approve', reason: 'Answer matches and ID verified in person' }
  });
  assert.equal(decided.status, 200, JSON.stringify(decided.data));

  // ── 6. Duplicate pending claim for same item is rejected ──
  const dupClaim = await api('POST', `/api/items/${itemId}/claims`, {
    token: claimant, body: { answer: 'red' }
  });
  assert.equal(dupClaim.status, 409, 'duplicate pending claim should be rejected');

  // ── 7. Staff records handover ──
  // Set handover policy to allow staff to finalize (for this test scenario).
  await api('PUT', '/api/admin/settings', {
    token: admin, body: { handover_policy: 'staff_can_finalize' }
  });
  const handed = await api('POST', `/api/claims/${claimed.data.claim.id}/handover`, {
    token: staff, body: {}
  });
  assert.equal(handed.status, 200, JSON.stringify(handed.data));

  // ── 8. Item is now Returned: not on active board list, but accessible via verified return ──
  const board = await api('GET', '/api/public/items');
  assert.ok(!board.data.items.some((i) => i.id === itemId), 'returned item not on active board');

  // Direct detail URL is accessible (verified by handover)
  const itemAfter = await api('GET', `/api/public/items/${itemId}`);
  assert.equal(itemAfter.status, 200, 'returned item accessible via direct verified-return URL');

  const returns = await api('GET', '/api/public/returns');
  assert.equal(returns.status, 200);
  assert.ok(returns.data.items.some((r) => r.id === itemId), 'returned item should appear in verified returns');
  const returnedRow = returns.data.items.find((r) => r.id === itemId);
  assert.equal(returnedRow.status, 'Returned');
  assert.equal(returnedRow.verifiedByHandover, true);
  assert.ok(returnedRow.handoverAt);

  // ── 9. Audit trail records everything ──
  const audit = await api('GET', '/api/admin/audit', { token: admin });
  assert.equal(audit.status, 200);
  const actions = audit.data.events.map((e) => e.action);
  assert.ok(actions.includes('claim.approve'), 'approve should be audited');
  assert.ok(actions.includes('claim.handover'), 'handover should be audited');
});

test('Admin handover workflow: admin_approval_required policy, approve/reject/reverse', async () => {
  const admin = await login('admin@deu.ac.kr');
  const staff = await login('staff@deu.ac.kr');
  const owner = await login('jun@deu.ac.kr');
  const claimant = await login('minji@deu.ac.kr');

  // ── 1. Set policy to require admin approval for handovers ──
  await api('PUT', '/api/admin/settings', {
    token: admin, body: { handover_policy: 'admin_approval_required' }
  });

  // ── 2. Owner reports a found item ──
  const form = new FormData();
  form.append('type', 'found');
  form.append('category', 'Keys');
  form.append('title', 'Admin handover test keys');
  form.append('location', 'Library');
  form.append('eventDate', today());
  form.append('question', 'What colour?');
  form.append('answer', 'blue');
  const reported = await api('POST', '/api/items', { token: owner, form });
  assert.equal(reported.status, 201, JSON.stringify(reported.data));
  const itemId = reported.data.item.id;

  // ── 3. Admin verifies and publishes the item ──
  const verified = await api('POST', `/api/admin/items/${itemId}/verify`, {
    token: admin, body: {}
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  assert.equal(verified.data.moderationState, 'active');

  // ── 4. Claimant submits a claim ──
  const claimed = await api('POST', `/api/items/${itemId}/claims`, {
    token: claimant, body: { answer: 'blue' }
  });
  assert.equal(claimed.status, 201, JSON.stringify(claimed.data));
  const claimId = claimed.data.claim.id;

  // ── 5. Admin approves the claim ──
  const decided = await api('POST', `/api/claims/${claimId}/decision`, {
    token: admin, body: { decision: 'approve' }
  });
  assert.equal(decided.status, 200, JSON.stringify(decided.data));

  // ── 6. Item is Claimed, not yet Returned ──
  const itemBefore = await api('GET', `/api/items/${itemId}`, { token: admin });
  assert.equal(itemBefore.data.item.status, 'Claimed');

  // ── 7. Staff records a handover (pending admin approval) ──
  const handed = await api('POST', `/api/claims/${claimId}/handover`, {
    token: staff, body: {}
  });
  assert.equal(handed.status, 200, JSON.stringify(handed.data));
  assert.equal(handed.data.handoverStatus, 'pending');

  // ── 8. Item is still Claimed (not Returned until admin approves) ──
  const itemStillClaimed = await api('GET', `/api/items/${itemId}`, { token: admin });
  assert.equal(itemStillClaimed.data.item.status, 'Claimed');

  // ── 9. Admin can list handovers via GET /api/handovers ──
  const list = await api('GET', '/api/admin/handovers?status=all', { token: admin });
  assert.equal(list.status, 200, JSON.stringify(list.data));
  const handoverRow = list.data.handovers.find((h) => h.claim_id === claimId);
  assert.ok(handoverRow, 'handover should appear in admin list');
  assert.equal(handoverRow.status, 'pending');
  assert.equal(handoverRow.item_id, itemId);

  // ── 10. Student cannot access admin handover list ──
  const denied = await api('GET', '/api/handovers?status=all', { token: claimant });
  assert.ok(denied.status >= 400 && denied.status < 500, 'student must be denied admin handover list (got ' + denied.status + ')');

  // ── 11. Admin approves the pending handover ──
  const approved = await api('POST', `/api/admin/handovers/${handoverRow.id}/approve`, {
    token: admin, body: { reason: 'Verified in person' }
  });
  assert.equal(approved.status, 200, JSON.stringify(approved.data));
  assert.equal(approved.data.status, 'approved');

  // ── 12. Item is now Returned ──
  const itemAfter = await api('GET', `/api/items/${itemId}`, { token: admin });
  assert.equal(itemAfter.data.item.status, 'Returned');

  // ── 13. Duplicate approval rejected ──
  const dupApprove = await api('POST', `/api/admin/handovers/${handoverRow.id}/approve`, {
    token: admin, body: { reason: 'again' }
  });
  assert.equal(dupApprove.status, 400, 'approving already-approved handover should fail');

  // ── 14. Admin can reverse the approved handover ──
  const reversed = await api('POST', `/api/admin/handovers/${handoverRow.id}/reverse`, {
    token: admin, body: { reason: 'Error in recording' }
  });
  assert.equal(reversed.status, 200, JSON.stringify(reversed.data));

  // ── 15. Item is back to Found after reversal ──
  const itemReversed = await api('GET', `/api/items/${itemId}`, { token: admin });
  assert.equal(itemReversed.data.item.status, 'Found');

  // ── 16. Audit trail records handover actions ──
  const audit = await api('GET', '/api/admin/audit', { token: admin });
  assert.equal(audit.status, 200);
  const actions = audit.data.events.map((e) => e.action);
  assert.ok(actions.includes('handover.request'), 'handover request should be audited');
  assert.ok(actions.includes('handover.approve'), 'handover approve should be audited');
  assert.ok(actions.includes('handover.reverse'), 'handover reverse should be audited');

  // ── 17. Public returns should NOT include the reversed item ──
  const returns = await api('GET', '/api/public/returns');
  assert.equal(returns.status, 200);
  assert.ok(!returns.data.items.some((r) => r.id === itemId), 'reversed item should not appear in verified returns');
});

test('Guest report works without email, private link is revocable', async () => {
  const r = await api('POST', '/api/guest/reports', {
    headers: guestHeaders, body: {
      type: 'lost', category: 'Keys', title: 'Guest report keys',
      location: 'Building 3', eventDate: today(), email: 'guest@example.com'
    }
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.access.emailSent, false);
  assert.equal(r.data.access.delivery, 'not_configured');
  assert.equal(r.data.access.verificationMethod, 'none');
  assert.match(r.data.access.token, /^[A-Za-z0-9_-]{43}$/);

  const page = await api('GET', `/api/guest/access/${r.data.access.token}`);
  assert.equal(page.status, 200);
  assert.equal(page.data.emailVerified, false);

  // Cannot verify without email configured
  const verify = await api('POST', `/api/guest/access/${r.data.access.token}/verify`, {
    headers: guestHeaders, body: { code: '000000' }
  });
  assert.equal(verify.status, 400);

  const revoked = await api('POST', `/api/guest/access/${r.data.access.token}/revoke`, {
    headers: guestHeaders
  });
  assert.equal(revoked.status, 200);
  const dead = await api('GET', `/api/guest/access/${r.data.access.token}`);
  assert.equal(dead.status, 403);
});

test('Permission matrix: guest/student/staff/admin', async () => {
  const student = await login('min-ji@campus.edu');
  const staff = await login('staff@campus.edu');
  const admin = await login('admin@deu.ac.kr');

  // Guest (no token)
  assert.equal((await api('GET', '/api/items')).status, 401);
  assert.equal((await api('POST', '/api/items', { body: {} })).status, 401);

  // Student cannot access admin-only
  assert.equal((await api('GET', '/api/admin/users', { token: student })).status, 403);
  assert.equal((await api('PUT', '/api/admin/settings', { token: student, body: { home_notice: 'x' } })).status, 403);

  // Staff cannot manage users/settings
  assert.equal((await api('GET', '/api/admin/users', { token: staff })).status, 403);
  assert.equal((await api('PUT', '/api/admin/settings', { token: staff, body: { home_notice: 'x' } })).status, 403);

  // Admin can
  const users = await api('GET', '/api/admin/users', { token: admin });
  assert.equal(users.status, 200);
  const settings = await api('GET', '/api/admin/settings', { token: admin });
  assert.equal(settings.status, 200);

  // Staff can see claims and links
  const claims = await api('GET', '/api/claims', { token: staff });
  assert.equal(claims.status, 200);
  const links = await api('GET', '/api/admin/links', { token: staff });
  assert.equal(links.status, 200);
});

test('Logout clears private state and revokes session', async () => {
  const staff = await login('staff@deu.ac.kr');
  const me = await api('GET', '/api/auth/me', { token: staff });
  assert.equal(me.status, 200);

  const loggedOut = await api('POST', '/api/auth/logout', { token: staff });
  assert.equal(loggedOut.status, 200);

  const after = await api('GET', '/api/auth/me', { token: staff });
  assert.equal(after.status, 401);
});

test('PII is rejected in public fields', async () => {
  const owner = await login('jun@deu.ac.kr');
  const withPhone = await api('POST', '/api/items', {
    token: owner, body: {
      type: 'lost', category: 'Other', title: 'Call me 555-123-4567',
      location: 'Gate 1', eventDate: today(), answer: ''
    }
  });
  assert.equal(withPhone.status, 400);
  assert.match(withPhone.data.error, /phone number/i);

  const withId = await api('POST', '/api/items', {
    token: owner, body: {
      type: 'lost', category: 'Other', title: 'Bag 202400123',
      location: 'Gate 1', eventDate: today(), answer: ''
    }
  });
  assert.equal(withId.status, 400);
  assert.match(withId.data.error, /ID number/i);
});
