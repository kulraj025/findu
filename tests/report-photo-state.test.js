// Report wizard photo state regressions.
// Disposable local server only; no production data.
process.env.NODE_ENV = 'test';
process.env.DB_PATH = ':memory:';
process.env.SEED_DEMO = 'false';
process.env.MOCK_SSO = 'true';
process.env.EMAIL_DEV_MODE = 'false';
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_FROM;

const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server/index.js');
const db = require('../server/db');

let base;
let server;
const today = () => new Date().toISOString().slice(0, 10);

function pngFixture() {
  return Buffer.from(
    '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f80f00000101000518d84e0000000049454e44ae426082',
    'hex'
  );
}

async function launchBrowser() {
  const fs = require('node:fs');
  let chromium;
  for (const p of [
    '/tmp/opencode/node_modules/playwright-core',
    '/home/Jeevan/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core',
    'playwright-core'
  ]) {
    try { ({ chromium } = require(p)); break; } catch { /* try next */ }
  }
  if (!chromium) return null;
  const exe = [
    '/home/Jeevan/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium'
  ].find((p) => fs.existsSync(p));
  if (!exe) return null;
  return chromium.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
}

test.before(async () => {
  await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server && server.close());

async function gotoReportStep2(page) {
  await page.goto(base, { waitUntil: 'load', timeout: 30000 });
  await page.waitForSelector('[data-go="report"]', { timeout: 15000 });
  await page.click('[data-go="report"]');
  await page.waitForSelector('#report-form', { timeout: 15000 });
  // Step 0: choose found + category
  await page.click('[data-act="report-type"][data-type="found"]');
  await page.click('[data-act="report-category"][data-category="Keys"]');
  await page.click('[data-act="report-next"]');
  await page.waitForSelector('input[name="location"]', { timeout: 10000 });
  // Step 1
  await page.fill('input[name="location"]', 'Library foyer');
  await page.evaluate((v) => {
    const input = document.querySelector('input[name="eventDate"]');
    if (input) { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); }
    const field = document.querySelector('[data-date-field="eventDate"]');
    if (field) { field.dataset.value = v; const span = field.querySelector('.date-value'); if (span) span.textContent = v; }
  }, today());
  await page.click('[data-act="report-next"]');
  await page.waitForSelector('#report-photo', { timeout: 10000 });
}

test('report photo state: no file, cancel, select, navigate, remove, draft reset, submit', async (t) => {
  const browser = await launchBrowser();
  if (!browser) return t.skip('Playwright/browser not available');
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();

    await gotoReportStep2(page);

    // No file selected
    let state = await page.evaluate(() => ({
      removeVisible: !!document.querySelector('[data-act="photo-remove"]'),
      previewImgs: document.querySelectorAll('.photo-preview img').length,
      dropZone: !!document.querySelector('.drop-zone'),
      fileValue: document.getElementById('report-photo')?.value || '',
      categoryArtAsPhoto: !!document.querySelector('.photo-preview img.item-art, .photo-preview [data-is-art="1"]')
    }));
    assert.equal(state.removeVisible, false, 'Remove photo hidden when no file selected');
    assert.equal(state.previewImgs, 0, 'No photo preview image when no file selected');
    assert.equal(state.dropZone, true, 'Neutral upload prompt/drop zone shown');
    assert.equal(state.fileValue, '', 'File input says no file chosen');
    assert.equal(state.categoryArtAsPhoto, false, 'No category illustration shown as reported item photo');

    // Select a file
    await page.setInputFiles('#report-photo', {
      name: 'fixture.png', mimeType: 'image/png', buffer: pngFixture()
    });
    await page.waitForSelector('.photo-preview img', { timeout: 10000 });
    state = await page.evaluate(() => {
      const img = document.querySelector('.photo-preview img');
      return {
        removeVisible: !!document.querySelector('[data-act="photo-remove"]'),
        previewSrc: img ? img.getAttribute('src') : null,
        previewIsBlob: img ? img.src.startsWith('blob:') : false,
        alt: img ? img.getAttribute('alt') : null,
        reportFileHeld: !!document.querySelector('[data-act="photo-remove"]')
      };
    });
    assert.equal(state.removeVisible, true, 'Remove photo shown when real file held');
    assert.ok(state.previewIsBlob, 'Preview shows selected file blob');
    assert.match(String(state.alt || ''), /Selected photo preview/i);

    // Cancelled picker (browser reports empty file list) - should clear selection
    await page.locator('#report-photo').evaluate((input) => {
      const dt = new DataTransfer();
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await page.waitForTimeout(300);
    state = await page.evaluate(() => ({
      removeVisible: !!document.querySelector('[data-act="photo-remove"]'),
      previewImgs: document.querySelectorAll('.photo-preview img').length,
      fileValue: document.getElementById('report-photo')?.value || '',
      reportFileHeld: !!document.querySelector('[data-act="photo-remove"]')
    }));
    assert.equal(state.removeVisible, false, 'Remove photo hidden after cancellation');
    assert.equal(state.previewImgs, 0, 'Preview cleared after cancellation');
    assert.equal(state.fileValue, '', 'File input no file chosen after cancellation');
    assert.equal(state.removeVisible, false, 'State cleared after cancellation (remove hidden)');

    // Select again for navigation/remove/reset/submit checks
    await page.setInputFiles('#report-photo', {
      name: 'fixture.png', mimeType: 'image/png', buffer: pngFixture()
    });
    await page.waitForSelector('.photo-preview img', { timeout: 10000 });

    // Navigate forward then back - keep preview and file
    await page.fill('textarea[name="title"]', 'Blue key pouch');
    await page.fill('input[name="question"]', 'What color tag?');
    await page.fill('input[name="answer"]', 'green');
    await page.click('[data-act="report-next"]');
    await page.waitForSelector('.review-list', { timeout: 10000 });
    await page.click('[data-act="report-back"]');
    await page.waitForSelector('#report-photo', { timeout: 10000 });
    state = await page.evaluate(() => {
      const img = document.querySelector('.photo-preview img');
      return {
        removeVisible: !!document.querySelector('[data-act="photo-remove"]'),
        previewIsBlob: img ? img.src.startsWith('blob:') : false,
        reportFileHeld: !!document.querySelector('[data-act="photo-remove"]')
      };
    });
    assert.equal(state.removeVisible, true, 'Remove still shown after back/forward');
    assert.equal(state.previewIsBlob, true, 'Preview kept after back/forward');
    assert.equal(state.removeVisible, true, 'File held in state after back/forward (remove visible)');

    // Explicit remove
    await page.click('[data-act="photo-remove"]');
    await page.waitForTimeout(300);
    state = await page.evaluate(() => ({
      removeVisible: !!document.querySelector('[data-act="photo-remove"]'),
      previewImgs: document.querySelectorAll('.photo-preview img').length,
      reportFileHeld: !!document.querySelector('[data-act="photo-remove"]')
    }));
    assert.equal(state.removeVisible, false, 'Remove hidden after explicit remove');
    assert.equal(state.previewImgs, 0, 'Preview cleared after explicit remove');
    assert.equal(state.removeVisible, false, 'State cleared after explicit remove (remove hidden)');

    // Draft reset/discard
    await page.setInputFiles('#report-photo', {
      name: 'fixture.png', mimeType: 'image/png', buffer: pngFixture()
    });
    await page.waitForSelector('.photo-preview img', { timeout: 10000 });
    await page.click('[data-act="discard-draft"]');
    await page.waitForSelector('.dialog-scrim', { timeout: 5000 });
    await page.click('.dialog-confirm');
    await page.waitForTimeout(500);
    // After discard, we should be on report step 0 with cleared state
    state = await page.evaluate(() => ({
      reportFileHeld: !!document.querySelector('[data-act="photo-remove"]'),
      reportPhotoUrl: !!window.__FINDU_STATE__?.reportPhotoUrl
    }));
    // After discard draft, go back to report and confirm no photo state
    await gotoReportStep2(page);
    const afterDiscard = await page.evaluate(() => ({
      removeVisible: !!document.querySelector('[data-act="photo-remove"]'),
      previewImgs: document.querySelectorAll('.photo-preview img').length
    }));
    assert.equal(afterDiscard.removeVisible, false, 'Remove hidden after draft discard');
    assert.equal(afterDiscard.previewImgs, 0, 'Preview cleared after draft discard');

    // Final submission using selected file
    await gotoReportStep2(page);
    await page.setInputFiles('#report-photo', {
      name: 'fixture.png', mimeType: 'image/png', buffer: pngFixture()
    });
    await page.waitForSelector('.photo-preview img', { timeout: 10000 });
    await page.fill('textarea[name="title"]', 'Blue key pouch');
    await page.fill('input[name="question"]', 'What color tag?');
    await page.fill('input[name="answer"]', 'green');
    await page.click('[data-act="report-next"]');
    await page.waitForSelector('.review-list', { timeout: 10000 });
    await page.click('#report-form button[type="submit"]');
    await page.waitForTimeout(2500);

    // New reports require verification before public visibility
    const createdItem = await db.prepare('SELECT id FROM items WHERE title = ? ORDER BY id DESC LIMIT 1').get('Blue key pouch');
    if (createdItem) {
      await db.prepare('UPDATE items SET moderation_state = ?, moderated_at = now() WHERE id = ?').run('active', createdItem.id);
    }

    // Verify created report has photoUrl and is displayed on board
    const result = await page.evaluate(async (baseUrl) => {
      const items = await fetch(baseUrl + '/api/public/items').then(r => r.json());
      const created = items.items.find(i => i.title === 'Blue key pouch');
      return created ? { id: created.id, photoUrl: created.photoUrl } : null;
    }, base);
    assert.ok(result, 'Submitted report should be on public board');
    assert.ok(result.photoUrl, 'Submitted report should have photoUrl from selected file');

    await page.goto(base, { waitUntil: 'load', timeout: 30000 });
    await page.waitForSelector('[data-go="search"]', { timeout: 15000 });
    await page.click('[data-go="search"]');
    await page.waitForSelector('#search-results, .item-card', { timeout: 15000 });
    await page.waitForTimeout(1500);
    const card = await page.evaluate((photoUrl) => {
      const img = document.querySelector(`.item-card img[src="${photoUrl}"]`);
      if (!img) return null;
      return { src: img.getAttribute('src'), hasDataReportPhoto: img.getAttribute('data-report-photo') === '1' };
    }, result.photoUrl);
    assert.ok(card, 'Listing should display the uploaded photo');
    assert.equal(card.hasDataReportPhoto, true);

    await context.close();
  } finally {
    await browser.close();
  }
});
