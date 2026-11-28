// FindU frontend: plain JavaScript, no build step. Guest-first, calm and accessible.
(function () {
  'use strict';

  const main = document.getElementById('main');
  const nav = document.getElementById('nav');
  const msg = document.getElementById('msg');

  const CATS = ['Electronics', 'Wallet or card', 'Keys', 'Bag', 'Clothing', 'Other'];
  const LABELS = {
    Lost: 'Lost · open',
    Found: 'Found · open for claims',
    'Claim Pending': 'Under review',
    Claimed: 'Approved · handover pending',
    Returned: 'Returned',
    Archived: 'Archived'
  };
  const STATUS_HINT = {
    Lost: 'Open. The owner is still looking for it.',
    Found: 'Open. Claims can be submitted, but nothing is ready for pickup.',
    'Claim Pending': 'A claim is being reviewed. Pickup is not confirmed.',
    Claimed: 'A claim was approved. Pickup details are still being confirmed.',
    Returned: 'Handover recorded. The case is closed.',
    Archived: 'Kept for records. No longer active.'
  };
  const STATUS_CLASS = {
    Lost: 'lost', Found: 'found', 'Claim Pending': 'review', Claimed: 'approved',
    Returned: 'returned', Archived: 'neutral'
  };
  const CLAIM_LABELS = {
    pending: 'Under review', approved: 'Approved · handover pending', rejected: 'Not approved'
  };

  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"></circle><path d="M16.5 16.5 21 21"></path>',
    inbox: '<path d="M3 13h5l2 3h4l2-3h5v7H3z"></path><path d="m3 13 2-7h14l2 7"></path>',
    shield: '<path d="M12 3 5 6v5c0 4 2.8 7.4 7 9 4.2-1.6 7-5 7-9V6z"></path><path d="m9 12 2 2 4-4"></path>',
    clock: '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
    doc: '<path d="M6 3h8l4 4v14H6z"></path><path d="M14 3v5h4M9 13h6M9 17h4"></path>',
    arrow: '<path d="M5 12h13M13 6l6 6-6 6"></path>',
    info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 11v5M12 8h.01"></path>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path>'
  };

  const state = {
    user: null,
    view: 'home',
    id: null,
    unread: 0,
    providers: { google: false, mock: false, email: false, emailConfigured: false, emailDevMode: false },
    guestToken: null,
    guest: null,
    guestError: null,
    autoVerifyDone: new Set(),
    createdAccess: null,
    createdReport: null,
    createdClaim: null,
    reportType: 'lost',
    filters: { q: '', category: '', type: '', from: '', to: '' }
  };

  const params = new URLSearchParams(location.search);
  const googleReturn = params.get('login') === 'success';
  const guestMatch = location.pathname.match(/^\/guest\/([A-Za-z0-9_-]{43})\/?$/);
  if (guestMatch) {
    state.guestToken = guestMatch[1];
    state.view = 'guest';
  }

  // ---------- helpers

  function icon(name) {
    return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function clean(value) {
    return String(value == null ? '' : value).trim();
  }

  function fmtDate(value) {
    if (!value) return 'Date not given';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString();
  }

  function toast(text, kind) {
    msg.textContent = text;
    msg.dataset.kind = kind || 'info';
    msg.classList.add('show');
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => msg.classList.remove('show'), 4200);
  }

  function confirmAction(text) {
    return window.confirm(text);
  }

  async function api(url, options) {
    const opts = options || {};
    const method = opts.method || 'GET';
    const headers = { 'X-Requested-With': 'FindU', Accept: 'application/json' };
    let body;

    if (opts.body !== undefined) {
      if (typeof FormData !== 'undefined' && opts.body instanceof FormData) {
        body = opts.body;
      } else {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(opts.body);
      }
    }

    let res;
    try {
      res = await fetch(url, { method, headers, body, credentials: 'same-origin' });
    } catch (_err) {
      throw new Error('We could not reach FindU. Check your connection and try again.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function go(view, options) {
    const opts = options || {};
    state.view = view;
    if (opts.type) state.reportType = opts.type;
    if (opts.id !== undefined) state.id = Number(opts.id);
    if (opts.token) state.guestToken = opts.token;
    render();
  }

  function isStaff() {
    return Boolean(state.user && ['staff', 'admin'].includes(state.user.role));
  }

  function isStudent() {
    return Boolean(state.user && state.user.role === 'student');
  }

  function statusChip(status) {
    const cls = STATUS_CLASS[status] || 'neutral';
    return `<span class="chip chip-${cls}">${esc(LABELS[status] || status)}</span>`;
  }

  function claimChip(decision) {
    const cls = decision === 'approved' ? 'approved' : decision === 'rejected' ? 'returned' : 'review';
    return `<span class="chip chip-${cls}">${esc(CLAIM_LABELS[decision] || decision)}</span>`;
  }

  function messageBox(title, text, kind) {
    return `<div class="message-box ${kind || 'info'}">
      <p class="box-title">${esc(title)}</p><p>${esc(text)}</p></div>`;
  }

  function emptyState(title, text, actionHtml) {
    return `<div class="empty-state">
      <p class="empty-title">${esc(title)}</p><p>${esc(text)}</p>${actionHtml || ''}</div>`;
  }

  function sectionHead(eyebrow, title, actionHtml) {
    return `<div class="section-head"><div><p class="eyebrow">${esc(eyebrow)}</p><h2>${esc(title)}</h2></div>${actionHtml || ''}</div>`;
  }

  function matchNote(item) {
    if (!item.matchReasons || !item.matchReasons.length) return '';
    return `<p class="match-note">${icon('info')}<span>May match your search: ${esc(item.matchReasons.join(' · '))}</span></p>`;
  }

  function itemCard(item) {
    const photo = item.photoUrl
      ? `<img class="thumb" src="${esc(item.photoUrl)}" alt="" loading="lazy">`
      : '';
    const demo = item.demo ? '<span class="chip chip-demo">Example</span>' : '';
    return `<article class="item-card">
      ${photo}
      <div class="item-body">
        <div class="item-tags">${statusChip(item.status)}${demo}</div>
        <h3><button type="button" data-go="detail" data-id="${item.id}">${esc(item.title)}</button></h3>
        <p class="item-meta">${esc(item.category)} · ${esc(item.location)} · ${fmtDate(item.eventDate)}</p>
        ${matchNote(item)}
      </div>
    </article>`;
  }

  function drawNav() {
    const signedIn = Boolean(state.user);
    const links = [{ view: 'search', label: 'Browse' }];

    if (isStudent()) links.push({ view: 'claims', label: 'My claims' });
    if (isStaff()) links.push({ view: 'desk', label: 'Review desk' });
    if (signedIn) links.push({ view: 'alerts', label: 'Alerts' });
    else links.push({ view: 'help', label: 'Help' });

    nav.innerHTML = links.map((link) => {
      const current = state.view === link.view ? ' aria-current="page"' : '';
      const badge = link.view === 'alerts' && state.unread ? ` <span class="nav-count">${state.unread}</span>` : '';
      return `<button type="button" data-go="${link.view}"${current}>${esc(link.label)}${badge}</button>`;
    }).join('') + (signedIn
      ? '<button type="button" data-act="logout">Sign out</button>'
      : '<button type="button" data-go="login">Sign in</button>');
  }

  async function refreshUnread() {
    if (!state.user) return;
    try {
      const data = await api('/api/notifications');
      state.unread = data.unread || 0;
      const badge = document.querySelector('[data-go="alerts"] .nav-count');
      if (badge) badge.textContent = state.unread;
      if (!state.unread && badge) badge.remove();
    } catch (_err) { /* non-critical */ }
  }

  async function render() {
    drawNav();
    let html;
    try {
      html = await viewFor(state.view)();
    } catch (err) {
      html = `<section class="panel">
        <p class="eyebrow">Something went wrong</p>
        <h1>We couldn't load this page.</h1>
        <p>${esc(err.message || 'Please try again.')}</p>
        <div class="button-row"><button type="button" data-act="retry">Try again</button><button type="button" class="secondary" data-go="home">Back to start</button></div>
      </section>`;
    }
    main.innerHTML = html;
    try { main.focus({ preventScroll: true }); } catch (_err) { main.focus(); }
    refreshUnread();
  }

  function viewFor(view) {
    const views = {
      home: viewHome, search: viewSearch, detail: viewDetail, report: viewReport,
      claim: viewClaim, login: viewLogin, alerts: viewAlerts, claims: viewClaims,
      desk: viewDesk, help: viewHelp, privacy: viewPrivacy, guest: viewGuest,
      accessIntro: viewAccessIntro, reportDone: viewReportDone, claimDone: viewClaimDone
    };
    return views[view] || viewHome;
  }

  // ---------- views

  async function viewHome() {
    let items = [];
    let loadError = null;
    try {
      items = (await api('/api/public/items')).items.slice(0, 3);
    } catch (err) {
      loadError = err;
    }

    const hasDemo = items.some((i) => i.demo);
    const board = loadError
      ? messageBox('The board is unavailable right now', 'Try again in a moment. You can still start a report.', 'warning')
      : items.length
        ? `<div class="item-list">${items.map(itemCard).join('')}</div>${hasDemo ? '<p class="fine-print">Example listings are marked and are not real reports.</p>' : ''}`
        : emptyState('No listings yet', 'When someone reports an item, it will appear here.');

    return `<section class="desk-intro">
      <div class="intro-copy">
        <p class="eyebrow">Campus lost &amp; found</p>
        <h1>Start with what happened.</h1>
        <p class="lede">FindU keeps the board public and the proof private. Browse what has been handed in, or report an item in a few clear steps.</p>
        <div class="primary-actions">
          <button type="button" class="action action-lost" data-go="report" data-type="lost">
            ${icon('search')}<span><b>I lost something</b><small>See possible matches and safely prove it is yours.</small></span>${icon('arrow')}
          </button>
          <button type="button" class="action action-found" data-go="report" data-type="found">
            ${icon('inbox')}<span><b>I found something</b><small>Report it quickly. Proof answers stay private.</small></span>${icon('arrow')}
          </button>
        </div>
        <button type="button" class="text-link" data-go="search">Browse the public board ${icon('arrow')}</button>
      </div>
      <aside class="desk-note" aria-labelledby="board-note-title">
        <p class="note-kicker">Public board · private desk</p>
        <h2 id="board-note-title">What you see here</h2>
        <p>Listings show a general area, date, category, photo when uploaded, and the question used to check ownership.</p>
        <p>Names, contact details, proof answers, and claim details stay with staff.</p>
        <p class="note-foot">Browsing and reporting do not need an account. Claims and updates have their own checks.</p>
      </aside>
    </section>

    <section class="section-block">
      ${sectionHead('Public board', 'Recently listed', '<button type="button" class="text-link" data-go="search">See all ' + icon('arrow') + '</button>')}
      ${board}
    </section>

    <section class="section-block">
      ${sectionHead('Status guide', 'What a label means', '<button type="button" class="text-link" data-go="help">How claims work ' + icon('arrow') + '</button>')}
      <dl class="status-guide">${Object.keys(STATUS_HINT).map((key) => `
        <div><dt>${statusChip(key)}</dt><dd>${esc(STATUS_HINT[key])}</dd></div>`).join('')}</dl>
    </section>`;
  }

  async function viewSearch() {
    const f = state.filters;
    const query = new URLSearchParams();
    Object.keys(f).forEach((key) => { if (f[key]) query.set(key, f[key]); });
    let items = [];
    let loadError = null;
    try {
      items = (await api(`/api/public/items?${query.toString()}`)).items;
    } catch (err) {
      loadError = err;
    }
    const active = Object.keys(f).some((key) => Boolean(f[key]));

    return `<section class="panel">
      <p class="eyebrow">Public board</p>
      <h1>Browse lost and found items</h1>
      <p class="lede">Search public listings. You do not need an account to look.</p>
      <form id="filter-form" class="filters">
        <label class="grow">Search
          <input type="search" name="q" value="${esc(f.q)}" placeholder="Item, colour, or detail">
        </label>
        <label>Category
          <select name="category"><option value="">All categories</option>${CATS.map((c) => `<option${f.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>
        </label>
        <label>Type
          <select name="type"><option value="">Lost or found</option><option value="lost"${f.type === 'lost' ? ' selected' : ''}>Lost</option><option value="found"${f.type === 'found' ? ' selected' : ''}>Found</option></select>
        </label>
        <label>From
          <input type="date" name="from" value="${esc(f.from)}">
        </label>
        <label>To
          <input type="date" name="to" value="${esc(f.to)}">
        </label>
        <div class="filter-actions"><button type="submit">Apply filters</button>${active ? '<button type="button" class="secondary" data-act="clear-filters">Clear</button>' : ''}</div>
      </form>
    </section>

    <section class="section-block">
      <div class="section-head"><div><p class="eyebrow">Results</p><h2>${loadError ? 'Unavailable' : items.length + ' listing' + (items.length === 1 ? '' : 's')}</h2></div></div>
      <div aria-live="polite">
      ${loadError
        ? messageBox('We could not load listings', loadError.message, 'warning') + '<div class="button-row"><button type="button" data-act="retry">Try again</button></div>'
        : items.length
          ? `<div class="item-list">${items.map(itemCard).join('')}</div>`
          : emptyState(active ? 'No listings match these filters' : 'No listings yet',
            active ? 'Try a wider date range or clear a filter.' : 'Check back later, or report an item yourself.',
            active ? '<button type="button" class="secondary" data-act="clear-filters">Clear filters</button>' : '<button type="button" data-go="report" data-type="lost">Report a lost item</button>')}
      </div>
    </section>`;
  }

  async function viewDetail() {
    const withProof = isStaff();
    let item;
    try {
      // Signed-in users get the authenticated shape (including "mine" and safe
      // staff-only proof). Guests get the public shape with private fields removed.
      const url = state.user ? `/api/items/${state.id}` : `/api/public/items/${state.id}`;
      item = await api(url).then((d) => d.item);
    } catch (err) {
      return `<section class="panel">${messageBox('Listing unavailable', err.message, 'warning')}<button type="button" data-go="search">Back to browse</button></section>`;
    }

    const photo = item.photoUrl ? `<img class="detail-photo" src="${esc(item.photoUrl)}" alt="Uploaded photo of ${esc(item.title)}">` : '';
    const demo = item.demo ? '<span class="chip chip-demo">Example listing</span>' : '';
    const mine = state.user && item.mine;
    const studentCanClaim = isStudent() && item.type === 'found' && item.status === 'Found' && !mine;
    const guestCanClaim = !state.user && item.type === 'found' && item.status === 'Found' && state.providers.email;
    const emailBlocked = !state.user && item.type === 'found' && item.status === 'Found' && !state.providers.email;

    let nextStep = '';
    if (item.status === 'Found' && item.type === 'found') {
      if (studentCanClaim) {
        nextStep = `<form id="claim-form" data-id="${item.id}" class="stack-form">
          <label>Your answer to the question<input name="answer" maxlength="200" required autocomplete="off"></label>
          <button type="submit">Send claim for review</button>
          <p class="field-note">Staff compare this answer privately. Do not post it publicly.</p>
        </form>`;
      } else if (guestCanClaim) {
        nextStep = `<button type="button" data-go="claim" data-id="${item.id}">Start a claim</button>
          <p class="field-note">You will confirm email control before staff can see the claim.</p>`;
      } else if (emailBlocked) {
        nextStep = messageBox('Claims need email confirmation',
          'Email delivery is not configured here, so guest claims cannot be reviewed. Sign in to claim, or ask the owner to set up email.', 'warning');
      } else if (mine) {
        nextStep = messageBox('You posted this item', 'You cannot claim your own report.', 'info');
      } else if (!state.user) {
        nextStep = messageBox('Sign in to claim', 'Sign in with an approved campus account to send this claim.', 'info');
      }
    } else if (item.status === 'Claim Pending') {
      nextStep = messageBox('A claim is under review', 'Pickup is not confirmed yet. Claimants can see their own status.', 'info');
    } else if (item.status === 'Claimed') {
      nextStep = messageBox('A claim was approved', 'Pickup details are still being confirmed by the owner.', 'info');
    } else if (item.status === 'Returned') {
      nextStep = messageBox('Case closed', 'The handover has been recorded.', 'info');
    } else if (item.status === 'Archived') {
      nextStep = messageBox('Archived', 'This listing is kept for records and is no longer active.', 'info');
    } else {
      nextStep = messageBox('Still looking', 'If you think this is your item, report what you lost and include these details.', 'info');
    }

    const staffPanel = isStaff() && item.expectedAnswer !== undefined
      ? `<section class="staff-panel" aria-label="Staff-only details">
          <p class="eyebrow">Staff only</p>
          <p><b>Expected answer:</b> ${esc(item.expectedAnswer)}</p>
          <p><b>Reporter:</b> ${esc(item.reporter || 'Guest or hidden')}</p>
          <p class="fine-print">Do not share these details on the public board.</p>
        </section>`
      : '';

    return `<section class="panel detail-panel">
      <div class="detail-head">
        <div><p class="eyebrow">${item.type === 'found' ? 'Found item' : 'Lost item'} · ${esc(item.category)}</p>
          <h1>${esc(item.title)}</h1>
          <div class="item-tags">${statusChip(item.status)}${demo}</div>
        </div>
        ${photo}
      </div>
      <p class="status-hint">${esc(STATUS_HINT[item.status] || '')}</p>
      <dl class="fact-list">
        <div><dt>Where</dt><dd>${esc(item.location)}</dd></div>
        <div><dt>When</dt><dd>${fmtDate(item.eventDate)}</dd></div>
        <div><dt>Reported</dt><dd>${fmtDate(item.createdAt)}</dd></div>
      </dl>
      ${item.question && item.type === 'found' ? `<section class="proof-card">
        <p class="eyebrow">Ownership question</p>
        <p>${esc(item.question)}</p>
        <p class="fine-print">The question is public. The answer is private and shown only to authorized staff.</p>
      </section>` : ''}
      <aside class="privacy-note">${icon('shield')}<div><b>Public vs private</b>
        <p>The board never shows reporter names, contact details, proof answers, or claim details. Contact details are handled only by staff after a claim is approved.</p>
      </div></aside>
      <div class="button-row"><button type="button" data-go="search">Back to browse</button><button type="button" class="secondary" data-go="help">Need help?</button></div>
      ${staffPanel}
    </section>
    <section class="section-block"><p class="eyebrow">Next step</p>${nextStep}</section>`;
  }

  async function viewReport() {
    const found = state.reportType === 'found';
    const label = found ? 'found' : 'lost';
    return `<section class="panel report-panel">
      <p class="eyebrow">New report</p>
      <h1>I ${found ? 'found' : 'lost'} something</h1>
      <p class="lede">A short report is enough to start. Add proof details only if you found an item.</p>
      <div class="choice-row" role="group" aria-label="Report type">
        <button type="button" class="choice${!found ? ' selected' : ''}" data-go="report" data-type="lost" aria-pressed="${!found}">${icon('search')}<span>I lost something</span></button>
        <button type="button" class="choice${found ? ' selected' : ''}" data-go="report" data-type="found" aria-pressed="${found}">${icon('inbox')}<span>I found something</span></button>
      </div>
      ${messageBox(found ? 'Before you enter proof details' : 'What stays private',
        found ? 'The question and a general area appear publicly. Your name, contact details, and the answer stay private with staff.'
              : 'Your name and contact details are not shown on the public board. Guests do not need an account.', 'info')}
      <form id="report-form" class="stack-form" enctype="multipart/form-data">
        <input type="hidden" name="type" value="${label}">
        <label>What is it?<input name="title" maxlength="120" required placeholder="e.g. Black notebook"></label>
        <label>Category<select name="category" required><option value="">Choose a category</option>${CATS.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
        <label>General area<input name="location" maxlength="100" required placeholder="e.g. Library 2F"></label>
        <label>Date<input type="date" name="eventDate" required></label>
        <label>Photo <span class="optional">(optional)</span>
          <input type="file" name="photo" accept="image/png,image/jpeg,image/webp,image/gif">
          <span class="field-note">Only upload a photo you took of the real item. Maximum 2 MB.</span>
        </label>
        ${found ? `<label>Ownership question <span class="public-tag">public</span>
            <input name="question" maxlength="200" required placeholder="e.g. What colour is the strap?">
          </label>
          <label>Answer <span class="private-tag">private</span>
            <input name="answer" maxlength="200" required autocomplete="off" placeholder="Staff use this to verify ownership">
          </label>` : ''}
        ${!state.user ? `<label>Email for updates <span class="optional">(optional)</span>
            <input type="email" name="email" maxlength="120" autocomplete="email" placeholder="you@example.com">
            <span class="field-note">If email delivery is available, we send one confirmation link. Ongoing updates appear on your private page.</span>
          </label>` : ''}
        <button type="submit">Save ${label} report</button>
      </form>
    </section>`;
  }

  async function viewClaim() {
    let item;
    try {
      item = await api(`/api/public/items/${state.id}`).then((d) => d.item);
    } catch (err) {
      return `<section class="panel">${messageBox('Item unavailable', err.message, 'warning')}<button type="button" data-go="search">Back to browse</button></section>`;
    }
    if (item.type !== 'found' || item.status !== 'Found') {
      return `<section class="panel">${messageBox('This item is not open for claims', 'It may already be under review or returned.', 'warning')}<button type="button" data-go="detail" data-id="${item.id}">View listing</button></section>`;
    }
    if (!state.providers.email) {
      return `<section class="panel">
        <p class="eyebrow">Guest claim</p><h1>Email confirmation is required</h1>
        <p>${esc('Guest claims are only reviewed after the claimant confirms control of an email address. Email delivery is not configured on this server.')}</p>
        ${messageBox('What you can do', 'Sign in with an approved campus account to claim, or ask the owner to configure email delivery.', 'info')}
        <div class="button-row"><button type="button" data-go="login">Sign in</button><button type="button" class="secondary" data-go="help">Read help</button></div>
      </section>`;
    }

    return `<section class="panel">
      <p class="eyebrow">Guest claim</p>
      <h1>Claim “${esc(item.title)}”</h1>
      <p class="lede">Answer the ownership question. Confirm your email before staff can see this claim.</p>
      <section class="proof-card"><p class="eyebrow">Question</p><p>${esc(item.question)}</p></section>
      <form id="guest-claim-form" data-id="${item.id}" class="stack-form">
        <label>Your answer<input name="answer" maxlength="200" required autocomplete="off"></label>
        <label>Your name<input name="name" maxlength="80" required autocomplete="name"></label>
        <label>Email<input name="email" type="email" maxlength="120" required autocomplete="email"></label>
        <button type="submit">Create private claim link</button>
        <p class="field-note">Your answer, name, and email are not published on the board.</p>
      </form>
    </section>`;
  }

  async function viewAccessIntro() {
    const a = state.createdAccess;
    if (!a) return `<section class="panel">${messageBox('No link to show', 'Start a new report or claim to get a private link.', 'warning')}<button type="button" data-go="home">Back to start</button></section>`;
    const emailText = a.emailSent
      ? 'We sent a confirmation link to your email. Open it to turn on updates.'
      : a.verificationMethod === 'email_link'
        ? 'A local confirmation code is shown below. No email was sent.'
        : 'Email delivery is not configured here, so updates stay on this private page.';

    return `<section class="panel wide-panel">
      <p class="eyebrow">Private link saved</p>
      <h1>${a.purpose === 'claim' ? 'Claim link ready' : 'Report saved'}</h1>
      <p class="lede">${esc(a.message || (a.purpose === 'claim' ? 'Confirm your email to send the claim to staff.' : 'Your report is on the board.'))}</p>
      <div class="link-box">
        <label for="guest-link-value">Your private page</label>
        <input id="guest-link-value" readonly value="${esc(a.link)}">
        <div class="button-row"><button type="button" data-act="copy-link">Copy link</button><button type="button" data-go="guest" data-token="${esc(a.token)}">Open my page</button></div>
        <p class="fine-print">Anyone with this link can view this private page. Keep it to yourself. You can revoke it later.</p>
      </div>
      <div class="next-list">
        <p class="eyebrow">What happens next</p>
        <ol>
          <li>Copy the link now. It is the only way back if you did not add email.</li>
          <li>${esc(emailText)}</li>
          <li>${a.purpose === 'claim' ? 'After confirmation, staff can review your claim.' : 'Updates will appear on your private page.'}</li>
        </ol>
      </div>
      ${a.devCode ? messageBox('Local development code', `Use ${a.devCode} on your private page. No email was sent.`, 'dev') : ''}
      <div class="button-row"><button type="button" data-go="search">Browse items</button><button type="button" class="secondary" data-go="help">Help</button></div>
    </section>`;
  }

  async function viewGuest() {
    if (!state.guestToken) {
      return `<section class="panel">${messageBox('Private link missing', 'Open the full link from your report or claim confirmation.', 'warning')}<button type="button" data-go="home">Back to start</button></section>`;
    }

    let data = state.guest;
    try {
      if (!data || state.guestError) {
        data = await api(`/api/guest/access/${state.guestToken}`);
        state.guest = data;
        state.guestError = null;
      }
    } catch (err) {
      state.guestError = err.message;
      return `<section class="panel">
        <p class="eyebrow">Private page</p><h1>This link is not active</h1>
        <p>${esc(err.message)}</p>
        <div class="button-row"><button type="button" data-go="home">Start again</button><button type="button" class="secondary" data-go="help">Help</button></div>
      </section>`;
    }

    const autoWanted = params.get('verify') === '1' && !state.autoVerifyDone.has(state.guestToken)
      && !data.emailVerified && data.verificationMethod === 'email_link';
    if (autoWanted) {
      state.autoVerifyDone.add(state.guestToken);
      try {
        data = await api(`/api/guest/access/${state.guestToken}/verify`, { method: 'POST', body: { viaLink: true } });
        state.guest = data;
        toast('Email confirmed. Updates are on.', 'success');
      } catch (err) {
        toast('That link could not confirm the email. Enter the code instead.', 'warning');
      }
    }

    const purpose = data.purpose === 'claim' ? 'Claim' : 'Report';
    const verified = data.emailVerified;
    const status = data.claim ? claimChip(data.claim.status) : '';
    const statusText = data.claim
      ? esc(data.claim.message)
      : verified
        ? 'Your report is saved and updates are on.'
        : 'Your report is saved. Updates will appear here.';

    const verifyForm = !verified && data.verificationMethod === 'email_link'
      ? `<form id="verify-form" class="stack-form compact">
          <label for="verify-code">6-digit confirmation code</label>
          <input id="verify-code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code">
          <button type="submit">Confirm email</button>
          ${state.providers.emailDevMode && data.devCode ? `<p class="dev-code">Local dev code: <b>${esc(data.devCode)}</b></p>` : ''}
        </form>`
      : '';

    const emailNote = verified
      ? messageBox('Email confirmed', 'Updates are enabled for this link. You can revoke it at any time.', 'success')
      : data.email
        ? messageBox('Updates are off', data.purpose === 'claim'
          ? `Confirmation for ${esc(data.email)} is still needed. Nothing has been sent to staff yet.`
          : `Confirmation for ${esc(data.email)} is still needed. Updates will appear here after that.`, 'warning')
        : messageBox('Email-free report', 'No email was added. Updates will appear only on this page.', 'info');

    const updates = data.updates && data.updates.length
      ? `<ol class="updates">${data.updates.map((n) => `<li class="${n.read ? '' : 'unread'}"><p>${esc(n.message)}</p><time>${fmtDate(n.createdAt)}</time></li>`).join('')}</ol>`
      : emptyState('No updates yet', 'Status changes for this report or claim will appear here.');

    const claimStatus = data.claim
      ? `<section class="section-block"><div class="status-card"><div class="item-tags">${status}</div><p class="box-title">${statusText}</p>
          <p>${data.claim.handedOver ? 'The handover has been recorded. The case is closed.'
            : data.claim.status === 'approved' ? 'Pickup details are still being confirmed by the owner.'
            : data.claim.status === 'rejected' ? 'Ask the desk for details. A rejection reason is not shown here.'
            : verified ? 'Staff are reviewing the claim. It is not approved yet.' : 'Confirm your email to send this claim to staff.'}</p>
        </div></section>`
      : '';

    return `<section class="panel wide-panel">
      <p class="eyebrow">Private ${esc(purpose.toLowerCase())} page</p>
      <h1>${esc(data.item ? data.item.title : 'Your private page')}</h1>
      <p class="lede">${esc(statusText)}</p>
      <div class="item-tags">${status}${data.item ? statusChip(data.item.status) : ''}</div>
      ${emailNote}
      ${verifyForm}
      ${claimStatus}
      <div class="button-row"><button type="button" data-act="refresh-guest">Refresh</button><button type="button" class="secondary" data-act="revoke-link">Revoke this link</button></div>
      <p class="fine-print">Revoking stops this page and its updates. It does not undo a report or a verified claim.</p>
    </section>
    <section class="section-block">
      ${sectionHead('Updates', 'Status history', '<button type="button" class="text-link" data-act="refresh-guest">Refresh ' + icon('arrow') + '</button>')}
      ${updates}
    </section>`;
  }

  async function viewLogin() {
    const google = state.providers.google;
    const mock = state.providers.mock;
    const googleBlock = google
      ? '<button type="button" class="google-button" data-act="google">Continue with Google</button><p class="field-note">Use the account approved by the service owner.</p>'
      : messageBox('Google sign-in is not available here',
        'This public preview uses a temporary address. Use the localhost address registered with Google to sign in.', 'warning');
    const mockBlock = mock
      ? `<div class="demo-box">
          <p class="eyebrow">Local demo sign-in</p>
          <p>Only available while demo mode is on.</p>
          <form id="login-form" class="stack-form compact">
            <label>Email<input type="email" name="email" value="minji@deu.ac.kr" required></label>
            <button type="submit">Sign in with demo account</button>
          </form>
          <p class="fine-print">Accounts: minji@deu.ac.kr, jun@deu.ac.kr, staff@deu.ac.kr, admin@deu.ac.kr</p>
        </div>`
      : '<p class="field-note">Demo sign-in is off on public links. Guest browsing and reporting still work.</p>';

    return `<section class="auth-layout">
      <div class="panel auth-panel">
        <p class="eyebrow">Sign in</p>
        <h1>Return to your claims</h1>
        <p class="lede">Guests can already browse and report. Signing in keeps claims and alerts under your campus account.</p>
        ${googleBlock}
        ${mockBlock}
      </div>
      <aside class="auth-notes">
        <p class="eyebrow">Who this is for</p>
        <h2>Keep the record with you</h2>
        <p>Signed-in users can submit claims, see their real status, and receive alerts in the app.</p>
        <p>Staff use a separate review desk. Proof answers stay private.</p>
        <button type="button" class="text-link" data-go="help">Read how claims work ${icon('arrow')}</button>
      </aside>
    </section>`;
  }

  async function viewAlerts() {
    let data;
    try {
      data = await api('/api/notifications');
      state.unread = data.unread || 0;
    } catch (err) {
      return `<section class="panel">${messageBox('Alerts unavailable', err.message, 'warning')}<button type="button" data-act="retry">Try again</button></section>`;
    }
    const list = data.notifications.length
      ? `<ol class="updates">${data.notifications.map((n) => `<li class="${n.read ? '' : 'unread'}"><p>${esc(n.message)}</p><div class="button-row"><button type="button" class="text-link" data-go="detail" data-id="${n.itemId}">View item ${icon('arrow')}</button><time>${fmtDate(n.createdAt)}</time></div></li>`).join('')}</ol>`
      : emptyState('No alerts yet', 'Status changes about your claims and reports will appear here.');
    return `<section class="panel wide-panel">
      <p class="eyebrow">Alerts</p><h1>Updates on your items</h1>
      ${list}
      ${data.notifications.length ? '<button type="button" class="secondary" data-act="mark-read">Mark all as read</button>' : ''}
    </section>`;
  }

  async function viewClaims() {
    let claims;
    try {
      claims = (await api('/api/claims')).claims;
    } catch (err) {
      return `<section class="panel">${messageBox('Claims unavailable', err.message, 'warning')}<button type="button" data-act="retry">Try again</button></section>`;
    }
    const list = claims.length
      ? `<div class="claim-list">${claims.map((c) => `<article class="claim-row">
          <div class="item-tags">${claimChip(c.decision)}${statusChip(c.itemStatus)}</div>
          <h3><button type="button" data-go="detail" data-id="${c.itemId}">${esc(c.itemTitle)}</button></h3>
          <p>${esc(c.message)}</p><time>Submitted ${fmtDate(c.createdAt)}</time>
        </article>`).join('')}</div>`
      : emptyState('No claims yet', 'When you claim a found item, its real status will appear here.',
        '<button type="button" data-go="search">Browse found items</button>');
    return `<section class="panel wide-panel">
      <p class="eyebrow">Your claims</p><h1>Claim status</h1>
      <p class="lede">Status labels reflect the live record. Pickup is never confirmed by a label alone.</p>
      ${list}
    </section>`;
  }

  async function viewDesk() {
    let pending;
    let approved;
    let stats;
    try {
      [pending, approved, stats] = await Promise.all([
        api('/api/claims?decision=pending'),
        api('/api/claims?decision=approved'),
        api('/api/admin/stats')
      ]);
    } catch (err) {
      return `<section class="panel">${messageBox('Review desk unavailable', err.message, 'warning')}<button type="button" data-act="retry">Try again</button></section>`;
    }
    const byStatus = stats.byStatus || {};
    const open = (byStatus.Lost || 0) + (byStatus.Found || 0) + (byStatus['Claim Pending'] || 0);
    const pendingClaims = pending.claims;
    const awaiting = approved.claims.filter((c) => !c.handedOver);

    const reviewCards = pendingClaims.length
      ? pendingClaims.map((c) => `<form class="review-card${c.answerMatches ? '' : ' mismatch'}" data-review-id="${c.id}">
          <div class="review-head"><h3>${esc(c.itemTitle)}</h3>${claimChip('pending')}</div>
          <p><b>Claimant:</b> ${esc(c.claimant.name)} · ${esc(c.claimant.email)}</p>
          <p><b>Given answer:</b> ${esc(c.answer)} <span class="chip ${c.answerMatches ? 'chip-approved' : 'chip-returned'}">${c.answerMatches ? 'Matches' : 'Does not match'}</span></p>
          ${!c.answerMatches ? '<label>Override reason (required to approve anyway)<input name="overrideReason" maxlength="200"></label>' : ''}
          <label>Rejection reason (required if rejecting)<input name="reason" maxlength="200"></label>
          <div class="button-row">
            <button type="button" data-act="decide" data-decision="approve">Approve</button>
            <button type="button" class="secondary" data-act="decide" data-decision="reject">Reject</button>
          </div>
          <p class="fine-print">Only verified claims appear here. A mismatch cannot be approved without a recorded override.</p>
        </form>`).join('')
      : emptyState('No claims waiting', 'Verified claims will appear here for review.');

    const approvedCards = approved.claims.length
      ? approved.claims.map((c) => `<article class="review-card">
          <div class="review-head"><h3>${esc(c.itemTitle)}</h3>${claimChip('approved')}</div>
          <p><b>Claimant:</b> ${esc(c.claimant.name)}</p>
          ${c.handedOver
            ? '<p>Handover recorded. Case closed.</p>'
            : '<button type="button" data-act="handover" data-id="' + c.id + '" data-title="' + esc(c.itemTitle) + '">Record handover</button>'}
        </article>`).join('')
      : emptyState('No approved claims', 'Approved claims waiting for handover will appear here.');

    return `<section class="panel wide-panel">
      <p class="eyebrow">Staff review</p><h1>Claim desk</h1>
      <p class="lede">Review proof privately. Do not publish claimant details or answers.</p>
      <dl class="queue-summary">
        <div><dt>Active listings</dt><dd>${open}</dd></div>
        <div><dt>Claims to review</dt><dd>${pendingClaims.length}</dd></div>
        <div><dt>Awaiting handover</dt><dd>${awaiting.length}</dd></div>
      </dl>
      <p class="fine-print">Counts reflect this database only.</p>
      ${state.user && state.user.role === 'admin' ? '<button type="button" class="secondary" data-act="archive">Archive expired listings</button>' : ''}
    </section>
    <section class="section-block">
      ${sectionHead('Pending', 'Verified claims waiting', '')}
      ${reviewCards}
    </section>
    <section class="section-block">
      ${sectionHead('Approved', 'Handover queue', '')}
      ${approvedCards}
    </section>`;
  }

  async function viewHelp() {
    return `<section class="panel wide-panel">
      <p class="eyebrow">Help</p><h1>What to do next</h1>
      <p class="lede">FindU is a campus noticeboard with a private review desk. Here is what the service does today.</p>
    </section>
    <section class="section-block help-grid">
      <article><p class="eyebrow">Lost something</p><h2>Check the board, then report</h2>
        <p>Browse public listings and look for matching details. If you see a possible match, start a claim and answer the ownership question. You can sign in or use a guest claim where email confirmation is available.</p>
        <button type="button" data-go="search">Browse items</button>
      </article>
      <article><p class="eyebrow">Found something</p><h2>Report it without publishing proof</h2>
        <p>Report the item, general area, date, and a question only the owner should know. Your name, contact details, and the answer are not shown on the public board.</p>
        <button type="button" data-go="report" data-type="found">Report found</button>
      </article>
      <article><p class="eyebrow">Claim under review</p><h2>Wait for the real status</h2>
        <p>“Under review” means staff are checking it. “Approved” means a claim was accepted, but pickup details are still confirmed by the owner. “Returned” means handover was recorded.</p>
        <button type="button" data-go="claims">See my claims</button>
      </article>
      <article><p class="eyebrow">Pickup guidance</p><h2>Awaiting confirmed instructions</h2>
        <p>The desk location, opening hours, phone number, and what to bring have <b>not</b> been supplied and verified yet. Do not travel or share documents based on this page. Pickup details will be added here once the owner confirms them.</p>
      </article>
    </section>
    <section class="section-block">
      ${sectionHead('Not yet confirmed', 'Details we do not invent', '')}
      <ul class="placeholder-list">
        <li><b>Desk location and hours:</b> awaiting owner confirmation.</li>
        <li><b>Phone or email contact:</b> awaiting owner confirmation.</li>
        <li><b>Holding period and deletion rules:</b> awaiting owner decision.</li>
        <li><b>Pickup identity checks:</b> awaiting owner confirmation.</li>
      </ul>
    </section>`;
  }

  async function viewPrivacy() {
    return `<section class="panel wide-panel">
      <p class="eyebrow">Privacy</p><h1>What FindU keeps public</h1>
      <p class="lede">The public board is meant to help someone recognise an item without exposing the person who handed it in.</p>
    </section>
    <section class="section-block privacy-grid">
      <article><p class="eyebrow">On the board</p><h2>Visible to anyone</h2>
        <p>Item type, category, general area, date, uploaded photo if one was provided, and the ownership question for found items.</p>
      </article>
      <article><p class="eyebrow">Behind the desk</p><h2>Not shown publicly</h2>
        <p>Reporter names, email addresses, phone numbers, proof answers, claim details, and staff notes are not part of public listings.</p>
      </article>
      <article><p class="eyebrow">Guest links</p><h2>Private and revocable</h2>
        <p>A guest report or claim gives a long random link. Only a hash is stored on the server. Revoking the link turns off that page and its updates.</p>
      </article>
      <article><p class="eyebrow">Updates</p><h2>What email is used for</h2>
        <p>Where email delivery is configured, it is used to confirm control of an address for guest claims and to send the first report link. Ongoing status is shown in the app. If no provider is configured, the service says so plainly.</p>
      </article>
    </section>
    <section class="section-block">
      ${sectionHead('Still to decide', 'Owner decisions', '')}
      <ul class="placeholder-list">
        <li><b>Retention and deletion period:</b> awaiting owner decision.</li>
        <li><b>Approved campus email domains:</b> awaiting owner decision.</li>
        <li><b>Desk contact and pickup rules:</b> awaiting owner confirmation.</li>
      </ul>
    </section>`;
  }

  async function viewReportDone() {
    const r = state.createdReport;
    if (!r) return `<section class="panel">${messageBox('No report to show', 'Start a new report to see confirmation.', 'warning')}<button type="button" data-go="report" data-type="lost">Report an item</button></section>`;
    const matches = r.matches || [];
    return `<section class="panel wide-panel success-panel">
      <p class="eyebrow">Report saved</p>
      <h1>“${esc(r.item.title)}” is on the board</h1>
      <p class="lede">Your report was saved. ${matches.length ? `${matches.length} possible match${matches.length === 1 ? '' : 'es'} shown below.` : 'No likely matches yet. New listings may appear later.'}</p>
      ${matches.length ? `<div class="item-list">${matches.map(itemCard).join('')}</div>` : ''}
      <div class="next-list"><p class="eyebrow">Next steps</p><ol>
        <li>Check the listing for any matching details.</li>
        <li>If you lost it, open the item and start a claim.</li>
        <li>Alerts will show status changes on your account.</li>
      </ol></div>
      <div class="button-row"><button type="button" data-go="detail" data-id="${r.item.id}">View listing</button><button type="button" class="secondary" data-go="report" data-type="${r.item.type}">Report another</button></div>
    </section>`;
  }

  async function viewClaimDone() {
    const c = state.createdClaim;
    if (!c) return `<section class="panel">${messageBox('No claim to show', 'Find an item and start a claim.', 'warning')}<button type="button" data-go="search">Browse items</button></section>`;
    return `<section class="panel wide-panel success-panel">
      <p class="eyebrow">Claim sent</p>
      <h1>Your claim for “${esc(c.item.title)}” was sent</h1>
      <p class="lede">It is waiting for staff review. It is not approved, and pickup is not arranged yet.</p>
      <div class="next-list"><p class="eyebrow">What happens next</p><ol>
        <li>Staff compare your answer privately with the expected answer.</li>
        <li>You will see the real status under My claims and Alerts.</li>
        <li>Pickup details are only added after the owner confirms them.</li>
      </ol></div>
      <div class="button-row"><button type="button" data-go="claims">See my claims</button><button type="button" class="secondary" data-go="help">How claims work</button></div>
    </section>`;
  }

  // ---------- actions

  async function copyText(text, inputId) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Link copied.', 'success');
    } catch (_err) {
      const input = document.getElementById(inputId);
      if (input) {
        input.focus();
        input.select();
      }
      toast('Select and copy the highlighted link.', 'info');
    }
  }

  async function handleAction(el) {
    const act = el.dataset.act;
    try {
      if (act === 'logout') {
        await api('/api/auth/logout', { method: 'POST', body: {} });
        state.user = null;
        state.unread = 0;
        go('home');
        toast('Signed out.', 'success');
        return;
      }
      if (act === 'google') {
        if (!state.providers.google) return;
        window.location.assign('/api/auth/google');
        return;
      }
      if (act === 'retry') {
        state.guest = null;
        render();
        return;
      }
      if (act === 'clear-filters') {
        state.filters = { q: '', category: '', type: '', from: '', to: '' };
        render();
        return;
      }
      if (act === 'copy-link') {
        copyText(state.createdAccess ? state.createdAccess.link : '', 'guest-link-value');
        return;
      }
      if (act === 'refresh-guest') {
        state.guest = null;
        render();
        return;
      }
      if (act === 'revoke-link') {
        if (!confirmAction('Turn off this private link and stop its updates?')) return;
        await api(`/api/guest/access/${state.guestToken}/revoke`, { method: 'POST', body: {} });
        state.guest = null;
        go('home');
        toast('Private link revoked.', 'success');
        return;
      }
      if (act === 'mark-read') {
        await api('/api/notifications/read-all', { method: 'POST', body: {} });
        state.unread = 0;
        render();
        toast('Alerts marked as read.', 'success');
        return;
      }
      if (act === 'decide') {
        const form = el.closest('form[data-review-id]');
        if (!form) return;
        const id = form.dataset.reviewId;
        const decision = el.dataset.decision;
        const reason = clean(form.elements.reason ? form.elements.reason.value : '');
        const override = clean(form.elements.overrideReason ? form.elements.overrideReason.value : '');
        const title = form.querySelector('h3') ? form.querySelector('h3').textContent : 'this claim';
        if (decision === 'reject') {
          if (!reason) return toast('Give a rejection reason first.', 'warning');
          if (!confirmAction(`Reject the claim for ${title}? The claimant will only be told it was not approved.`)) return;
        } else {
          const mismatch = form.classList.contains('mismatch');
          if (mismatch && !override) return toast('Record an override reason to approve a mismatched answer.', 'warning');
          if (!confirmAction(mismatch
            ? `The answer does not match. Approve ${title} anyway and record an override?`
            : `Approve the claim for ${title}? The item will no longer be open for claims.`)) return;
        }
        const body = { decision, reason: decision === 'reject' ? reason : '' };
        if (decision === 'approve' && override) body.overrideReason = override;
        await api(`/api/claims/${id}/decision`, { method: 'POST', body });
        render();
        toast(decision === 'approve' ? 'Claim approved.' : 'Claim rejected.', 'success');
        return;
      }
      if (act === 'handover') {
        const title = el.dataset.title || 'this item';
        if (!confirmAction(`Record handover for ${title}? This closes the case.`)) return;
        await api(`/api/claims/${el.dataset.id}/handover`, { method: 'POST', body: {} });
        render();
        toast('Handover recorded.', 'success');
        return;
      }
      if (act === 'archive') {
        if (!confirmAction('Archive items past their holding period?')) return;
        const r = await api('/api/admin/archive', { method: 'POST', body: {} });
        render();
        toast(r.archived ? `Archived ${r.archived} item(s).` : 'Nothing needed archiving.', 'success');
      }
    } catch (err) {
      toast(err.message, 'warning');
    }
  }

  document.addEventListener('click', (e) => {
    const goEl = e.target.closest('[data-go]');
    if (goEl) {
      e.preventDefault();
      go(goEl.dataset.go, { type: goEl.dataset.type, id: goEl.dataset.id, token: goEl.dataset.token });
      return;
    }
    const actionEl = e.target.closest('[data-act]');
    if (actionEl) {
      e.preventDefault();
      handleAction(actionEl);
    }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    e.preventDefault();
    try {
      if (form.id === 'login-form') {
        const data = new FormData(form);
        const r = await api('/api/auth/login', {
          method: 'POST', body: { email: clean(data.get('email')), password: 'demo1234' }
        });
        state.user = r.user;
        go('home');
        toast(`Signed in as ${r.user.name}.`, 'success');
        return;
      }

      if (form.id === 'filter-form') {
        const data = new FormData(form);
        state.filters = {
          q: clean(data.get('q')), category: clean(data.get('category')),
          type: clean(data.get('type')), from: clean(data.get('from')), to: clean(data.get('to'))
        };
        render();
        return;
      }

      if (form.id === 'report-form') {
        // Keep signed-in reports attached to the account; guests get a capability link.
        const endpoint = state.user ? '/api/items' : '/api/guest/reports';
        const r = await api(endpoint, { method: 'POST', body: new FormData(form) });
        if (state.user) {
          state.createdReport = r;
          go('reportDone');
          toast('Report saved.', 'success');
        } else {
          state.guestToken = r.access.token;
          state.createdAccess = Object.assign({}, r.access, { message: r.message });
          state.guest = null;
          go('accessIntro');
          toast('Private link saved.', 'success');
        }
        return;
      }

      if (form.id === 'claim-form') {
        const data = new FormData(form);
        const id = form.dataset.id;
        const r = await api(`/api/items/${id}/claims`, {
          method: 'POST', body: { answer: clean(data.get('answer')) }
        });
        let item = { title: 'your item' };
        try { item = (await api(`/api/public/items/${id}`)).item; } catch (_err) { /* keep fallback */ }
        state.createdClaim = { claim: r.claim, item };
        go('claimDone');
        toast('Claim sent for review.', 'success');
        return;
      }

      if (form.id === 'guest-claim-form') {
        const data = new FormData(form);
        const r = await api('/api/guest/claims', {
          method: 'POST',
          body: {
            itemId: Number(form.dataset.id),
            answer: clean(data.get('answer')),
            name: clean(data.get('name')),
            email: clean(data.get('email'))
          }
        });
        state.guestToken = r.access.token;
        state.createdAccess = Object.assign({}, r.access, { message: r.message });
        state.guest = null;
        go('accessIntro');
        toast('Private claim link saved.', 'success');
        return;
      }

      if (form.id === 'verify-form') {
        const data = new FormData(form);
        const r = await api(`/api/guest/access/${state.guestToken}/verify`, {
          method: 'POST', body: { code: clean(data.get('code')) }
        });
        state.guest = r;
        render();
        toast(r.message || 'Email confirmed.', 'success');
      }
    } catch (err) {
      toast(err.message, 'warning');
    }
  });

  async function start() {
    try {
      const providers = await api('/api/auth/providers');
      state.providers = Object.assign(state.providers, providers);
    } catch (_err) { /* keep safe defaults */ }

    try {
      const me = await api('/api/me');
      state.user = me.user;
    } catch (_err) {
      state.user = null;
    }

    if (googleReturn && state.user) toast('Signed in. Welcome back.', 'success');
    await render();
  }

  start();
})();
