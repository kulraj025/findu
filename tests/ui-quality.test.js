// Static quality gates for the guest-first UI. These are deliberately simple:
// they catch regressions that are easy to reintroduce in a vanilla JS file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public', 'style.css'), 'utf8');

test('UI uses custom controls instead of native selects and date inputs', () => {
  assert.ok(!/<select\b/i.test(app), 'app.js must not render a native select');
  assert.ok(!/<input[^>]*type=["']date["']/i.test(app), 'app.js must not render a native date input');
  assert.ok(!/<select\b|<input[^>]*type=["']date["']/i.test(html), 'index.html must not contain native select/date controls');
});

test('index.html is self-contained without external assets', () => {
  assert.doesNotMatch(html, /<script[^>]+src=/i, 'index.html must inline its JavaScript');
  assert.doesNotMatch(html, /<link[^>]+stylesheet/i, 'index.html must inline its CSS');
  assert.doesNotMatch(html, /<link[^>]+rel=["']icon["']/i, 'index.html must not load an external icon');
  assert.match(html, /<style>/);
  assert.match(html, /<script>[\s\S]*findu-theme[\s\S]*<\/script>/);
});

test('generated inline sources match their editable files exactly', () => {
  const style = (html.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || '';
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  assert.equal(style.trim(), css.trim());
  assert.equal(scripts[1].trim(), app.trim(), 'app.js must be inlined without $ replacement corruption');
  assert.ok(html.includes("verify=1&?/, '$1')"));
});

test('stats count up only when scrolled into view', () => {
  const start = app.indexOf('function animateCounts');
  const end = app.indexOf('\n  function ', start + 10);
  const section = app.slice(start, end);
  assert.match(section, /IntersectionObserver/);
  assert.match(section, /unobserve/);
});

test('UI never claims pickup readiness or uses emoji icons', () => {
  assert.ok(!/ready for pickup/i.test(app + html + css));
  assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(app + html), 'no emoji may be used as an icon');
});

test('UI respects reduced motion and keeps warm light as the default theme', () => {
  assert.match(app, /prefers-reduced-motion/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(html, /<html[^>]*data-theme=["']light["']/);
  assert.match(html, /--bg:\s*#F7F5F0/);
  assert.match(html, /color-scheme:\s*light/);
});

test('UI keeps the exact status vocabulary', () => {
  for (const label of ['Lost', 'Found', 'Under review', 'Approved · handover pending', 'Returned', 'Not approved', 'Archived']) {
    assert.ok((app + html).includes(label), `missing status label: ${label}`);
  }
});

test('both nav states match the strict link order and hide Alerts', () => {
  const start = app.indexOf('function drawNav()');
  const end = app.indexOf('\n  function isStaff()', start);
  const nav = app.slice(start, end);
  assert.match(nav, /\{ view: 'search', label: 'Browse' \}/);
  assert.match(nav, /\{ act: 'how', label: 'How it works' \}/);
  assert.match(nav, /\{ view: 'reports', label: 'My report' \}/);
  assert.match(nav, /isStaff\(\) \? \[\{ view: 'desk', label: 'Staff desk' \}\]/);
  assert.match(nav, /class="nav-name" data-act="account-menu" aria-haspopup="menu"/);
  assert.match(nav, /drawerStaff\.hidden = signedIn/);
  assert.match(nav, /class="nav-report" data-go="report"/);
  assert.doesNotMatch(nav, /Alerts/);
  const activeStart = css.indexOf('#nav button[aria-current="page"], .nav button[aria-current="page"]');
  assert.ok(activeStart >= 0);
  assert.ok(css.slice(activeStart, activeStart + 260).includes('background: var(--primary-tint)'));
});

test('recently listed uses live active listings and a separate handover-verified feed', () => {
  const start = app.indexOf('function homeBoardMarkup(items, loadError, hasDemo)');
  const viewStart = app.indexOf('async function viewHome()');
  const end = app.indexOf('\n  function ', viewStart + 10);
  const view = app.slice(start, end);
  assert.doesNotMatch(view, /featuredTitles/);
  assert.match(view, /api\/public\/items/);
  assert.match(view, /api\/public\/returns/);
  assert.match(view, /Verified returns/);
  assert.match(view, /Handover-recorded returns/);
  assert.match(view, /Each entry has a recorded handover/);
  assert.match(css, /\.recent-grid \{ display: grid; grid-template-columns: repeat\(3/);
});

test('mobile card grids are overridden after the base three-column rules', () => {
  const base = css.indexOf('.recent-grid { display: grid; grid-template-columns: repeat(3');
  const mobile = css.indexOf('.item-grid, .recent-grid, .return-strip { grid-template-columns: minmax(0, 1fr); }');
  assert.ok(base >= 0, 'base three-column grid rule is missing');
  assert.ok(mobile > base, 'mobile override must come after the base grid rule');
});

test('how-it-works uses numbered circles and no decorative icon tiles', () => {
  assert.doesNotMatch(app, /step-icon/);
  assert.doesNotMatch(css, /step-icon/);
  assert.match(css, /\.step-number \{[\s\S]{0,240}width: 48px;[\s\S]{0,80}height: 48px;/);
  assert.match(css, /\.how-line::before \{[\s\S]{0,220}top: 24px/);
});

test('hero search is simple, wide, and has no category dropdown', () => {
  const start = app.indexOf('async function viewHome()');
  const end = app.indexOf('\n  async function viewSearch', start + 10);
  const view = app.slice(start, end);
  assert.match(css, /\.hero-search \{[\s\S]{0,220}flex-wrap: wrap/);
  assert.match(css, /\.hero-search > input\[type="search"\][\s\S]{0,120}min-width: 0/);
  assert.match(view, /Search by item, colour, or place/);
  assert.doesNotMatch(view, /home-search-form[\s\S]{0,300}All categories/);
  assert.doesNotMatch(view, /home-search-form[\s\S]{0,300}\$\{combo\('category'/);
});

test('public homepage publishes no invented performance figures', () => {
  const start = app.indexOf('async function viewHome()');
  const end = app.indexOf('\n  function ', start + 10);
  const view = app.slice(start, end);
  assert.ok(view.length > 0);
  assert.doesNotMatch(view, /api\/public\/stats/);
  assert.doesNotMatch(view, /statsStrip\(/);
  assert.doesNotMatch(view, /returnsStrip\(/);
  assert.match(view, /Preview board:<\/b> Listings marked/);
  assert.match(view, /publishes no service statistics; returned entries appear only with a recorded handover/);
});

test('category fallbacks use local photos with truthful illustrative alt text', () => {
  assert.match(app, /CATEGORY_ART\s*=\s*\{/);
  assert.match(app, /'Wallet or card': '\/images\/wallet\.jpg'/);
  assert.match(app, /'Keys': '\/images\/keys\.jpg'/);
  assert.match(app, /'Electronics': '\/images\/electronics\.jpg'/);
  assert.match(app, /'Bag': '\/images\/bag\.jpg'/);
  assert.match(app, /Illustrative category image for/);
  assert.match(app, /Not a photo of the reported item/);
  assert.match(app, /data-is-art="1"/);
  assert.match(css, /\.item-art \{[^}]*object-fit: cover/);
});

test('item detail uses a sticky 60/40 layout with the exact lock notice', () => {
  assert.match(css, /\.detail-layout \{[^}]*grid-template-columns: minmax\(0, 60fr\) minmax\(300px, 40fr\)/);
  assert.match(css, /\.detail-side \{[^}]*position: sticky/);
  assert.match(app, /class="detail-side panel"/);
  assert.match(app, /Contact details are hidden until staff verify your claim\./);
});

test('item card titles use the specified 17px size', () => {
  assert.match(css, /\.item-card h3 button[\s\S]{0,260}font-size: 17px/);
});

test('sign-in card names the two strict demo accounts', () => {
  assert.match(app, /value="min-ji@campus\.edu"/);
  assert.match(app, /Demo accounts: min-ji@campus\.edu \(student\) · staff@campus\.edu \(staff\)/);
});

test('signed-in My report, Claim status and staff-only desk are reachable', () => {
  assert.match(app, /reports: viewReports/);
  assert.match(app, /async function viewReports\(\)/);
  assert.match(app, /async function viewClaims\(\)/);
  assert.match(app, /View claim status →/);
  assert.match(app, /Back to My report/);
  assert.match(html, /id="drawer-staff" data-go="desk"/);
  assert.match(html, /data-go="reports" aria-label="My report"/);
  assert.match(app, /data-act="revoke-report-link"/);
  assert.match(app, /data-act="create-report-link"/);
});

test('photo chips keep their inset and cannot clip the match badge', () => {
  assert.match(css, /\.media-badges \{[^}]*top: 12px; left: 12px;[^}]*max-width: calc\(100% - 24px\)/);
  assert.match(css, /\.media-match \{[^}]*top: 12px; right: 12px;[^}]*max-width: calc\(100% - 24px\)/);
  assert.match(css, /\.media-badges \.chip, \.media-match \.chip \{ max-width: 100%; \}/);
  assert.match(css, /\.card-media:has\(\.media-match\) \.media-badges \{ max-width: calc\(100% - 152px\)/);
});

test('revoked private pages show a disabled link and a new-link action', () => {
  assert.match(app, /<input readonly disabled value="Link revoked"/);
  assert.match(app, /data-act="create-report-link" data-id="\$\{state\.revokedItemId \|\| ''\}"/);
});

test('full admin account can be opened with one click from sign-in', () => {
  assert.match(app, /data-act="demo-login" data-email="admin@deu\.ac\.kr">Full admin/);
  assert.match(app, /if \(act === 'demo-login'\)/);
  assert.match(css, /\.demo-accounts \{ display: flex; flex-wrap: wrap/);
});

test('signed-in name opens a demo switcher locally but never on a public host', () => {
  assert.match(app, /function openAccountMenu\(anchor\)/);
  assert.match(app, /if \(act === 'account-menu'\)/);
  assert.match(html, /id="account-pop" class="account-pop" role="menu"/);
  const start = app.indexOf('function accountMenuMarkup()');
  const end = app.indexOf('\n  function ', start + 10);
  const menu = app.slice(start, end);
  assert.match(menu, /state\.providers\.mock/);
  assert.match(menu, /Demo role switching is unavailable on public links/);
  assert.ok(menu.includes('data-act="demo-login" data-email="min-ji@campus.edu"'));
  assert.ok(menu.includes('data-act="demo-login" data-email="staff@campus.edu"'));
  assert.ok(menu.includes('data-act="demo-login" data-email="admin@deu.ac.kr"'));
  assert.match(css, /\.account-pop \{ position: fixed/);
});

test('logout from a staff view clears private content before going public', () => {
  const clearStart = app.indexOf('function clearPrivateState()');
  const clearEnd = app.indexOf('\n  function ', clearStart + 10);
  const clear = app.slice(clearStart, clearEnd);
  assert.match(clear, /state\.guestToken = null/);
  assert.match(clear, /state\.claimsAll = \[\]/);
  assert.match(clear, /state\.reportDraft = null/);
  assert.match(clear, /storeRemove\('findu\.reportDraft'\)/);

  const logoutStart = app.indexOf("if (act === 'logout')");
  const logout = app.slice(logoutStart, logoutStart + 700);
  assert.match(logout, /clearPrivateState\(\)/);
  assert.match(logout, /main\.innerHTML = ''/);
  assert.match(logout, /abortPendingRequests\(\)/);
  assert.match(logout, /state\.user = null/);
  assert.match(logout, /go\('home'\)/);

  const renderStart = app.indexOf('async function render()');
  const gen = app.indexOf('const generation = \+\+renderGeneration;', renderStart);
  const commit = app.indexOf('main.innerHTML = html;', renderStart);
  assert.ok(gen > -1 && commit > gen, 'stale async views must not repaint after logout');
  assert.match(app, /if \(generation !== renderGeneration\) return;/);
});

test('staff desk puts the two live queues and next actions first', () => {
  assert.match(app, /Claims awaiting review/);
  assert.match(app, /Approved, awaiting handover/);
  assert.match(app, /data-filter="pending" data-claim-id=/);
  assert.match(app, /data-act="handover" data-id=/);
  assert.match(css, /\.attention-grid \{ display: grid/);
});
