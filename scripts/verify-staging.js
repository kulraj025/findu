// End-to-end staging verifier. Use a DISPOSABLE database and Blob store only.
// Local simulation:
//   VERIFY_MODE=local VERIFY_URL=http://127.0.0.1:3102 node scripts/verify-staging.js
// Deployed staging:
//   VERIFY_URL=https://findu-staging.vercel.app DATABASE_URL=<staging postgres> \
//   JWT_SECRET=<same as Vercel> node scripts/verify-staging.js
// This script never points at a production database or modifies the local DB.
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

const url = process.env.VERIFY_URL;
if (!url) {
  console.error('VERIFY_URL is required');
  process.exit(1);
}
const mode = process.env.VERIFY_MODE || (new URL(url).hostname === '127.0.0.1' || new URL(url).hostname === 'localhost' ? 'local' : 'deployed');
// Vercel Authentication protects Preview URLs. Pass the Preview bypass token
// locally as VERIFY_BYPASS_SECRET; it is sent as a request header only and is
// never stored in source, GitHub or the deployment environment.
const bypassSecret = process.env.VERIFY_BYPASS_SECRET;

async function api(method, path, { token, body, form, headers = {} } = {}) {
  const h = { ...headers };
  if (bypassSecret) h['x-vercel-protection-bypass'] = bypassSecret;
  if (token) h.authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(url + path, { method, headers: h, body: payload });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { text }; }
  return { status: res.status, data };
}

async function tokensFor() {
  if (mode === 'local') {
    const login = async (email) => {
      const r = await api('POST', '/api/auth/login', { body: { email }, headers: { 'x-requested-with': 'FindU' } });
      assert.equal(r.status, 200, `local login failed for ${email}: ${JSON.stringify(r.data)}`);
      return r.data.token;
    };
    return {
      student: await login('jun@deu.ac.kr'),
      staff: await login('staff@deu.ac.kr'),
      admin: await login('admin@deu.ac.kr')
    };
  }

  // Deployed instances reject mock sign-in. Mint bearer sessions directly from
  // the disposable staging database with the same secret the deployment uses.
  if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
    throw new Error('Deployed verification requires DATABASE_URL and JWT_SECRET');
  }
  const { Client } = require('pg');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DB_SSL === 'false' ? undefined : { rejectUnauthorized: false }
  });
  await client.connect();
  const identities = [
    ['student', 'verify-student@campus.edu', 'Verify Student', 'student'],
    ['staff', 'verify-staff@campus.edu', 'Verify Staff', 'staff'],
    ['admin', 'verify-admin@campus.edu', 'Verify Admin', 'admin']
  ];
  const tokens = {};
  for (const [key, email, name, role] of identities) {
    await client.query(
      `INSERT INTO users (email, name, role, sso_id) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role, name = EXCLUDED.name`,
      [email, name, role, `verify-${key}`]
    );
    const { rows } = await client.query('SELECT id, session_version FROM users WHERE email = $1', [email]);
    tokens[key] = jwt.sign(
      { sub: rows[0].id, ver: rows[0].session_version, am: 'google' },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );
  }
  await client.end();
  return tokens;
}

const results = [];

(async () => {
  const ok = (step) => {
    results.push(step);
    console.log(`✓ ${step}`);
  };
  const tokens = await tokensFor();
  const guestHeaders = { 'x-requested-with': 'FindU' };
  const today = new Date().toISOString().slice(0, 10);
  const tag = `staging-${Date.now()}`;

  // 1. Guest report with an image.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const reportForm = new FormData();
  for (const [k, v] of Object.entries({
    type: 'lost', category: 'Other', title: `${tag} blue umbrella`,
    location: 'Library', eventDate: today, email: ''
  })) reportForm.append(k, v);
  reportForm.append('photo', new Blob([png], { type: 'image/png' }), 'photo.png');
  const report = await api('POST', '/api/guest/reports', { form: reportForm, headers: guestHeaders });
  assert.equal(report.status, 201, JSON.stringify(report.data));
  ok('guest report created with image');

  // 2. Public search/match to the guest report.
  const search = await api('GET', `/api/public/items?q=${encodeURIComponent(tag)}`);
  assert.equal(search.status, 200);
  assert.ok(search.data.items.some((i) => i.id === report.data.item.id));
  ok('public search finds guest report');

  // 3. Image survives repeated reads (new function instance in real Vercel staging).
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const detail = await api('GET', `/api/public/items/${report.data.item.id}`);
    assert.equal(detail.status, 200);
    const photo = detail.data.item.photoUrl;
    assert.ok(photo, 'photo URL missing from public detail');
    // Data URLs (local simulation) cannot take a query string; blob URLs are
    // requested with no-cache so the object store, not an edge cache, is tested.
    const image = photo.startsWith('data:')
      ? await fetch(photo)
      : await fetch(photo, { headers: { 'cache-control': 'no-cache' } });
    assert.equal(image.status, 200, `photo unreadable on attempt ${attempt + 1}`);
  }
  ok('image URL remained readable on repeated cold-read simulation');

  // 4. Staff posts the matching found item.
  const found = await api('POST', '/api/items', { token: tokens.staff, body: {
    type: 'found', category: 'Other', title: `${tag} blue umbrella found`,
    location: 'Library', eventDate: today, question: 'What colour is it?', answer: 'blue'
  }, headers: guestHeaders });
  assert.equal(found.status, 201, JSON.stringify(found.data));
  ok('staff found report created');

  // 5. Guest claim, then email control verified by the private link.
  const claimStart = await api('POST', '/api/guest/claims', { headers: guestHeaders, body: {
    itemId: found.data.item.id, name: 'Verify Claimant', email: `claim-${tag}@campus.edu`, answer: 'blue'
  } });
  assert.equal(claimStart.status, 201, JSON.stringify(claimStart.data));
  const access = claimStart.data.access;
  const verified = await api('POST', `/api/guest/access/${access.token}/verify`, {
    headers: guestHeaders, body: { viaLink: true }
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.data));
  ok('guest claim created and email control confirmed');

  // 6. Staff review, approval and recorded handover.
  const queue = await api('GET', '/api/claims?decision=pending', { token: tokens.staff });
  assert.equal(queue.status, 200);
  const claim = queue.data.claims.find((c) => c.itemId === found.data.item.id);
  assert.ok(claim, 'verified claim missing from staff queue');
  assert.equal(claim.claimVerified, true);
  assert.equal((await api('POST', `/api/claims/${claim.id}/decision`, {
    token: tokens.staff, body: { decision: 'approve' }, headers: guestHeaders
  })).status, 200);
  assert.equal((await api('POST', `/api/claims/${claim.id}/handover`, {
    token: tokens.staff, body: {}, headers: guestHeaders
  })).status, 200);
  ok('staff approval and handover recorded');

  // 7. Verified return is published; answer/claimant are not.
  const returns = await api('GET', '/api/public/returns');
  const published = returns.data.items.find((i) => i.id === found.data.item.id);
  assert.ok(published, 'handover-backed return missing from public feed');
  assert.ok(!JSON.stringify(published).includes('claimant'));
  assert.ok(!JSON.stringify(published).includes('answer'));
  assert.equal((await api('GET', `/api/public/items/${found.data.item.id}`)).status, 200);
  ok('verified return published without private fields');

  // 8. Role denial and admin boundary.
  assert.equal((await api('GET', '/api/items')).status, 401);
  assert.equal((await api('GET', '/api/admin/users', { token: tokens.student })).status, 403);
  assert.equal((await api('GET', '/api/admin/settings', { token: tokens.staff })).status, 403);
  assert.equal((await api('GET', '/api/admin/users', { token: tokens.admin })).status, 200);
  ok('guest, student and staff denials enforced by server');

  // 9. Logout revokes the staff session immediately.
  const logout = await api('POST', '/api/auth/logout', { token: tokens.staff, body: {}, headers: guestHeaders });
  assert.equal(logout.status, 200);
  assert.equal((await api('GET', '/api/admin/links', { token: tokens.staff })).status, 401);
  ok('logout revoked staff bearer session');

  console.log(JSON.stringify({ mode, url, passed: results.length, results }, null, 2));
})().catch((err) => {
  console.error('STAGING VERIFICATION FAILED:', err.message);
  console.error(err.stack);
  console.error(`Completed steps: ${results.length}`);
  process.exit(1);
});
