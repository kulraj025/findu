// The visual system is part of the product contract. Guard the exact tokens and
// the "no decoration that fakes data" rules that are easy to regress.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');

test('design tokens match the approved palette', () => {
  for (const token of [
    '#0B1210', '#111A18', '#1E2B28', '#E7EFEC', '#2DD4BF', '#5EEAD4',
    '#0F766E', '#115E59', '#134E4A', '#CCFBF1',
    '#D97706', '#FEF3C7', '#7C3AED', '#EDE9FE', '#DC2626', '#16A34A'
  ]) {
    assert.ok(css.includes(token), `missing token ${token}`);
  }
});

test('no gradients, fake stats or decorative emoji in the stylesheet', () => {
  assert.ok(!/gradient/i.test(css));
  assert.ok(!/ready for pickup/i.test(css));
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(css));
});

test('radii, spacing and focus rings follow the system', () => {
  assert.match(css, /--r-control:\s*10px/);
  assert.match(css, /--r-card:\s*16px/);
  assert.match(css, /--r-hero:\s*24px/);
  assert.match(css, /--focus-ring:/);
  assert.match(css, /:focus-visible/);
});
