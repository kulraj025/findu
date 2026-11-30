// Category fallback images must be local, deterministic, and category-correct.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
const imageDir = path.join(root, 'public', 'images');

const EXPECTED_IMAGES = [
  'wallet.jpg', 'keys.jpg', 'earbuds.jpg', 'electronics.jpg',
  'bag.jpg', 'scarf.jpg', 'idcard.jpg', 'generic.jpg'
];

test('all category fallback image files exist and are non-empty JPEGs', () => {
  for (const name of EXPECTED_IMAGES) {
    const full = path.join(imageDir, name);
    assert.ok(fs.existsSync(full), `missing fallback image: ${name}`);
    const buf = fs.readFileSync(full);
    assert.ok(buf.length > 1024, `${name} is too small to be a real photo`);
    assert.equal(buf[0], 0xFF, `${name} is not a JPEG`);
    assert.equal(buf[1], 0xD8, `${name} is not a JPEG`);
  }
});

test('category mapping is stable and category-correct', () => {
  const mappings = {
    "'Wallet or card'": '/images/wallet.jpg',
    "'Keys'": '/images/keys.jpg',
    "'Electronics'": '/images/electronics.jpg',
    "'Bag'": '/images/bag.jpg',
    "'Clothing'": '/images/scarf.jpg',
    "'Other'": '/images/generic.jpg'
  };
  for (const [key, expected] of Object.entries(mappings)) {
    assert.ok(app.includes(`${key}: '${expected}'`), `missing stable mapping for ${key}`);
  }
});

test('fallback images are labelled as illustrative, never as real evidence', () => {
  assert.match(app, /Illustrative category image for/);
  assert.match(app, /Not a photo of the reported item/);
  assert.match(app, /chip-art/);
  assert.doesNotMatch(app, /alt="Illustration of/);
});

test('uploaded report photos take precedence over fallbacks', () => {
  assert.match(app, /item\.photoUrl\s*\n?\s*\?\s*`<img class="thumb"/);
  assert.match(app, /: itemArt\(item\.category, item\.title, item\.type\)/);
});

test('asset source manifest records every local fallback', () => {
  const manifest = fs.readFileSync(path.join(imageDir, 'SOURCES.md'), 'utf8');
  for (const name of EXPECTED_IMAGES) {
    assert.ok(manifest.includes(name), `SOURCES.md is missing ${name}`);
  }
  assert.match(manifest, /Unsplash License/);
  assert.match(manifest, /illustrative category photos only/i);
});
