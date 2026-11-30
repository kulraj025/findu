// The strict build prompt requires a complete, clearly marked sample board.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'true';
delete process.env.BREVO_API_KEY;
delete process.env.EMAIL_FROM;

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server/index.js');
const db = require('../server/db');

let base;
let server;

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

async function api(method, url) {
  const res = await fetch(base + url, { method });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

test('public board contains only active Lost and Found listings', async () => {
  const r = await api('GET', '/api/public/items');
  assert.equal(r.status, 200);
  const items = r.data.items;
  assert.ok(items.length >= 6);

  const titles = items.map((i) => i.title);
  for (const title of ['Keys with blue lanyard', 'Student ID card', 'Steel water bottle']) {
    assert.ok(titles.includes(title), `missing seeded item: ${title}`);
  }

  const types = new Set(items.map((i) => i.type));
  assert.ok(types.has('lost') && types.has('found'));

  const locations = new Set(items.map((i) => i.location));
  for (const place of ['Library', 'Student Center', 'Gym', 'Building 3', 'Lecture halls']) {
    assert.ok(locations.has(place), `missing seeded location: ${place}`);
  }

  const statuses = new Set(items.map((i) => i.status));
  assert.deepEqual([...statuses].sort(), ['Found', 'Lost']);
  assert.ok(items.some((i) => Array.isArray(i.matchReasons) && i.matchReasons.length),
    'one seed item must carry a Possible match hint');

  const today = new Date();
  for (const item of items) {
    const stamp = new Date(item.eventDate + 'T00:00:00Z');
    assert.ok(Number.isFinite(stamp.getTime()), `bad date on ${item.title}`);
    const days = (today - stamp) / 86400000;
    assert.ok(days >= 0 && days <= 10, `date outside last 10 days: ${item.title}`);
    assert.ok(!('answer' in item) && !('email' in item) && !('reporter' in item),
      `private field leaked on ${item.title}`);
  }
});

test('verified returns are separate and require a recorded handover', async () => {
  const r = await api('GET', '/api/public/returns');
  assert.equal(r.status, 200);
  const rows = r.data.items;
  assert.ok(rows.length >= 2);
  for (const row of rows) {
    assert.equal(row.status, 'Returned');
    assert.equal(row.verifiedByHandover, true);
    assert.ok(row.handoverAt);
    assert.ok(!('answer' in row) && !('claimant' in row) && !('staff' in row));
    assert.equal((await api('GET', `/api/public/items/${row.id}`)).status, 200);
  }
  const board = await api('GET', '/api/public/items');
  assert.ok(board.data.items.every((i) => i.status !== 'Returned'));
});

test('a Returned label without a handover row stays hidden everywhere public', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const info = await db.run(
    `INSERT INTO items
       (type, category, title, location, event_date, status, is_guest, is_demo,
        question, answer, created_at, updated_at)
     VALUES ('found', 'Other', 'Unverified return hidden test', 'Library', ?, 'Returned', 0, 1,
             'Test question?', 'privateanswer', now(), now())`,
    today
  );
  const id = Number(info.lastInsertRowid);

  const board = await api('GET', '/api/public/items');
  assert.ok(!board.data.items.some((i) => i.id === id));
  const returns = await api('GET', '/api/public/returns');
  assert.ok(!returns.data.items.some((i) => i.id === id));
  const detail = await api('GET', `/api/public/items/${id}`);
  assert.equal(detail.status, 404);
});

test('public statistics endpoint refuses to publish demo-derived figures', async () => {
  const r = await api('GET', '/api/public/stats');
  assert.equal(r.status, 200);
  assert.equal(r.data.demo, true);
  assert.equal(r.data.stats, null);
  assert.match(r.data.notice, /does not publish service-performance figures/);
  assert.doesNotMatch(JSON.stringify(r.data), /itemsReturned|matchRate|avgHoursToReturn|recentReturns/);
});
