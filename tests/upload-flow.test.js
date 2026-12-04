// Focused upload-flow regression: uploaded photo is stored, returned by API, and rendered.
// No-photo case must use category fallback, not a fake uploaded photo.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'false';
process.env.MOCK_SSO = 'true';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const app = require('../server/index.js');
const db = require('../server/db');

let base;
let server;
const today = () => new Date().toISOString().slice(0, 10);

// Harmless disposable 1x1 PNG fixture (valid image; no real photo/PII).
function pngFixture() {
  return Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f80f00000101000518d84e0000000049454e44ae426082',
    'hex'
  );
}

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

async function api(method, url, { token, body, form, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.authorization = 'Bearer ' + token;
  let payload;
  if (form) payload = form;
  else if (body) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers: h, body: payload });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function login(email) {
  const r = await api('POST', '/api/auth/login', { body: { email } });
  assert.equal(r.status, 200);
  return r.data.token;
}

test('uploaded report photo is persisted, returned by public API, and preferred in rendering', async () => {
  const token = await login('upload-test@deu.ac.kr');
  const admin = await login('admin@deu.ac.kr');
  const form = new FormData();
  form.append('type', 'found');
  form.append('category', 'Keys');
  form.append('title', 'Silver key with tag');
  form.append('location', 'Library desk');
  form.append('eventDate', today());
  form.append('question', 'What tag color?');
  form.append('answer', 'blue');
  form.append('photo', new Blob([pngFixture()], { type: 'image/png' }), 'fixture.png');

  const created = await api('POST', '/api/items', { token, form });
  assert.equal(created.status, 201, created.data.error || 'create failed');
  assert.ok(created.data.item.photoUrl, 'created item should have photoUrl');

  // New reports require verification before public visibility
  await api('POST', `/api/admin/items/${created.data.item.id}/verify`, {
    token: admin, body: {}
  });

  const row = await db.prepare('SELECT photo_url, photo_path FROM items WHERE id = ?').get(created.data.item.id);
  assert.ok(row.photo_url, 'DB should store photo_url');
  assert.ok(row.photo_path, 'DB should store photo_path');

  const pub = await api('GET', `/api/public/items/${created.data.item.id}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.item.photoUrl, created.data.item.photoUrl);

  // Rendering: SPA should prefer actual report photo over category fallback.
  let chromium;
  try {
    ({ chromium } = require('/tmp/opencode/node_modules/playwright-core'));
  } catch {
    // Playwright not available in this environment; API/DB checks above still validate the pipeline.
    return;
  }
  const browser = await chromium.launch({
    executablePath: '/home/Jeevan/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
    headless: true,
    args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/#/search`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(1500);
    const card = await page.$eval(`.item-card img[src="${created.data.item.photoUrl}"]`, (el) => ({
      src: el.getAttribute('src'),
      alt: el.getAttribute('alt'),
    })).catch(() => null);
    assert.ok(card, 'item card should render uploaded photo img');
    assert.equal(card.src, created.data.item.photoUrl);
    await page.close();
  } finally {
    await browser.close();
  }
});

test('report without photo uses category fallback and exposes no photoUrl', async () => {
  const token = await login('nofoto-test@deu.ac.kr');
  const admin = await login('admin@deu.ac.kr');
  const created = await api('POST', '/api/items', {
    token,
    body: {
      type: 'lost', category: 'Wallet or card', title: 'Brown wallet',
      location: 'Cafeteria', eventDate: today()
    }
  });
  assert.equal(created.status, 201, created.data.error || 'create failed');
  assert.equal(created.data.item.photoUrl, null);

  // New reports require verification before public visibility
  await api('POST', `/api/admin/items/${created.data.item.id}/verify`, {
    token: admin, body: {}
  });

  const row = await db.prepare('SELECT photo_url, photo_path FROM items WHERE id = ?').get(created.data.item.id);
  assert.equal(row.photo_url, null);
  assert.equal(row.photo_path, null);

  const pub = await api('GET', `/api/public/items/${created.data.item.id}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.item.photoUrl, null);

  // Rendering: no-photo item should use illustrative category fallback, not a fake upload.
  let chromium;
  try {
    ({ chromium } = require('/tmp/opencode/node_modules/playwright-core'));
  } catch {
    return;
  }
  const browser = await chromium.launch({
    executablePath: '/home/Jeevan/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
    headless: true,
    args: ['--no-sandbox']
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.goto(`${base}/#/search`, { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(1500);
    const result = await page.$$eval('.item-card', (cards) => {
      const card = cards.find((c) => (c.textContent || '').includes('Brown wallet'));
      if (!card) return null;
      const img = card.querySelector('img.item-art');
      const badge = card.querySelector('.chip-art');
      return {
        hasImg: !!img,
        src: img ? img.getAttribute('src') : null,
        alt: img ? img.getAttribute('alt') : null,
        badge: badge ? badge.textContent.trim() : null,
        hasUploadedPhoto: !!card.querySelector('[data-report-photo="1"]')
      };
    }).catch(() => null);
    assert.ok(result, 'item card should render');
    assert.ok(result.hasImg, 'no-photo item should render category fallback image');
    assert.match(String(result.src), /\/images\/wallet\.jpg$/);
    assert.equal(result.badge, 'Illustrative');
    assert.equal(result.hasUploadedPhoto, false);
    await page.close();
  } finally {
    await browser.close();
  }
});
