// FindU frontend: plain JavaScript, no build step. Guest-first, calm and accessible.
(function () {
  'use strict';

  const main = document.getElementById('main');
  const nav = document.getElementById('nav');
  const msg = document.getElementById('msg');

  const CATS = ['Electronics', 'Wallet or card', 'Keys', 'Bag', 'Clothing', 'Other'];
  const LABELS = {
    Lost: 'Lost',
    Found: 'Found',
    'Claim Pending': 'Under review',
    Claimed: 'Approved · handover pending',
    Returned: 'Returned',
    Archived: 'Archived',
    pending: 'Under review',
    approved: 'Approved · handover pending',
    rejected: 'Not approved'
  };
  const STATUS_HINT = {
    Lost: 'Open. The owner is still looking for it.',
    Found: 'Open. Claims can be submitted, but no handover has been arranged.',
    'Claim Pending': 'A claim is being reviewed. No handover is confirmed.',
    Claimed: 'A claim was approved. Handover details are still being confirmed.',
    Returned: 'Handover recorded. The case is closed.',
    Archived: 'Kept for records. No longer active.'
  };
  const STATUS_CLASS = {
    Lost: 'lost', Found: 'found', 'Claim Pending': 'review', Claimed: 'approved',
    Returned: 'returned', Archived: 'neutral', pending: 'review', approved: 'approved', rejected: 'returned'
  };
  const STATUS_ICON = {
    Lost: 'pin', Found: 'inbox', 'Claim Pending': 'clock', Claimed: 'check',
    Returned: 'check', Archived: 'lock', pending: 'clock', approved: 'check', rejected: 'close'
  };

  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"></circle><path d="M16.5 16.5 21 21"></path>',
    inbox: '<path d="M3 13h5l2 3h4l2-3h5v7H3z"></path><path d="m3 13 2-7h14l2 7"></path>',
    shield: '<path d="M12 3 5 6v5c0 4 2.8 7.4 7 9 4.2-1.6 7-5 7-9V6z"></path><path d="m9 12 2 2 4-4"></path>',
    clock: '<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
    doc: '<path d="M6 3h8l4 4v14H6z"></path><path d="M14 3v5h4M9 13h6M9 17h4"></path>',
    arrow: '<path d="M5 12h13M13 6l6 6-6 6"></path>',
    info: '<circle cx="12" cy="12" r="9"></circle><path d="M12 11v5M12 8h.01"></path>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path>',
    pin: '<path d="M12 21s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12z"></path><circle cx="12" cy="9" r="2.5"></circle>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M7 3v4M17 3v4M3 10h18"></path>',
    chevron: '<path d="m6 9 6 6 6-6"></path>',
    close: '<path d="M6 6l12 12M18 6 6 18"></path>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"></path>',
    sun: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path>',
    moon: '<path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5z"></path>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"></rect><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"></path>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"></path>',
    check: '<path d="m5 12 4.5 4.5L19 7"></path>',
    alert: '<path d="M12 4 2.8 20h18.4z"></path><path d="M12 10v4M12 17h.01"></path>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.2"></path><path d="M20 5v6h-6"></path>',
    grid: '<rect x="3" y="3" width="8" height="8" rx="1"></rect><rect x="13" y="3" width="8" height="8" rx="1"></rect><rect x="3" y="13" width="8" height="8" rx="1"></rect><rect x="13" y="13" width="8" height="8" rx="1"></rect>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"></path><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"></path>',
    plus: '<path d="M12 5v14M5 12h14"></path>',
    'magnifying-plus': '<circle cx="10.5" cy="10.5" r="6.5"></circle><path d="M15.5 15.5 21 21M8 10.5h5M10.5 8v5"></path>'
  };

  const state = {
    user: null,
    view: 'home',
    id: null,
    unread: 0,
    providers: { google: false, mock: false, email: false, emailConfigured: false, emailDevMode: false },
    bootstrapAvailable: false,
    guestToken: null,
    guest: null,
    guestError: null,
    guestRevoked: false,
    revokedItemId: null,
    autoVerifyDone: new Set(),
    createdAccess: null,
    createdReport: null,
    createdClaim: null,
    reportType: 'lost',
    reportStep: 0,
    reportDraft: null,
    reportFile: null,
    reportPhotoUrl: null,
    deskTab: 'overview',
    deskClaimFilter: 'pending',
    deskItemFilter: 'all',
    deskLinkFilter: 'all',
    deskAuditFilter: '',
    adminTab: 'overview',
    adminManageSection: 'items',
    deskManageSection: 'claims',
    adminClaimFilter: 'all',
    adminItemFilter: 'all',
    adminHandoverFilter: 'all',
    adminLinkFilter: 'all',
    adminAuditFilter: '',
    selectedClaimId: null,
    claimsAll: [],
    viewMode: 'grid',
    filters: { q: '', category: '', type: '', from: '', to: '', location: '' }
  };

  const pendingRequests = new Set();
  let renderGeneration = 0;

  const params = new URLSearchParams(location.search);
  const googleReturn = params.get('login') === 'success';
  const guestMatch = location.pathname.match(/^\/guest\/([A-Za-z0-9_-]{43})\/?$/);
  if (guestMatch) {
    state.guestToken = guestMatch[1];
    state.view = 'guest';
  }

  // Central route parser: converts the current browser URL into the app view name.
  function viewFromLocation() {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';

    if (path === '/login') return 'login';
    if (path === '/admin') return 'admin';
    if (path === '/desk' || path === '/staff') return 'desk';
    if (path === '/browse' || path === '/items' || path === '/search') return 'search';
    if (path === '/help') return 'help';
    if (path === '/privacy') return 'privacy';
    if (path === '/report/lost') {
      state.reportType = 'lost';
      return 'report';
    }
    if (path === '/report/found') {
      state.reportType = 'found';
      return 'report';
    }
    return 'home';
  }

  // Convert a view name (and options) into a browser URL path for history.pushState.
  function viewToPath(view, opts) {
    const o = opts || {};
    if (view === 'login') return '/login';
    if (view === 'admin') return '/admin';
    if (view === 'desk') return '/desk';
    if (view === 'search') return '/browse';
    if (view === 'report') return `/report/${o.type || state.reportType || 'lost'}`;
    if (view === 'help') return '/help';
    if (view === 'privacy') return '/privacy';
    if (view === 'home') return '/';
    return null;
  }

  // ---------- small helpers

  function reduceMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function icon(name, extraClass) {
    const cls = ['ico', extraClass || ''].filter(Boolean).join(' ');
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] || ICONS.info}</svg>`;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[ch]);
  }

  function clean(value) {
    return String(value == null ? '' : value).trim();
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function todayString() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function shiftDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function parseDate(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function fmtDate(value) {
    if (!value) return 'Date not given';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
      if (m) return fmtDate(new Date(Number(m[1]), Number(m[2])-1, Number(m[3])));
      return String(value);
    }
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function fmtDateTime(value) {
    if (!value) return 'Date not given';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return fmtDate(value);
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function ageText(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Unknown';
    const mins = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    const days = Math.floor(hrs / 24);
    return days < 30 ? `${days}d` : `${Math.floor(days / 30)}mo`;
  }

  function storeGet(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_err) { return fallback; }
  }

  function storeSet(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (_err) { /* storage unavailable */ }
  }

  function storeRemove(key) {
    try { window.localStorage.removeItem(key); } catch (_err) { /* storage unavailable */ }
  }

  function toast(text, kind, action) {
    const glyph = kind === 'warning' ? icon('alert') : kind === 'success' ? icon('check') : icon('info');
    msg.innerHTML = `${glyph}<span>${esc(text)}</span>${action ? `<button type="button" class="toast-action" data-act="${esc(action.act)}">${esc(action.label)}</button>` : ''}`;
    msg.dataset.kind = kind || 'info';
    msg.setAttribute('aria-live', 'polite');
    msg.classList.add('show');
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => msg.classList.remove('show'), 4000);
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
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controller) pendingRequests.add(controller);
    try {
      const init = { method, headers, body, credentials: 'same-origin' };
      if (controller) init.signal = controller.signal;
      const res = await fetch(url, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `Request failed (${res.status})`);
        err.api = true;
        throw err;
      }
      return data;
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('Request cancelled.');
      if (err && err.api) throw err;
      throw new Error('We could not reach FindU. Check your connection and try again.');
    } finally {
      if (controller) pendingRequests.delete(controller);
    }
  }

  function withBusy(button) {
    if (!button) return () => {};
    let label = button.querySelector(':scope > .btn-label');
    if (!label) {
      label = document.createElement('span');
      label.className = 'btn-label';
      while (button.firstChild) label.appendChild(button.firstChild);
      button.appendChild(label);
    }
    if (!button.querySelector(':scope > .loading-spinner')) {
      label.insertAdjacentHTML('afterend', '<span class="loading-spinner" aria-hidden="true"></span>');
    }
    button.classList.add('loading');
    button.setAttribute('aria-busy', 'true');
    button.disabled = true;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      button.classList.remove('loading');
      button.removeAttribute('aria-busy');
      button.disabled = false;
      const spinner = button.querySelector(':scope > .loading-spinner');
      if (spinner) spinner.remove();
    };
  }

  function celebrate() {
    if (reduceMotion()) return;
    const layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 60; i += 1) {
      const bit = document.createElement('span');
      bit.style.setProperty('--x', `${Math.random() * 100}%`);
      bit.style.setProperty('--d', `${1350 + Math.random() * 150}ms`);
      bit.style.setProperty('--delay', `${Math.random() * 150}ms`);
      bit.style.setProperty('--tilt', `${Math.random() * 240 - 120}deg`);
      layer.appendChild(bit);
    }
    document.body.appendChild(layer);
    window.setTimeout(() => layer.remove(), 1700);
  }

  function checkMark() {
    return `<span class="check-mark${reduceMotion() ? ' no-motion' : ''}">${icon('check')}</span>`;
  }

  let activeDialog = null;

  function openDialog(options) {
    const o = options || {};
    if (activeDialog) activeDialog.finish(false, '');
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const scrim = document.createElement('div');
      scrim.className = 'dialog-scrim';
      scrim.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby="dialog-message">
        <div class="dialog-head">${icon(o.danger ? 'alert' : 'info')}<h2 id="dialog-title">${esc(o.title || 'Please confirm')}</h2></div>
        <p id="dialog-message">${esc(o.message || '')}</p>
        ${o.requireReason ? `<label class="dialog-reason">${esc(o.reasonLabel || 'Reason')}
          <input class="dialog-reason-input" type="text" maxlength="200" autocomplete="off" required placeholder="Type a reason" value="${esc(o.reasonValue || '')}">
        </label><p class="dialog-error" hidden>Please type a reason before continuing.</p>` : ''}
        <div class="dialog-actions">
          <button type="button" class="secondary dialog-cancel">${esc(o.cancelLabel || 'Cancel')}</button>
          <button type="button" class="dialog-confirm${o.danger ? ' danger' : ''}">${esc(o.confirmLabel || 'Confirm')}</button>
        </div>
      </div>`;
      document.body.appendChild(scrim);
      const dialog = scrim.querySelector('.dialog');
      const cancel = scrim.querySelector('.dialog-cancel');
      const confirm = scrim.querySelector('.dialog-confirm');
      const reasonInput = scrim.querySelector('.dialog-reason-input');
      const errorText = scrim.querySelector('.dialog-error');

      function finish(ok, reason) {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKey, true);
        scrim.removeEventListener('mousedown', onScrim);
        cancel.removeEventListener('click', onCancel);
        confirm.removeEventListener('click', onConfirm);
        activeDialog = null;
        scrim.remove();
        if (previousFocus && typeof previousFocus.focus === 'function') {
          try { previousFocus.focus({ preventScroll: true }); } catch (_err) { previousFocus.focus(); }
        }
        resolve({ ok: Boolean(ok), reason: clean(reason) });
      }
      function onCancel() { finish(false, ''); }
      function onConfirm() {
        if (o.requireReason) {
          const reason = reasonInput ? clean(reasonInput.value) : '';
          if (!reason) {
            if (errorText) errorText.hidden = false;
            if (reasonInput) reasonInput.focus();
            return;
          }
          finish(true, reason);
          return;
        }
        finish(true, '');
      }
      function onScrim(e) { if (e.target === scrim) finish(false, ''); }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false, ''); return; }
        if (e.key !== 'Tab') return;
        const focusables = Array.from(dialog.querySelectorAll('button:not([disabled]), input:not([disabled])'));
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      let settled = false;
      cancel.addEventListener('click', onCancel);
      confirm.addEventListener('click', onConfirm);
      scrim.addEventListener('mousedown', onScrim);
      document.addEventListener('keydown', onKey, true);
      activeDialog = { finish };
      if (reasonInput) reasonInput.focus(); else confirm.focus();
    });
  }

  // ---------- illustrations and shared components

  // Stable, deterministic category -> local illustrative photo mapping.
  // These are illustrations only, never evidence of a real reported item.
  const CATEGORY_ART = {
    'Wallet or card': '/images/wallet.jpg',
    'Keys': '/images/keys.jpg',
    'Electronics': '/images/electronics.jpg',
    'Bag': '/images/bag.jpg',
    'Clothing': '/images/scarf.jpg',
    'Other': '/images/generic.jpg'
  };
  const TITLE_ART = [
    [/wallet|card|purse/, '/images/wallet.jpg'],
    [/key/, '/images/keys.jpg'],
    [/charger|charging|cable|adapter|phone/, '/images/electronics.jpg'],
    [/backpack|rucksack|bag/, '/images/bag.jpg'],
    [/earbud|headphone|airpod/, '/images/earbuds.jpg'],
    [/scarf/, '/images/scarf.jpg'],
    [/student|id\s?card|idcard/, '/images/idcard.jpg']
  ];

  function artFor(category, title) {
    const cat = String(category || '');
    if (CATEGORY_ART[cat]) return CATEGORY_ART[cat];
    const text = String(title || '').toLowerCase();
    for (const [re, url] of TITLE_ART) {
      if (re.test(text)) return url;
    }
    return '/images/generic.jpg';
  }

  function itemArt(category, title, type) {
    const url = artFor(category, title);
    const label = String(category || title || 'item');
    return `<img class="item-art" src="${url}" alt="Illustrative category image for ${esc(label)}. Not a photo of the reported item." loading="lazy" data-is-art="1">`;
  }

  function artBadge() {
    return '<span class="chip chip-art" title="Illustrative category image, not the reported item">Illustrative</span>';
  }

  function statusChip(status) {
    const label = LABELS[status] || String(status || 'Unknown');
    const cls = STATUS_CLASS[status] || 'neutral';
    return `<span class="chip chip-${cls} status-chip" aria-live="polite">${icon(STATUS_ICON[status] || 'info')}<span>${esc(label)}</span></span>`;
  }

  function claimChip(decision) { return statusChip(decision); }

  function crumbs(items) {
    const list = (items || []).map((entry, index) => {
      const last = index === (items.length - 1);
      const label = typeof entry === 'string' ? entry : entry.label;
      if (last || !entry || typeof entry === 'string') {
        return `<li aria-current="${last ? 'page' : 'false'}"><span>${esc(label)}</span></li>`;
      }
      const attrs = Object.keys(entry).filter((k) => k !== 'label').map((k) => `data-${k}="${esc(entry[k])}"`).join(' ');
      return `<li><button type="button" ${attrs}>${esc(label)}</button></li>`;
    }).join('');
    return `<nav class="crumbs" aria-label="Breadcrumb"><ol>${list}</ol></nav>`;
  }

  function messageBox(title, text, kind) {
    return `<div class="message-box ${kind || 'info'}">
      <p class="box-title">${esc(title)}</p><p>${esc(text)}</p></div>`;
  }

  function emptyState(title, text, actionHtml) {
    return `<div class="empty-state">
      <span class="empty-state-icon" aria-hidden="true">${icon('inbox')}</span>
      <div class="empty-state-body">
        <p class="empty-title">${esc(title)}</p>
        <p>${esc(text)}</p>
        ${actionHtml ? `<div class="button-row">${actionHtml}</div>` : ''}
      </div>
    </div>`;
  }

  function sectionHead(eyebrow, title, actionHtml) {
    return `<div class="section-head"><div><p class="eyebrow">${esc(eyebrow)}</p><h2>${esc(title)}</h2></div>${actionHtml || ''}</div>`;
  }

  function matchNote(item) {
    if (!item.matchReasons || !item.matchReasons.length) return '';
    return `<p class="match-note">${icon('info')}<span>May match your search: ${esc(item.matchReasons.join(' · '))}</span></p>`;
  }

  function itemCard(item, mode) {
    const isFallback = !item.photoUrl;
    const photo = item.photoUrl
      ? `<img class="thumb" src="${esc(item.photoUrl)}" alt="Photo of reported item" loading="lazy" data-report-photo="1">`
      : itemArt(item.category, item.title, item.type);
    const demo = item.demo ? '<span class="chip chip-demo">Example</span>' : '';
    const match = item.matchReasons && item.matchReasons.length
      ? `<span class="chip chip-match">${icon('info')}<span>Possible match</span></span>`
      : '';
    const ago = ageText(item.createdAt || item.eventDate);
    return `<article class="item-card ${mode === 'list' ? 'card-list' : 'card-grid'}">
      <div class="card-media">${photo}
        <div class="media-badges">${statusChip(item.status)}${isFallback ? artBadge() : ''}</div>
        ${match ? `<div class="media-match">${match}</div>` : ''}
      </div>
      <div class="item-body">
        <div class="item-tags">${demo}</div>
        <h3><a class="card-title-link" href data-go="detail" data-id="${item.id}" ${item.demo ? 'aria-label="Sample listing, not a real report"' : ''} >${esc(item.title)}</a><button type="button" data-go="detail" data-id="${item.id}" class="card-title-button">${esc(item.title)}</button></h3>
        <div class="item-meta">
          <span class="meta-chip">${icon('category')}<span>${esc(item.category)}</span></span>
          <span class="meta-chip">${icon('pin')}<span>${esc(item.location || 'Area not given')}</span></span>
          <span class="meta-chip">${icon('clock')}<span>${esc(fmtDate(item.eventDate))}</span></span>
        </div>
        ${matchNote(item)}
        <div class="card-foot"><time>${esc(ago)} ago</time><span class="view-hint">View details →</span></div>
      </div>
    </article>`;
  }

  function combo(name, label, options, selected, placeholder, description) {
    const opts = (options || []).map((o) => (typeof o === 'string'
      ? { value: o, label: o, description: '' }
      : { value: String(o.value || ''), label: String(o.label || o.value || ''), description: String(o.description || '') }));
    const value = String(selected || '');
    const current = opts.find((o) => o.value === value);
    const id = `combo-${String(name).replace(/[^A-Za-z0-9_-]/g, '')}`;
    return `<div class="combo field" data-combo="${esc(name)}">
      <span class="field-label" id="${id}-label">${esc(label)}</span>
      <input type="hidden" name="${esc(name)}" value="${esc(value)}">
      <button type="button" class="combo-trigger" data-act="combo-toggle" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${id}-label">
        <span class="combo-value">${esc(current ? current.label : (placeholder || 'Choose one'))}</span>${icon('chevron')}
      </button>
      <div class="combo-pop" hidden>
        <input type="search" class="combo-search" aria-label="Search ${esc(label)}" placeholder="Type to filter" autocomplete="off">
        <div class="combo-list" role="listbox" aria-labelledby="${id}-label">
          ${opts.map((o) => `<div class="combo-option" role="option" tabindex="-1" data-act="combo-option" data-value="${esc(o.value)}" aria-selected="${o.value === value}">
            <span class="combo-option-label">${esc(o.label)}</span>${o.description ? `<span class="combo-option-desc">${esc(o.description)}</span>` : ''}
          </div>`).join('')}
        </div>
        <p class="combo-empty" hidden>No matching options</p>
      </div>
      ${description ? `<span class="field-note">${esc(description)}</span>` : ''}
    </div>`;
  }

  function calendarMarkup(root) {
    const y = Number(root.dataset.cursorY);
    const m = Number(root.dataset.cursorM);
    const selected = root.dataset.value || '';
    const now = new Date();
    const future = y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth() + 1);
    const first = new Date(y, m - 1, 1);
    const start = (first.getDay() + 6) % 7;
    const days = new Date(y, m, 0).getDate();
    const names = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
    const cells = [];
    for (let i = 0; i < start; i += 1) cells.push('<span class="date-blank" aria-hidden="true"></span>');
    for (let d = 1; d <= days; d += 1) {
      const iso = `${y}-${pad(m)}-${pad(d)}`;
      const isFuture = new Date(y, m - 1, d) > new Date(now.getFullYear(), now.getMonth(), now.getDate());
      cells.push(`<button type="button" class="date-day${iso === selected ? ' selected' : ''}" role="gridcell" data-act="date-day" data-date="${iso}" aria-selected="${iso === selected}"${isFuture ? ' disabled' : ''}>${d}</button>`);
    }
    return `<div class="date-head">
        <button type="button" class="icon-button" data-act="date-month" data-delta="-1" aria-label="Previous month">${icon('chevron')}</button>
        <span class="date-month-label">${first.toLocaleString(undefined, { month: 'long', year: 'numeric' })}</span>
        <button type="button" class="icon-button" data-act="date-month" data-delta="1" aria-label="Next month"${future ? ' disabled' : ''}>${icon('chevron')}</button>
      </div>
      <div class="date-grid" role="grid" aria-label="Choose a date">${names.map((n) => `<span class="date-dow" aria-hidden="true">${n}</span>`).join('')}${cells.join('')}</div>
      <div class="date-quick">
        <button type="button" data-act="date-quick" data-kind="today">Today</button>
        <button type="button" data-act="date-quick" data-kind="yesterday">Yesterday</button>
        <button type="button" data-act="date-quick" data-kind="week">Last 7 days</button>
      </div>`;
  }

  function dateField(name, label, value) {
    const v = parseDate(value) ? value : '';
    const initial = parseDate(v) || new Date();
    const y = initial.getFullYear();
    const m = initial.getMonth() + 1;
    return `<div class="date-field field" data-date-field="${esc(name)}" data-value="${esc(v)}" data-cursor-y="${y}" data-cursor-m="${m}">
      <span class="field-label">${esc(label)}</span>
      <input type="hidden" name="${esc(name)}" value="${esc(v)}">
      <button type="button" class="date-trigger" data-act="date-toggle" aria-haspopup="dialog" aria-expanded="false">
        ${icon('calendar')}<span class="date-value">${v ? esc(fmtDate(v)) : 'Choose a date'}</span>${icon('chevron')}
      </button>
      <div class="date-pop" hidden></div>
      <span class="field-note">Past dates can be selected.</span>
    </div>`;
  }

  // ---------- rendering shell

  let revealObserver = null;

  function setupReveal() {
    const nodes = Array.from(main.querySelectorAll('.reveal'));
    if (revealObserver) { revealObserver.disconnect(); revealObserver = null; }
    if (reduceMotion() || !('IntersectionObserver' in window)) {
      nodes.forEach((node) => node.classList.add('is-visible'));
      return;
    }
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    nodes.forEach((node) => revealObserver.observe(node));
  }

  function animateCounts() {
    const nodes = Array.from(main.querySelectorAll('[data-count]'));
    const runners = [];

    nodes.forEach((node) => {
      const target = Number(node.dataset.count);
      if (!Number.isFinite(target) || target < 0) return;
      const suffix = String(node.textContent || '').replace(/^[0-9.]+/, '');
      const show = (value) => { node.textContent = `${value}${suffix}`; };
      const run = () => {
        if (reduceMotion() || !window.requestAnimationFrame) { show(target); return; }
        const start = performance.now();
        const duration = 850;
        show(0);
        const frame = (now) => {
          const progress = Math.min(1, (now - start) / duration);
          show(Math.round(target * progress));
          if (progress < 1 && node.isConnected) window.requestAnimationFrame(frame);
          else show(target);
        };
        window.requestAnimationFrame(frame);
      };
      runners.push({ node, run });
    });

    if (!runners.length) return;
    if (reduceMotion() || !('IntersectionObserver' in window)) {
      runners.forEach(({ run }) => run());
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const match = runners.find(({ node }) => node === entry.target);
        observer.unobserve(entry.target);
        if (match) match.run();
      });
    }, { threshold: 0.4 });
    runners.forEach(({ node }) => observer.observe(node));
  }

  function drawNav() {
    const signedIn = Boolean(state.user);
  const __isAdmin = (state.user && state.user.role === "admin");
    const links = signedIn
      ? [
        { view: 'search', label: 'Browse' },
        { view: 'reports', label: 'My report' },
        ...(isStaff() ? [{ view: 'desk', label: 'Staff desk' }] : []),
        ...(__isAdmin ? [{ view: 'admin', label: 'Admin panel' }] : []),
        ...(state.bootstrapAvailable ? [{ act: 'bootstrap', label: 'Bootstrap' }] : []),
        { view: 'help', label: 'Help' }
      ]
      : [
        { view: 'search', label: 'Browse' },
        { act: 'how', label: 'How it works' },
        ...(state.bootstrapAvailable ? [{ act: 'bootstrap', label: 'Bootstrap' }] : []),
        { view: 'help', label: 'Help' }
      ];
    const firstName = signedIn ? clean(state.user.name || '').split(/\s+/)[0] || 'there' : '';

    nav.innerHTML = links.map((link) => {
      const current = link.view && state.view === link.view ? ' aria-current="page"' : '';
      const attrs = link.view ? `data-go="${link.view}"` : `data-act="${link.act}"`;
      return `<button type="button" ${attrs}${current}>${esc(link.label)}</button>`;
    }).join('') + (signedIn
      ? `<button type="button" class="nav-name" data-act="account-menu" aria-haspopup="menu" aria-expanded="false" title="Switch demo account">${esc(firstName)}${icon('chevron')}</button><button type="button" data-act="logout">Sign out</button>`
      : '<button type="button" data-go="login">Sign in</button><button type="button" class="nav-report" data-go="report" data-type="lost">Report an item</button>');

    // Signed-in staff get Staff desk from the synced nav; signed-out visitors keep the drawer shortcut.
    const drawerStaff = document.getElementById('drawer-staff');
    if (drawerStaff) drawerStaff.hidden = signedIn;
    const drawerAccount = document.getElementById('drawer-account');
    if (drawerAccount) drawerAccount.hidden = !signedIn;
  }

  let accountAnchor = null;

  function accountMenuMarkup() {
    const name = state.user ? state.user.name : 'Signed-in user';
    // Demo role switching is a local capability only. A public host must never
    // render admin/staff shortcuts in the account menu, even for a real sign-in.
    const demo = state.providers.mock
      ? `<button type="button" role="menuitem" data-act="demo-login" data-email="min-ji@campus.edu">Student<small>min-ji@campus.edu</small></button>
         <button type="button" role="menuitem" data-act="demo-login" data-email="staff@campus.edu">Staff<small>staff@campus.edu</small></button>
         <button type="button" role="menuitem" data-act="demo-login" data-email="admin@deu.ac.kr">Full admin<small>admin@deu.ac.kr</small></button>`
      : '<p class="fine-print">Demo role switching is unavailable on public links.</p>';
    return `<p class="account-pop-head">Signed in as ${esc(name)}</p>
      ${demo}
      <button type="button" role="menuitem" data-act="logout">Sign out</button>`;
  }

  function openAccountMenu(anchor) {
    const pop = document.getElementById('account-pop');
    if (!pop || !state.user) return;
    closeAccountMenu();
    pop.innerHTML = accountMenuMarkup();
    pop.hidden = false;
    accountAnchor = anchor;
    if (anchor) anchor.setAttribute('aria-expanded', 'true');
    const first = pop.querySelector('button');
    if (first) first.focus();
  }

  function closeAccountMenu(restoreFocus) {
    const pop = document.getElementById('account-pop');
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    pop.innerHTML = '';
    if (accountAnchor) {
      accountAnchor.setAttribute('aria-expanded', 'false');
      if (restoreFocus) accountAnchor.focus();
      accountAnchor = null;
    }
  }

  async function signInDemo(email) {
    const r = await api('/api/auth/login', {
      method: 'POST', body: { email: clean(email), password: 'demo1234' }
    });
    state.user = r.user;
    go('home');
    toast(`Signed in as ${r.user.name}.`, 'success');
  }

  function clearPrivateState() {
    state.guestToken = null;
    state.guest = null;
    state.guestError = null;
    state.guestRevoked = false;
    state.revokedItemId = null;
    state.createdAccess = null;
    state.createdReport = null;
    state.createdClaim = null;
    state.claimsAll = [];
    state.selectedClaimId = null;
    state.reportDraft = null;
    state.reportFile = null;
    if (state.reportPhotoUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(state.reportPhotoUrl); } catch (_err) { /* already released */ }
    }
    state.reportPhotoUrl = null;
    state.unread = 0;
    storeRemove('findu.reportDraft');
    storeRemove('findu.reportPhoto');
  }

  function abortPendingRequests() {
    pendingRequests.forEach((controller) => {
      try { controller.abort(); } catch (_err) { /* already finished */ }
    });
    pendingRequests.clear();
  }

  function isStaff() {
    return Boolean(state.user && ['staff', 'admin'].includes(state.user.role));
  }

  function isStudent() {
    return Boolean(state.user && state.user.role === 'student');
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

  // Lightweight board polling: keeps home/search fresh for open tabs without
  // full-page rerenders. Read-only, pauses when hidden, backs off on errors.
  const boardPoll = {
    timer: null,
    inFlight: false,
    delay: 12000,
    backoff: 12000,
    maxBackoff: 60000
  };

  function isBoardView() {
    return state.view === 'home' || state.view === 'search';
  }

  function stopBoardPoll() {
    if (boardPoll.timer) {
      window.clearTimeout(boardPoll.timer);
      boardPoll.timer = null;
    }
  }

  function scheduleBoardPoll(delay) {
    stopBoardPoll();
    if (!isBoardView()) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    boardPoll.timer = window.setTimeout(() => {
      boardPoll.timer = null;
      refreshBoard();
    }, Math.max(1000, delay || boardPoll.delay));
  }

  async function refreshBoard() {
    if (!isBoardView() || boardPoll.inFlight) {
      if (isBoardView() && boardPoll.inFlight) scheduleBoardPoll(boardPoll.delay);
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) return;
    const view = state.view;
    boardPoll.inFlight = true;
    try {
      if (view === 'home') {
        const [itemsRes, returnsRes] = await Promise.allSettled([
          api('/api/public/items'),
          api('/api/public/returns')
        ]);
        if (state.view !== 'home') return;
        const items = itemsRes.status === 'fulfilled' ? (itemsRes.value.items || []).slice(0, 3) : [];
        const returned = returnsRes.status === 'fulfilled' ? (returnsRes.value.items || []).slice(0, 3) : [];
        const loadError = itemsRes.status === 'rejected' ? itemsRes.reason : null;
        const returnError = returnsRes.status === 'rejected' ? returnsRes.reason : null;
        const hasDemo = items.some((i) => i.demo) || returned.some((i) => i.demo);
        const boardEl = document.getElementById('home-board');
        const returnsEl = document.getElementById('home-returns');
        if (boardEl) boardEl.innerHTML = homeBoardMarkup(items, loadError, hasDemo);
        if (returnsEl) returnsEl.innerHTML = homeReturnsMarkup(returned, returnError);
        if (loadError && returnError) throw loadError;
      } else if (view === 'search') {
        const f = state.filters;
        const query = new URLSearchParams();
        ['q', 'category', 'type', 'from', 'to'].forEach((key) => { if (f[key]) query.set(key, f[key]); });
        let items = [];
        let loadError = null;
        try {
          items = (await api(`/api/public/items?${query.toString()}`)).items;
        } catch (err) {
          loadError = err;
        }
        if (state.view !== 'search') return;
        if (f.location) items = items.filter((i) => i.location === f.location);
        const active = filterCount() > 0;
        const mode = state.viewMode === 'list' ? 'list' : 'grid';
        const resultsEl = document.getElementById('search-results');
        const head = document.querySelector('#search-results')?.closest('.section-block')?.querySelector('.section-head h2');
        if (head) head.textContent = loadError ? 'Unavailable' : `${items.length} listing${items.length === 1 ? '' : 's'}`;
        if (resultsEl) resultsEl.innerHTML = searchResultsMarkup(items, loadError, active, mode);
        if (loadError) throw loadError;
      }
      boardPoll.backoff = boardPoll.delay;
    } catch (_err) {
      boardPoll.backoff = Math.min(boardPoll.maxBackoff, Math.round(boardPoll.backoff * 1.7));
    } finally {
      boardPoll.inFlight = false;
      if (isBoardView()) scheduleBoardPoll(boardPoll.backoff);
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!isBoardView()) return;
    if (document.hidden) stopBoardPoll();
    else scheduleBoardPoll(1500);
  });

  async function render() {
    const generation = ++renderGeneration;
    stopBoardPoll();
    closeAccountMenu();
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
    if (generation !== renderGeneration) return;
    main.innerHTML = html;
    // Keep the static bottom tabs in sync with the current view.
    document.querySelectorAll('.bottom-tabs button[data-go]').forEach((tab) => {
      const current = tab.dataset.go === state.view ? 'page' : 'false';
      tab.setAttribute('aria-current', current);
    });
    main.classList.remove('page-enter');
    void main.offsetWidth;
    main.classList.add('page-enter');
    setupReveal();
    animateCounts();
    startExpiryTimers();
    try { main.focus({ preventScroll: true }); } catch (_err) { main.focus(); }
    if (isBoardView()) {
      boardPoll.backoff = boardPoll.delay;
      scheduleBoardPoll(boardPoll.delay);
    }
    refreshUnread();
  }

  function viewFor(view) {
    const views = {
      home: viewHome, search: viewSearch, detail: viewDetail, report: viewReport,
      claim: viewClaim, login: viewLogin, alerts: viewAlerts, claims: viewClaims,
      reports: viewReports,
      desk: viewDesk, help: viewHelp, privacy: viewPrivacy, guest: viewGuest,
      accessIntro: viewAccessIntro, reportDone: viewReportDone, claimDone: viewClaimDone,
      admin: viewAdmin,
      bootstrap: viewBootstrap
    };
    return views[view] || viewHome;
  }

  function go(view, options) {
    const opts = options || {};
    if (view === 'report' && opts.type && opts.type !== state.reportType) state.reportStep = 0;
    state.view = view;
    if (opts.type) state.reportType = opts.type;
    if (opts.id !== undefined) state.id = Number(opts.id);
    if (opts.token && opts.token !== state.guestToken) {
      state.guestToken = opts.token;
      state.guest = null;
      state.guestError = null;
      state.guestRevoked = false;
    }
    const path = viewToPath(view, opts);
    if (path && window.history && window.history.pushState) {
      window.history.pushState({}, '', path);
    }
    render();
  }

  // ---------- home

  function statsStrip(data, failed) {
    const source = data && typeof data === 'object' ? (data.stats || data.counts || data) : {};
    const defs = [
      { key: 'itemsReturned', label: 'Items returned' },
      { key: 'matchRate', label: 'Match rate' },
      { key: 'avgHoursToReturn', label: 'Avg. hours to return' }
    ];
    if (failed) {
      return `<div class="stats-strip unavailable" aria-live="polite">
        <span class="stat-label">Board statistics</span><span class="stat-empty">Unavailable</span>
      </div>`;
    }
    return `<div class="stats-strip" aria-label="Board statistics">${defs.map((def) => {
      const value = source[def.key];
      const numeric = typeof value === 'number' && Number.isFinite(value) && value >= 0;
      const text = numeric ? String(value) : 'Pending';
      const suffix = def.key === 'matchRate' && numeric ? '%' : def.key === 'avgHoursToReturn' && numeric ? 'h' : '';
      return `<div class="stat"><strong${numeric ? ` data-count="${value}"` : ''}>${text}${suffix}</strong><span class="stat-label">${esc(def.label)}</span></div>`;
    }).join('')}</div>`;
  }

  function returnsStrip(rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (!list.length) return '<p class="fine-print">No returned items recorded yet.</p>';
    return `<ul class="return-strip">${list.slice(0, 4).map((r) => {
      const entry = typeof r === 'string' ? { title: r } : (r || {});
      const title = esc(entry.title || entry.itemTitle || 'Returned item');
      const meta = entry.location ? `<span>${esc(entry.location)}</span>` : '';
      return `<li>${entry.id ? `<button type="button" data-go="detail" data-id="${esc(entry.id)}">${title}${icon('arrow')}</button>` : `<span>${title}</span>`}${meta}</li>`;
    }).join('')}</ul>`;
  }

  function stepCard(number, title, text) {
    return `<li class="how-step reveal">
      <span class="step-number">${number}</span>
      <b>${esc(title)}</b><p>${esc(text)}</p>
    </li>`;
  }

  function homeBoardMarkup(items, loadError, hasDemo) {
    if (loadError) return messageBox('The board is unavailable right now', 'Try again in a moment. You can still start a report.', 'warning');
    if (items.length) {
      return `<div class="recent-grid">${items.map((i) => itemCard(i, 'grid')).join('')}</div>${hasDemo ? '<p class="fine-print">Example listings are marked and are not real reports.</p>' : ''}`;
    }
    return emptyState('No active listings yet', 'When someone reports an item, it will appear here.');
  }

  function homeReturnsMarkup(returned, returnError) {
    if (returnError) return messageBox('Verified returns are unavailable right now', 'Try again in a moment.', 'warning');
    if (returned.length) {
      return `<div class="recent-grid">${returned.map((i) => itemCard(i, 'grid')).join('')}</div>
           <p class="fine-print">Each entry has a recorded handover. No claimant or staff details are published.</p>`;
    }
    return emptyState('No verified handovers yet', 'A returned record is shown here only after staff record the handover.');
  }

  async function viewHome() {
    let items = [];
    let returned = [];
    let settings = {};
    let loadError = null;
    let returnError = null;
    const [itemsRes, returnsRes, settingsRes] = await Promise.allSettled([
      api('/api/public/items'), api('/api/public/returns'), api('/api/public/settings')
    ]);
    if (itemsRes.status === 'fulfilled') items = (itemsRes.value.items || []).slice(0, 3);
    else loadError = itemsRes.reason;
    if (returnsRes.status === 'fulfilled') returned = (returnsRes.value.items || []).slice(0, 3);
    else returnError = returnsRes.reason;
    if (settingsRes.status === 'fulfilled') settings = settingsRes.value.settings || {};

    const hasDemo = items.some((i) => i.demo) || returned.some((i) => i.demo);
    const board = homeBoardMarkup(items, loadError, hasDemo);
    const returnedBoard = homeReturnsMarkup(returned, returnError);

    const collage = [
      { art: itemArt('Keys', 'keys', 'found'), label: 'Keys' },
      { art: itemArt('Wallet or card', 'wallet', 'found'), label: 'Wallet' },
      { art: itemArt('Electronics', 'earbuds', 'found'), label: 'Electronics' },
      { art: itemArt('Bag', 'backpack', 'found'), label: 'Bag' }
    ];

    return `<section class="hero">
      <div class="hero-copy reveal">
        <p class="eyebrow">Campus lost &amp; found</p>
        <h1>Lost something?</h1>
        <p class="hero-line">Report a lost or found item on campus. Browsing and reporting are open to everyone.</p>
        ${settings.home_notice ? `<div class="notice-bar" role="status">${esc(settings.home_notice)}</div>` : ''}
        <form id="home-search-form" class="hero-search">
          <label class="sr-only" for="home-q">Search the board</label>
          <input id="home-q" type="search" name="q" placeholder="Search by item, colour, or place">
          <button type="submit">${icon('search')}<span class="btn-label">Search</span></button>
        </form>
        <div class="primary-actions">
          <button type="button" class="action action-lost" data-go="report" data-type="lost">
            <span class="action-icon">${icon('search')}</span>
            <span class="action-text"><span class="action-title">I lost something</span><span class="action-copy">Tell us what is missing and where.</span></span>
            <span class="action-arrow">${icon('arrow')}</span>
          </button>
          <button type="button" class="action action-found" data-go="report" data-type="found">
            <span class="action-icon">${icon('inbox')}</span>
            <span class="action-text"><span class="action-title">I found something</span><span class="action-copy">Share the item and the general area.</span></span>
            <span class="action-arrow">${icon('arrow')}</span>
          </button>
        </div>
        <button type="button" class="text-link" data-go="search">Browse the public board →</button>
      </div>
    </section>

    <section class="section-block reveal">
      ${sectionHead('Browse by category', 'Find a common item faster', '<span class="fine-print">Illustrative photos only</span>')}
      <div class="category-tiles" role="list">
        ${[
          { category: 'Keys', label: 'Keys', title: 'keys' },
          { category: 'Wallet or card', label: 'Wallets & cards', title: 'wallet' },
          { category: 'Electronics', label: 'Electronics', title: 'earbuds' },
          { category: 'Bag', label: 'Bags', title: 'backpack' },
          { category: 'Clothing', label: 'Clothing', title: 'scarf' }
        ].map((tile) => `
          <button type="button" class="category-tile" role="listitem" data-act="browse-category" data-category="${esc(tile.category)}">
            <span class="category-tile-media">${itemArt(tile.category, tile.title, 'found')}</span>
            <span class="category-tile-body">
              <span class="category-tile-title">${esc(tile.label)}</span>
              <span class="category-tile-meta">Browse ${esc(tile.label.toLowerCase())}</span>
            </span>
            <span class="category-tile-arrow" aria-hidden="true">${icon('arrow')}</span>
          </button>`).join('')}
      </div>
      <p class="fine-print category-tile-note">Category photos are illustrative examples, not photos of reported items.</p>
    </section>

    <section class="section-block reveal">
      <div class="notice-bar"><b>Preview board:</b> Listings marked “Example” are sample records, not real reports. This preview publishes no service statistics; returned entries appear only with a recorded handover.</div>
    </section>

    <section id="how-it-works" class="section-block reveal">
      ${sectionHead('How it works', 'Four steps, with proof kept private', '')}
      <ol class="how-line">
        ${stepCard(1, 'Report', 'Post the item, a general area, and a date. Your identity stays with staff.')}
        ${stepCard(2, 'We match', 'FindU compares public details such as category, area, and date.')}
        ${stepCard(3, 'Verify', 'Staff compare the ownership answer privately. The answer is never published.')}
        ${stepCard(4, 'Reunited', 'Only a recorded handover closes the case. Labels alone do not confirm it.')}
      </ol>
    </section>

    <section class="section-block reveal">
      ${sectionHead('Public board', 'Recently listed', '<button type="button" class="text-link" data-go="search">See all →</button>')}
      <div id="home-board" aria-live="polite">${board}</div>
    </section>

    <section class="section-block reveal">
      ${sectionHead('Verified returns', 'Handover-recorded returns', '')}
      <div id="home-returns" aria-live="polite">${returnedBoard}</div>
    </section>

    <section class="section-block reveal status-guide-wrap">
      ${sectionHead('Status guide', 'What a label means', '<button type="button" class="text-link" data-go="help">How claims work ' + icon('arrow') + '</button>')}
      <dl class="status-guide">${Object.keys(STATUS_HINT).map((key) => `
        <div><dt>${statusChip(key)}</dt><dd>${esc(STATUS_HINT[key])}</dd></div>`).join('')}</dl>
    </section>

    <section class="cta-band reveal">
      <div>${icon('shield')}<div><h2>Ready to start?</h2><p>Browsing and reporting work without an account.</p></div></div>
      <div class="button-row"><button type="button" data-go="report" data-type="lost">Report an item</button></div>
    </section>`;
  }

  function activeFilterList() {
    const f = state.filters;
    const labels = {
      q: 'Search', category: 'Category', type: 'Type', from: 'From', to: 'To', location: 'Area'
    };
    return Object.keys(labels).filter((key) => Boolean(f[key])).map((key) => {
      const value = key === 'type' ? (f.type === 'lost' ? 'Lost' : 'Found') : f[key];
      return `<button type="button" class="filter-pill" data-act="remove-filter" data-key="${key}">
        <span>${esc(labels[key])}: ${esc(value)}</span>${icon('close')}
      </button>`;
    }).join('');
  }

  function filterCount() {
    return Object.keys(state.filters).filter((key) => Boolean(state.filters[key])).length;
  }

  function searchResultsMarkup(items, loadError, active, mode) {
    if (loadError) {
      return messageBox('We could not load listings', loadError.message, 'warning') + '<div class="button-row"><button type="button" data-act="retry">Try again</button></div>';
    }
    if (items.length) {
      return `<div class="${mode === 'grid' ? 'item-grid' : 'item-list'}">${items.map((i) => itemCard(i, mode)).join('')}</div>`;
    }
    return emptyState(active ? 'No listings match these filters' : 'No listings yet',
      active ? 'Try a wider date range or clear a filter.' : 'Check back later, or report an item yourself.',
      active ? '<button type="button" class="secondary" data-act="clear-filters">Clear filters</button>' : '<button type="button" data-go="report" data-type="lost">Report a lost item</button>');
  }

  async function viewSearch() {
    const f = state.filters;
    const query = new URLSearchParams();
    ['q', 'category', 'type', 'from', 'to'].forEach((key) => { if (f[key]) query.set(key, f[key]); });
    let items = [];
    let loadError = null;
    try {
      items = (await api(`/api/public/items?${query.toString()}`)).items;
    } catch (err) {
      loadError = err;
    }
    const locations = Array.from(new Set(items.map((i) => i.location).filter(Boolean))).sort((a, b) => a.localeCompare(b));
    if (f.location) items = items.filter((i) => i.location === f.location);
    const active = filterCount() > 0;
    const mode = state.viewMode === 'list' ? 'list' : 'grid';

    return `<section class="panel">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Browse'])}
      <p class="eyebrow">Public board</p>
      <h1>Browse lost and found items</h1>
      <p class="lede">Search public listings. You do not need an account to look.</p>
      <div class="filter-shell" id="filter-shell">
        <div class="filter-toolbar">
          <button type="button" class="filter-count" data-act="open-filters">${icon('menu')}<span class="btn-label">Filters</span><span class="filter-number">${active ? filterCount() : '0'}</span></button>
          <div class="view-toggle" role="group" aria-label="Result layout">
            <button type="button" data-act="view-mode" data-mode="grid" aria-pressed="${mode === 'grid'}" aria-label="Grid view">${icon('grid')}</button>
            <button type="button" data-act="view-mode" data-mode="list" aria-pressed="${mode === 'list'}" aria-label="List view">${icon('list')}</button>
          </div>
        </div>
        <div class="sheet-scrim" data-act="close-filters" hidden></div>
        <form id="filter-form" class="filters filter-sheet" role="dialog" aria-modal="true" aria-label="Filters" aria-hidden="true">
          <label class="grow field"><span class="field-label">Search</span>
            <input type="search" name="q" value="${esc(f.q)}" placeholder="Item, colour, or detail">
          </label>
          ${combo('category', 'Category', CATS, f.category, 'All categories', '')}
          <div class="field"><span class="field-label">Type</span>
            <div class="filter-chips" role="group" aria-label="Item type">
              <button type="button" data-act="filter-type" data-type="" aria-pressed="${!f.type}">All</button>
              <button type="button" data-act="filter-type" data-type="lost" aria-pressed="${f.type === 'lost'}">Lost</button>
              <button type="button" data-act="filter-type" data-type="found" aria-pressed="${f.type === 'found'}">Found</button>
            </div>
            <input type="hidden" name="type" value="${esc(f.type)}">
          </div>
          ${dateField('from', 'From', f.from)}
          ${dateField('to', 'To', f.to)}
          ${combo('location', 'Area', locations, f.location, 'All areas', 'Narrows the loaded board on this page.')}
          <div class="filter-actions">
            <button type="submit">${icon('search')}<span class="btn-label">Apply filters</span></button>
            ${active ? '<button type="button" class="secondary" data-act="clear-filters">Clear all</button>' : ''}
            <button type="button" class="secondary sheet-close" data-act="close-filters">Close</button>
          </div>
        </form>
      </div>
      ${active ? `<div class="active-filters" aria-label="Active filters">${activeFilterList()}<button type="button" class="text-link" data-act="clear-filters">Clear all</button></div>` : ''}
    </section>

    <section class="section-block">
      <div class="section-head"><div><p class="eyebrow">Results</p><h2>${loadError ? 'Unavailable' : items.length + ' listing' + (items.length === 1 ? '' : 's')}</h2></div></div>
      <div id="search-results" aria-live="polite">
      ${searchResultsMarkup(items, loadError, active, mode)}
      </div>
    </section>`;
  }

  async function viewDetail() {
    const withProof = isStaff();
    let item;
    try {
      const url = state.user ? `/api/items/${state.id}` : `/api/public/items/${state.id}`;
      item = await api(url).then((d) => d.item);
    } catch (err) {
      return `<section class="panel">${crumbs([{ label: 'Browse', go: 'search' }, 'Listing unavailable'])}${messageBox('Listing unavailable', err.message, 'warning')}<button type="button" data-go="search">Back to browse</button></section>`;
    }

    const media = item.photoUrl
      ? `<img class="detail-photo" src="${esc(item.photoUrl)}" alt="Uploaded photo of ${esc(item.title)}" data-report-photo="1">`
      : itemArt(item.category, item.title, item.type);
    const demo = item.demo ? '<span class="chip chip-demo">Example listing</span>' : '';
    const mine = state.user && item.mine;
    const studentCanClaim = isStudent() && item.type === 'found' && item.status === 'Found' && !mine;
    const guestCanClaim = !state.user && item.type === 'found' && item.status === 'Found' && state.providers.email;
    const emailBlocked = !state.user && item.type === 'found' && item.status === 'Found' && !state.providers.email;

    let nextStep = '';
    if (item.status === 'Found' && item.type === 'found') {
      if (studentCanClaim) {
        nextStep = `<form id="claim-form" data-id="${item.id}" class="stack-form">
          <button type="submit" class="primary-claim">${icon('magnifying-plus')}<span class="btn-label">This is mine · send claim</span></button>
          <label>Your answer to the question<input name="answer" maxlength="200" required autocomplete="off"></label>
          <p class="field-note">Answering lets staff verify it is really yours. The answer is compared privately and never published.</p>
        </form>`;
      } else if (guestCanClaim) {
        nextStep = `<button type="button" class="primary-claim" data-go="claim" data-id="${item.id}">${icon('magnifying-plus')}<span class="btn-label">This is mine</span></button>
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
      nextStep = messageBox('A claim is under review', 'No handover is confirmed yet. Claimants can see their own status.', 'info');
    } else if (item.status === 'Claimed') {
      nextStep = messageBox('A claim was approved', 'Handover details are still being confirmed by the owner.', 'info');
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

    const steps = ['Reported', 'Under review', 'Verified', 'Handover arranged'];
    const currentStep = item.status === 'Found' || item.status === 'Lost' ? 0
      : item.status === 'Claim Pending' ? 1
        : item.status === 'Claimed' ? 2 : 3;
    const timeline = `<ol>${steps.map((s, i) => {
      const stageClass = i < currentStep ? 'done' : i === currentStep ? 'current' : '';
      return `<li class="${stageClass}"><span class="timeline-dot">${i + 1}</span><span>${esc(s)}</span></li>`;
    }).join('')}</ol>`;
    const description = item.description
      ? esc(item.description)
      : 'No description was added by the reporter. The category, area, and date below are the public details staff use.';
    const proofCard = item.question && item.type === 'found' ? `<section class="proof-card">
      <p class="eyebrow">Ownership question</p>
      <p>${esc(item.question)}</p>
      <p class="fine-print">The question is public. The answer is private and shown only to authorized staff.</p>
    </section>` : '';

    return `<section class="detail-page">
      ${crumbs([{ label: 'Home', go: 'home' }, { label: 'Browse', go: 'search' }, item.title])}
      <div class="detail-layout">
        <section class="panel detail-panel">
          <div class="detail-head">
            <div><p class="eyebrow">${item.type === 'found' ? 'Found item' : 'Lost item'} · ${esc(item.category)}</p>
              <h1>${esc(item.title)}</h1>
              <div class="item-tags">${demo}</div>
            </div>
            <div class="detail-header-actions">${statusChip(item.status)}</div>
          </div>
          <div class="detail-media">${media}</div>
          <p class="detail-description">${description}</p>
          <section class="where-when" aria-label="Found where and when">
            <p class="eyebrow">Found where and when</p>
            <dl class="fact-list">
              <div><dt>Where</dt><dd>${esc(item.location)}</dd></div>
              <div><dt>When</dt><dd>${fmtDate(item.eventDate)}</dd></div>
              <div><dt>Reported</dt><dd>${fmtDateTime(item.createdAt)}</dd></div>
            </dl>
          </section>
          ${proofCard}
          ${staffPanel}
        </section>
        <aside class="detail-side panel" aria-label="Case status and actions">
          ${statusChip(item.status)}
          <p class="detail-meta">${icon('pin')}<span>${esc(item.location)}</span>${icon('clock')}<span>${fmtDate(item.eventDate)}</span></p>
          <div class="privacy-note">${icon('lock')}<div><b>Private until verified</b>
            <p>Contact details are hidden until staff verify your claim.</p>
          </div></div>
          <section class="case-timeline" aria-label="Possible case stages">
            <p class="eyebrow">Case timeline</p>
            <p class="fine-print">A guide to how a case can progress. The chip above is the live status.</p>
            ${timeline}
          </section>
          <div class="side-actions"><p class="eyebrow">Next step</p>${nextStep}</div>
          <div class="button-row">
            ${mine
              ? `<button type="button" data-act="edit-report" data-id="${item.id}">${icon('edit')}<span class="btn-label">Edit report</span></button><button type="button" class="secondary" data-act="delete-report" data-id="${item.id}">${icon('trash')}<span class="btn-label">Delete report</span></button>`
              : `<button type="button" data-go="search">Back to browse</button><button type="button" class="secondary" data-go="help">Need help?</button>`
            }
          </div>
        </aside>
      </div>
    </section>`;
  }

  function draftDefaults() {
    return {
      type: state.reportType, category: '', title: '', location: '', eventDate: '', time: '',
      question: '', answer: '', email: '', step: 0
    };
  }

  function currentDraft() {
    if (!state.reportDraft) state.reportDraft = draftDefaults();
    return state.reportDraft;
  }

  function saveDraft() {
    const draft = Object.assign({}, currentDraft(), { step: state.reportStep });
    storeSet('findu.reportDraft', draft);
  }

  function clearDraft() {
    state.reportDraft = null;
    state.reportFile = null;
    if (state.reportPhotoUrl) {
      try { URL.revokeObjectURL(state.reportPhotoUrl); } catch (_err) { /* ignore */ }
      state.reportPhotoUrl = null;
    }
    storeRemove('findu.reportDraft');
  }

  function collectReportForm() {
    const form = document.getElementById('report-form');
    if (!form) return;
    const draft = currentDraft();
    ['type', 'category', 'title', 'location', 'eventDate', 'time', 'question', 'answer', 'email'].forEach((key) => {
      const field = form.elements[key];
      if (field && field.value !== undefined) draft[key] = String(field.value);
    });
    const file = form.elements.photo && form.elements.photo.files && form.elements.photo.files[0];
    if (file && file.size) state.reportFile = file;
    saveDraft();
  }

  function validateReportStep(step, draft) {
    if (step === 0) {
      if (!['lost', 'found'].includes(draft.type)) return 'Choose what happened.';
      if (!CATS.includes(draft.category)) return 'Choose a category.';
    }
    if (step === 1) {
      if (clean(draft.location).length < 2) return 'Enter the general area.';
      const date = parseDate(draft.eventDate);
      if (!date) return 'Choose a valid date.';
      if (date > new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) return 'Choose today or an earlier date.';
    }
    if (step === 2) {
      if (clean(draft.title).length < 3) return 'Describe the item in at least 3 characters.';
      if (clean(draft.title).length > 80) return 'Keep the description to 80 characters.';
      if (draft.type === 'found') {
        if (clean(draft.question).length < 5) return 'Add an ownership question of at least 5 characters.';
        if (!clean(draft.answer)) return 'Add the private answer for staff.';
      }
      if (draft.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean(draft.email))) return 'Enter a valid email, or leave it blank.';
    }
    return '';
  }

  function reportTypeCard(type, title, label) {
    const active = state.reportType === type;
    return `<button type="button" class="type-card${active ? ' selected' : ''}" data-act="report-type" data-type="${type}" aria-pressed="${active}">
      ${itemArt(type === 'lost' ? 'Other' : 'Electronics', label, type)}
      <b>${esc(title)}</b><span>${type === 'lost' ? 'You lost it' : 'You found it'}</span>
    </button>`;
  }

  async function viewReport() {
    const d = currentDraft();
    d.type = state.reportType;
    const step = Math.min(3, Math.max(0, state.reportStep));
    const found = d.type === 'found';
    const labels = ['What', 'Where and when', 'Details', 'Review'];
    const titleLength = clean(d.title).length;
    const hasSelectedFile = Boolean(state.reportFile);
    const preview = state.reportPhotoUrl
      ? `<div class="photo-preview"><img src="${esc(state.reportPhotoUrl)}" alt="${hasSelectedFile ? 'Selected photo preview' : 'Uploaded photo preview'}" data-report-photo="1">${hasSelectedFile ? `<button type="button" class="secondary" data-act="photo-remove">${icon('trash')}<span class="btn-label">Remove photo</span></button>` : ''}</div>`
      : '';

    let stepBody = '';
    if (step === 0) {
      stepBody = `<div class="choice-row" role="group" aria-label="What happened">
          ${reportTypeCard('lost', 'I lost something', 'lost item')}
          ${reportTypeCard('found', 'I found something', 'found item')}
        </div>
        <input type="hidden" name="type" value="${esc(d.type)}">
        <p class="field-label">What kind of item?</p>
        <div class="type-grid" role="group" aria-label="Item category">
          ${CATS.map((category) => `<button type="button" class="type-card${d.category === category ? ' selected' : ''}" data-act="report-category" data-category="${esc(category)}" aria-pressed="${d.category === category}">
            ${itemArt(category, category, d.type)}
            <b>${esc(category)}</b>
          </button>`).join('')}
        </div>
        <input type="hidden" name="category" value="${esc(d.category || '')}">`;
    } else if (step === 1) {
      stepBody = `<label class="field"><span class="field-label">General area</span>
          <input name="location" maxlength="80" value="${esc(d.location)}" placeholder="e.g. Library 2F">
        </label>
        ${dateField('eventDate', 'Date', d.eventDate)}
        <label class="field"><span class="field-label">Time <span class="optional">(optional)</span></span>
          <input type="time" name="time" value="${esc(d.time || '')}">
          <span class="field-note">Approximate time is fine and is not published as a precise time.</span>
        </label>`;
    } else if (step === 2) {
      stepBody = `<label class="field"><span class="field-label">Short description</span>
          <textarea name="title" maxlength="80" rows="3" placeholder="e.g. Black notebook">${esc(d.title)}</textarea>
          <span class="field-note">This becomes the public listing title. <span class="counter">${titleLength}/80</span></span>
        </label>
        <div class="field"><span class="field-label">Photo <span class="optional">(optional)</span></span>
          <label class="drop-zone" for="report-photo">
            ${icon('plus')}<span>Drop an image here or choose a file</span>
            <input id="report-photo" type="file" name="photo" accept="image/png,image/jpeg">
          </label>
          <span class="field-note">JPEG or PNG only. Only upload a photo you took of the real item. Maximum 2 MB.</span>
          ${preview}
        </div>
        ${found ? `<label class="field"><span class="field-label">Ownership question <span class="public-tag">public</span></span>
            <input name="question" maxlength="120" value="${esc(d.question)}" placeholder="e.g. What colour is the strap?">
          </label>
          <label class="field"><span class="field-label">Answer <span class="private-tag">private</span></span>
            <input name="answer" maxlength="80" value="${esc(d.answer)}" autocomplete="off" placeholder="Staff use this to verify ownership">
          </label>` : ''}
        ${!state.user ? `<label class="field"><span class="field-label">Email for updates <span class="optional">(optional)</span></span>
            <input type="email" name="email" maxlength="120" autocomplete="email" value="${esc(d.email)}" placeholder="you@example.com">
            <span class="field-note">If email delivery is available, we send one confirmation link. Ongoing updates appear on your private page.</span>
          </label>` : ''}`;
    } else {
      stepBody = `<dl class="review-list">
          <div><dt>Report</dt><dd>${found ? 'Found item' : 'Lost item'}</dd></div>
          <div><dt>Category</dt><dd>${esc(d.category || 'Not given')}</dd></div>
          <div><dt>Description</dt><dd>${esc(d.title || 'Not given')}</dd></div>
          <div><dt>Area</dt><dd>${esc(d.location || 'Not given')}</dd></div>
          <div><dt>Date</dt><dd>${d.eventDate ? esc(fmtDate(d.eventDate)) : 'Not given'}</dd></div>
          ${d.time ? `<div><dt>Time</dt><dd>${esc(d.time)}</dd></div>` : ''}
          ${found ? `<div><dt>Ownership question</dt><dd>${esc(d.question || 'Not given')}</dd></div>` : ''}
          ${state.reportFile ? `<div><dt>Photo</dt><dd>${esc(state.reportFile.name)}</dd></div>` : ''}
          ${!state.user && d.email ? `<div><dt>Email</dt><dd>${esc(d.email)}</dd></div>` : ''}
        </dl>
        ${messageBox(found ? 'What stays private' : 'What stays private',
          found ? 'Your name, contact details, and the answer stay with staff. The question and general area appear publicly.'
                : 'Your name and contact details are not shown on the public board. Guests do not need an account.', 'info')}`;
    }

    return `<section class="panel report-panel">
      ${crumbs([{ label: 'Home', go: 'home' }, 'New report'])}
      <p class="eyebrow">New report</p>
      <h1>I ${found ? 'found' : 'lost'} something</h1>
      <p class="lede">A short report is enough to start. Add proof details only if you found an item.</p>
      <ol class="step-bar" aria-label="Report progress">
        ${labels.map((label, i) => `<li class="${i === step ? 'current' : ''}${i < step ? ' done' : ''}">
          <button type="button" data-act="report-step" data-step="${i}"${i > step ? ' disabled' : ''} aria-current="${i === step ? 'step' : 'false'}">
            <span class="step-index">${i + 1}</span><span>${esc(label)}</span>
          </button></li>`).join('')}
      </ol>
      <form id="report-form" class="stack-form" data-step="${step}" novalidate>
        ${stepBody}
        <div class="button-row">
          ${step > 0 ? '<button type="button" class="secondary" data-act="report-back">Back</button>' : ''}
          ${step < 3
            ? '<button type="button" data-act="report-next">Continue</button>'
            : `<button type="submit">${icon('check')}<span class="btn-label">Save ${found ? 'found' : 'lost'} report</span></button>`}
        </div>
        <button type="button" class="text-link" data-act="discard-draft">Discard draft</button>
      </form>
    </section>`;
  }

  function codeBoxes() {
    return `<div class="code-boxes" data-code-boxes>
      <input type="hidden" name="code" value="">
      ${Array.from({ length: 6 }, (_unused, i) => `<input class="code-box" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="1" autocomplete="one-time-code" aria-label="Digit ${i + 1}">`).join('')}
    </div>`;
  }

  function expiryMarkup(data) {
    const expiry = data.codeExpiresAt || data.expiresAt || '';
    const note = expiry
      ? 'This code expires at the time shown by the server.'
      : 'Codes expire 30 minutes after they are sent. The timer below starts when you open this page.';
    return `<p class="expiry-note">${icon('clock')}<span>${esc(note)}</span>
      <span class="expiry-timer" data-expiry="${esc(expiry)}" data-started="${Date.now()}">Checking time</span></p>`;
  }

  function startExpiryTimers() {
    const nodes = Array.from(main.querySelectorAll('.expiry-timer'));
    if (!nodes.length) return;
    const tick = () => {
      nodes.forEach((node) => {
        if (!node.isConnected) return;
        const stamp = clean(node.dataset.expiry);
        const parsed = stamp ? new Date(stamp).getTime() : NaN;
        const deadline = Number.isFinite(parsed) ? parsed : Number(node.dataset.started) + 30 * 60 * 1000;
        const left = Math.max(0, deadline - Date.now());
        if (!left) { node.textContent = 'Expired'; return; }
        const mins = Math.floor(left / 60000);
        const secs = Math.floor((left % 60000) / 1000);
        node.textContent = `${mins}m ${pad(secs)}s remaining`;
      });
    };
    tick();
    window.clearInterval(startExpiryTimers.timer);
    startExpiryTimers.timer = window.setInterval(tick, 1000);
  }

  async function viewClaim() {
    let item;
    try {
      item = await api(`/api/public/items/${state.id}`).then((d) => d.item);
    } catch (err) {
      return `<section class="panel">${crumbs([{ label: 'Browse', go: 'search' }, 'Claim'])}${messageBox('Item unavailable', err.message, 'warning')}<button type="button" data-go="search">Back to browse</button></section>`;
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
      ${crumbs([{ label: 'Browse', go: 'search' }, { label: item.title, go: 'detail', id: item.id }, 'Claim'])}
      <p class="eyebrow">Guest claim</p>
      <h1>Claim “${esc(item.title)}”</h1>
      <p class="lede">Answer the ownership question. Confirm your email before staff can see this claim.</p>
      <section class="proof-card"><p class="eyebrow">Question</p><p>${esc(item.question)}</p>
        <p class="fine-print">We ask this so staff can verify it is really yours. The answer is private.</p>
      </section>
      <form id="guest-claim-form" data-id="${item.id}" class="stack-form">
        <label>Your answer<input name="answer" maxlength="200" required autocomplete="off"></label>
        <label>Your name<input name="name" maxlength="80" required autocomplete="name"></label>
        <label>Email<input name="email" type="email" maxlength="120" required autocomplete="email"></label>
        <button type="submit">${icon('arrow')}<span class="btn-label">Create private claim link</span></button>
        <p class="field-note">Your answer, name, and email are not published on the board.</p>
      </form>
      <section class="case-timeline"><p class="eyebrow">What happens next</p>
        <ol><li><span>1</span>Answer the ownership question.</li><li><span>2</span>Confirm your email with the 6-digit code.</li><li><span>3</span>Staff compare your answer privately.</li></ol>
      </section>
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

    return `<section class="panel wide-panel success-panel">
      ${checkMark()}
      ${crumbs([{ label: 'Home', go: 'home' }, 'Private link'])}
      <p class="eyebrow">Private link saved</p>
      <h1>${a.purpose === 'claim' ? 'Claim link ready' : 'Report saved'}</h1>
      <p class="lede">${esc(a.message || (a.purpose === 'claim' ? 'Confirm your email to send the claim to staff.' : 'Your report is on the board.'))}</p>
      ${state.createdReport && state.createdReport.item ? `<p class="reference">Reference: #${esc(state.createdReport.item.id)}</p>` : ''}
      <div class="link-box">
        <label for="guest-link-value">Your private page</label>
        <input id="guest-link-value" readonly value="${esc(a.link)}">
        <div class="button-row"><button type="button" data-act="copy-link">${icon('copy')}<span class="btn-label">Copy link</span></button><button type="button" data-go="guest" data-token="${esc(a.token)}">Open my page</button></div>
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
      ${state.providers.emailDevMode && a.devCode ? messageBox('Local development code', `Use ${a.devCode} on your private page. No email was sent.`, 'dev') : ''}
      <div class="button-row"><button type="button" data-go="search">Browse items</button><button type="button" class="secondary" data-go="help">Help</button></div>
    </section>`;
  }

  async function viewGuest() {
    if (!state.guestToken) {
      return `<section class="panel">${messageBox('Private link missing', 'Open the full link from your report or claim confirmation.', 'warning')}<button type="button" data-go="home">Back to start</button></section>`;
    }
    if (state.guestRevoked) {
      return `<section class="panel">
        ${crumbs([{ label: 'Home', go: 'home' }, 'Private page'])}
        ${icon('lock')}<h1>This link has been revoked</h1>
        <p>Updates through this page are turned off. The report or verified claim itself was not undone.</p>
        <div class="report-link-row revoked-row"><input readonly disabled value="Link revoked" aria-label="Revoked private link"></div>
        <div class="button-row"><button type="button" data-go="home">Back to start</button><button type="button" data-act="create-report-link" data-id="${state.revokedItemId || ''}">Create new link</button><button type="button" class="secondary" data-go="help">Help</button></div>
      </section>`;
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
        ${crumbs([{ label: 'Home', go: 'home' }, 'Private page'])}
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
          <label class="field-label">6-digit confirmation code</label>
          ${codeBoxes()}
          ${expiryMarkup(data)}
          <button type="submit">${icon('check')}<span class="btn-label">Confirm email</span></button>
          ${state.providers.emailDevMode && data.devCode ? `<p class="dev-code">Local dev code: <b>${esc(data.devCode)}</b></p>` : ''}
          <button type="button" class="text-link" data-act="resend-code">Resend code</button>
          <p class="field-note">A new code replaces the old one. Resending is limited to protect this private link.</p>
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
      ? `<ol class="updates">${data.updates.map((n) => `<li class="${n.read ? '' : 'unread'}"><p>${esc(n.message)}</p><time>${fmtDateTime(n.createdAt)}</time></li>`).join('')}</ol>`
      : emptyState('No updates yet', 'Status changes for this report or claim will appear here.');

    const claimStatus = data.claim
      ? `<section class="section-block"><div class="status-card"><div class="item-tags">${status}</div><p class="box-title">${statusText}</p>
          <p>${data.claim.handedOver ? 'The handover has been recorded. The case is closed.'
            : data.claim.status === 'approved' ? 'Handover details are still being confirmed by the owner.'
            : data.claim.status === 'rejected' ? 'Ask the desk for details. A rejection reason is not shown here.'
            : verified ? 'Staff are reviewing the claim. It is not approved yet.' : 'Confirm your email to send this claim to staff.'}</p>
        </div></section>`
      : '';

    return `<section class="panel wide-panel">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Private page'])}
      <p class="eyebrow">Private ${esc(purpose.toLowerCase())} page</p>
      <h1>${esc(data.item ? data.item.title : 'Your private page')}</h1>
      <p class="lede">${esc(statusText)}</p>
      <div class="item-tags">${status}${data.item ? statusChip(data.item.status) : ''}</div>
      ${emailNote}
      ${verifyForm}
      ${claimStatus}
      ${!verified && data.verificationMethod === 'email_link' ? `<section class="case-timeline"><p class="eyebrow">What happens next</p>
        <ol><li><span>1</span>Enter the 6-digit code from your email.</li><li><span>2</span>${data.purpose === 'claim' ? 'Staff can review your claim.' : 'Updates are switched on for this page.'}</li><li><span>3</span>Watch this page for the real status.</li></ol></section>` : ''}
      <div class="button-row"><button type="button" data-act="refresh-guest">${icon('refresh')}<span class="btn-label">Refresh</span></button>
        <button type="button" data-act="copy-guest-link">${icon('copy')}<span class="btn-label">Copy private link</span></button>
        <button type="button" class="secondary" data-act="revoke-link">${icon('trash')}<span class="btn-label">Revoke this link</span></button></div>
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
            <label>Email<input type="email" name="email" value="min-ji@campus.edu" required></label>
            <button type="submit">Sign in with demo account</button>
          </form>
          <div class="demo-accounts" aria-label="One-click demo sign-in">
            <button type="button" data-act="demo-login" data-email="min-ji@campus.edu">Student</button>
            <button type="button" data-act="demo-login" data-email="staff@campus.edu">Staff</button>
            <button type="button" data-act="demo-login" data-email="admin@deu.ac.kr">Full admin</button>
          </div>
          <p class="fine-print">Demo accounts: min-ji@campus.edu (student) · staff@campus.edu (staff)</p>
        </div>`
      : '<p class="field-note">Demo sign-in is off on public links. Guest browsing and reporting still work.</p>';

    return `<section class="auth-center">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Sign in'])}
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
      ? `<ol class="updates">${data.notifications.map((n) => `<li class="${n.read ? '' : 'unread'}"><p>${esc(n.message)}</p><div class="button-row"><button type="button" class="text-link" data-go="detail" data-id="${n.itemId}">View item ${icon('arrow')}</button><time>${fmtDateTime(n.createdAt)}</time></div></li>`).join('')}</ol>`
      : emptyState('No alerts yet', 'Status changes about your claims and reports will appear here.');
    return `<section class="panel wide-panel">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Alerts'])}
      <p class="eyebrow">Alerts</p><h1>Updates on your items</h1>
      ${list}
      ${data.notifications.length ? '<button type="button" class="secondary" data-act="mark-read">Mark all as read</button>' : ''}
    </section>`;
  }

  async function viewReports() {
    if (!state.user) {
      return `<section class="panel">${messageBox('Sign in to see your reports', 'Guest reports stay on their private link.', 'info')}
        <button type="button" data-go="login">Sign in</button></section>`;
    }
    let items = [];
    try {
      items = ((await api('/api/items')).items || []).filter((item) => item.mine);
    } catch (err) {
      return `<section class="panel">${messageBox('Reports unavailable', err.message, 'warning')}<button type="button" data-act="retry">Try again</button></section>`;
    }
    const links = storeGet('findu-report-links', {});
    const rows = items.length ? items.map((item) => {
      const saved = links[item.id] || {};
      const inputId = `report-link-${item.id}`;
      const active = saved.link && !saved.revoked;
      const controls = active
        ? `<div class="report-link-row">
            <input id="${inputId}" readonly value="${esc(saved.link)}" aria-label="Private link for ${esc(item.title)}">
            <button type="button" data-act="copy-report-link" data-input="${inputId}" data-link="${esc(saved.link)}">Copy</button>
            <button type="button" class="secondary" data-act="revoke-report-link" data-id="${item.id}">Revoke link</button>
          </div>`
        : `<div class="button-row">
            ${saved.revoked ? `<span class="chip chip-neutral">Link revoked</span>` : '<span class="fine-print">No active private link.</span>'}
            <button type="button" data-act="create-report-link" data-id="${item.id}">Create new link</button>
          </div>`;
      return `<article class="report-row">
        <div class="item-tags">${statusChip(item.status)}${item.demo ? '<span class="chip chip-demo">Example</span>' : ''}</div>
        <h3><a class="card-title-link" href data-go="detail" data-id="${item.id}" ${item.demo ? 'aria-label="Sample listing, not a real report"' : ''} >${esc(item.title)}</a><button type="button" data-go="detail" data-id="${item.id}" class="card-title-button">${esc(item.title)}</button></h3>
        <p class="fine-print">${esc(item.category)} · ${esc(item.location)} · ${fmtDate(item.eventDate)}</p>
        ${controls}
      </article>`;
    }).join('') : emptyState('No reports yet', 'Your reports will appear here with a private link you can revoke.',
      '<button type="button" data-go="report" data-type="lost">Report an item</button>');

    return `<section class="panel wide-panel">
      ${crumbs([{ label: 'Home', go: 'home' }, 'My report'])}
      <p class="eyebrow">My report</p><h1>Your reports</h1>
      <p class="lede">Each report can have a private link. Copy it while it is active; revoking it stops the page but does not undo the report.</p>
      <div class="button-row"><button type="button" class="text-link" data-go="claims">View claim status →</button></div>
      <div class="report-list">${rows}</div>
    </section>`;
  }

  async function viewClaims() {
    if (!state.user) {
      return `<section class="panel">${messageBox('Sign in to see claim status', 'Claim decisions stay under your campus account.', 'info')}
        <button type="button" data-go="login">Sign in</button></section>`;
    }
    let claims;
    try {
      claims = (await api('/api/claims')).claims;
    } catch (err) {
      return `<section class="panel">${messageBox('Claims unavailable', err.message, 'warning')}<button type="button" data-act="retry">Try again</button></section>`;
    }
    const list = claims.length
      ? `<div class="claim-list">${claims.map((c) => `<article class="claim-row">
          <div class="item-tags">${claimChip(c.decision)}</div>
          <h3><a class="card-title-link" href data-go="detail" data-id="${c.itemId}" ${c.itemTitle.includes('Example') ? 'aria-label="Sample listing, not a real report"' : ''} >${esc(c.itemTitle)}</a><button type="button" data-go="detail" data-id="${c.itemId}" class="card-title-button">${esc(c.itemTitle)}</button></h3>
          <p class="claim-status">${esc(c.message || 'Claim submitted')}</p>
          <time>Submitted ${fmtDateTime(c.createdAt)}</time>
        </article>`).join('')}</div>`
      : emptyState('No claims yet', 'When you claim a found item, its real status will appear here.',
        '<button type="button" data-go="search">Browse found items</button>');
    return `<section class="panel wide-panel">
      ${crumbs([{ label: 'Home', go: 'home' }, { label: 'My report', go: 'reports' }, 'Claim status'])}
      <p class="eyebrow">Claim status</p><h1>Your claims</h1>
      <p class="lede">Status labels reflect the live record. A handover is only confirmed when it has been recorded.</p>
      <div class="button-row"><button type="button" class="text-link" data-go="reports">Back to My report</button></div>
      ${list}
    </section>`;
  }

  async function viewHelp() {
    let settings = {};
    try {
      settings = (await api('/api/public/settings')).settings || {};
    } catch (_err) { /* keep the safe unconfirmed wording */ }

    const supplied = (value) => value && !String(value).startsWith('[CONFIRM]') ? String(value) : '';
    const location = supplied(settings.desk_location);
    const hours = supplied(settings.desk_hours);
    const contact = supplied(settings.desk_contact);
    const confirmed = [location, hours, contact].some(Boolean);
    const guidance = confirmed
      ? `<p>Confirmed desk details: ${location ? esc(location) : 'location not supplied'} · ${hours ? esc(hours) : 'hours not supplied'} · ${contact ? esc(contact) : 'contact not supplied'}.</p>
         <p>Do not travel or share documents based on an unconfirmed listing. The handover record is the status that matters.</p>`
      : '<p>The desk location, opening hours, phone number, and what to bring have <b>not</b> been supplied and verified yet. Do not travel or share documents based on this page. Handover details will be added here once the owner confirms them.</p>';

    const faq = (question, answer) => `<details class="faq" aria-expanded="false"><summary><span>${esc(question)}</span>${icon('chevron')}</summary><div>${answer}</div></details>`;

    return `<section class="panel wide-panel">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Help'])}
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
        <p>“Under review” means staff are checking it. “Approved · handover pending” means a claim was accepted, but handover details are still confirmed by the owner. “Returned” means handover was recorded.</p>
        <button type="button" data-go="claims">See my claims</button>
      </article>
      <article><p class="eyebrow">Handover guidance</p><h2>${confirmed ? 'Confirmed desk details' : 'Awaiting confirmed instructions'}</h2>
        ${guidance}
      </article>
    </section>
    <section class="section-block">
      ${sectionHead('Questions', 'Frequently asked', '')}
      <div class="faq-list">
        ${faq('Does a claim mean the item is handed over?', '<p>No. A claim starts a review. Only a recorded handover closes the case. Status labels describe the record, not a collection point.</p>')}
        ${faq('What can other people see on a listing?', '<p>Item type, category, general area, date, a photo if uploaded, and the ownership question for found items. Names, contact details, proof answers, and claim details stay with staff.</p>')}
        ${faq('Do I need an account?', '<p>No. Browsing and reporting work as a guest. Claims and ongoing updates need either a campus sign-in or a confirmed guest link.</p>')}
        ${faq('What if my private link is shared?', '<p>Anyone with the link can open that private page. Revoke it if you no longer want it active. Revoking stops the page and its updates; it does not undo a report or a verified claim.</p>')}
        ${faq('Where are the desk details?', guidance)}
      </div>
    </section>
    <section class="section-block">
      ${sectionHead('Not yet confirmed', 'Details we do not invent', '')}
      <ul class="placeholder-list">
        <li><b>Desk location and hours:</b> ${location || hours ? esc([location, hours].filter(Boolean).join(' · ')) : 'awaiting owner confirmation'}.</li>
        <li><b>Phone or email contact:</b> ${contact ? esc(contact) : 'awaiting owner confirmation'}.</li>
        <li><b>Holding period and deletion rules:</b> awaiting owner decision.</li>
        <li><b>Identity checks at handover:</b> awaiting owner confirmation.</li>
      </ul>
    </section>`;
  }

  async function viewPrivacy() {
    const lock = `<span class="privacy-lock">${icon('lock')}</span>`;
    return `<section class="panel wide-panel">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Privacy'])}
      <p class="eyebrow">Privacy</p><h1>What FindU keeps public</h1>
      <p class="lede">The public board is meant to help someone recognise an item without exposing the person who handed it in.</p>
    </section>
    <section class="section-block privacy-grid">
      <article>${lock}<p class="eyebrow">On the board</p><h2>Visible to anyone</h2>
        <p>Item type, category, general area, date, uploaded photo if one was provided, and the ownership question for found items.</p>
      </article>
      <article>${lock}<p class="eyebrow">Behind the desk</p><h2>Not shown publicly</h2>
        <p>Reporter names, email addresses, phone numbers, proof answers, claim details, and staff notes are not part of public listings.</p>
      </article>
      <article>${lock}<p class="eyebrow">Guest Access Links</p><h2>Private and revocable</h2>
        <p>A guest report or claim gives a long random link. Only a hash is stored on the server. Revoking the link turns off that page and its updates.</p>
      </article>
      <article>${lock}<p class="eyebrow">Updates</p><h2>What email is used for</h2>
        <p>Where email delivery is configured, it is used to confirm control of an address for guest claims and to send the first report link. Ongoing status is shown in the app. If no provider is configured, the service says so plainly.</p>
      </article>
    </section>
    <section class="section-block">
      ${sectionHead('Still to decide', 'Owner decisions', '')}
      <ul class="placeholder-list">
        <li><b>Retention and deletion period:</b> awaiting owner decision.</li>
        <li><b>Approved campus email domains:</b> awaiting owner decision.</li>
        <li><b>Desk contact and handover rules:</b> awaiting owner confirmation.</li>
      </ul>
    </section>`;
  }

  async function viewBootstrap() {
    let status;
    try {
      status = await api('/api/auth/bootstrap/status');
    } catch (err) {
      return `<section class="panel">${messageBox('Bootstrap unavailable', err.message, 'warning')}<button type="button" data-go="home">Back to start</button></section>`;
    }

    if (!status.available) {
      return `<section class="panel wide-panel">
        ${crumbs([{ label: 'Home', go: 'home' }, 'Bootstrap'])}
        <p class="eyebrow">First-admin bootstrap</p>
        <h1>Bootstrap is closed</h1>
        <p>${esc(status.message || 'An admin already exists or bootstrap is not configured.')}</p>
        <p class="fine-print">Bootstrap can only run once, when the database contains zero administrators. It cannot be reopened.</p>
        <div class="button-row"><button type="button" data-go="home">Back to start</button></div>
      </section>`;
    }

    const signedIn = Boolean(state.user);
  const __isAdmin = (state.user && state.user.role === "admin");
    const google = state.providers.google;

    return `<section class="auth-center">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Bootstrap'])}
      <div class="panel auth-panel">
        <p class="eyebrow">First-admin bootstrap</p>
        <h1>Create the first admin</h1>
        <p class="lede">This one-time setup creates the first administrator account for FindU. It can only run once, when no admin exists yet.</p>
        <p class="fine-print"><b>Before starting:</b> you need the one-time bootstrap secret from the service owner. It is configured as a protected environment variable and is not stored in the database.</p>
        ${!signedIn
          ? `<div class="demo-box">
              <p class="eyebrow">Step 1: Sign in with Google</p>
              ${google
                ? `<button type="button" class="google-button" data-act="google">Continue with Google</button><p class="field-note">After signing in, return to this page to enter the bootstrap secret.</p>`
                : messageBox('Google sign-in is not configured', 'Google OAuth is not available on this server. Bootstrap cannot proceed.', 'warning')}
            </div>`
          : `<div class="demo-box">
              <p class="eyebrow">Step 2: Enter the bootstrap secret</p>
              <p class="fine-print">Signed in as ${esc(state.user.name)} (${esc(state.user.email)}). Enter the one-time secret to create the first admin account.</p>
              <form id="bootstrap-form" class="stack-form compact">
                <label>Bootstrap secret<input type="password" name="secret" maxlength="200" required autocomplete="off" placeholder="Enter the one-time bootstrap secret"></label>
                <p class="field-note">Enter the secret provided by the service owner. It is never stored or logged.</p>
                <button type="submit">${icon('check')}<span class="btn-label">Create admin account</span></button>
              </form>
            </div>`
          }
      </div>
    </section>`;
  }

  async function viewReportDone() {
    const r = state.createdReport;
    if (!r) return `<section class="panel">${messageBox('No report to show', 'Start a new report to see confirmation.', 'warning')}<button type="button" data-go="report" data-type="lost">Report an item</button></section>`;
    const matches = r.matches || [];
    return `<section class="panel wide-panel success-panel">
      ${checkMark()}
      ${crumbs([{ label: 'Home', go: 'home' }, 'Report saved'])}
      <p class="eyebrow">Report saved</p>
      <h1>“${esc(r.item.title)}” is on the board</h1>
      <p class="reference">Reference: #${esc(r.item.id)}</p>
      <p class="lede">Your report was saved. ${matches.length ? `${matches.length} possible match${matches.length === 1 ? '' : 'es'} shown below.` : 'No likely matches yet. New listings may appear later.'}</p>
      ${matches.length ? `<div class="item-list">${matches.map((m) => itemCard(m)).join('')}</div>` : ''}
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
      ${checkMark()}
      ${crumbs([{ label: 'Home', go: 'home' }, 'Claim sent'])}
      <p class="eyebrow">Claim sent</p>
      <h1>Your claim for “${esc(c.item.title)}” was sent</h1>
      <p class="lede">It is waiting for staff review. It is not approved, and no handover is arranged yet.</p>
      <div class="next-list"><p class="eyebrow">What happens next</p><ol>
        <li>Staff compare your answer privately with the expected answer.</li>
        <li>You will see the real status under My report.</li>
        <li>Handover details are only added after the owner confirms them.</li>
      </ol></div>
      <div class="button-row"><button type="button" data-go="claims">See my claims</button><button type="button" class="secondary" data-go="help">How claims work</button></div>
    </section>`;
  }

  function deskQueue(claims, selectedId) {
    if (!claims.length) return emptyState('No claims in this view', 'Verified claims will appear here for review.');
    return `<div class="table-wrap"><table class="admin-table claim-queue"><thead><tr>
      <th>ID</th><th>Item</th><th>Status</th><th>Claimant</th><th>Answer match</th><th>Age</th>
    </tr></thead><tbody>${claims.map((c) => `<tr class="${c.id === selectedId ? 'selected' : ''}">
      <td>#${esc(c.id)}</td>
      <td><button type="button" class="text-link" data-act="select-claim" data-id="${c.id}">${esc(c.itemTitle)}</button></td>
      <td>${claimChip(c.decision)}</td>
      <td>${esc(c.claimant ? c.claimant.name : 'Unknown')}</td>
      <td>${c.answerMatches ? `<span class="chip chip-approved">${icon('check')}Matches</span>` : `<span class="chip chip-returned">${icon('close')}Does not match</span>`}</td>
      <td>${esc(ageText(c.createdAt))}</td>
    </tr>`).join('')}</tbody></table></div>`;
  }

  function claimComparison(c) {
    if (!c) return emptyState('Select a claim', 'Choose a row in the queue to compare answers.');
    const claimantAnswer = clean(c.answer) || 'No answer recorded';
    const expectedAnswer = clean(c.expectedAnswer) || 'No expected answer recorded';
    const match = !!c.answerMatches;
    const recommendation = match
      ? { label: 'Ready for staff decision', text: 'The claimant answer matches the expected answer. Review and approve or reject based on policy.' }
      : { label: 'Manual review required', text: 'The claimant answer does not match the expected answer. Approving requires an override reason.' };
    return `<div class="claim-review" data-claim-id="${c.id}">
      <div class="review-head"><h3>${esc(c.itemTitle)} · Claim #${esc(c.id)}</h3>${claimChip(c.decision)}</div>
      <p class="fine-print">Submitted ${esc(fmtDateTime(c.createdAt))} · ${c.claimVerified ? 'Email verified' : 'Not verified'} · ${esc(c.claimant ? c.claimant.email : 'No email')}</p>
      <div class="message-box ${match ? 'success' : 'warning'}" style="margin:12px 0">
        <p class="box-title">Answer match: ${match ? 'Matches' : 'Does not match'}</p>
        <p><b>${esc(recommendation.label)}.</b> ${esc(recommendation.text)}</p>
      </div>
      <div class="compare-grid">
        <div class="compare-col${match ? ' match' : ' mismatch'}">
          <p class="eyebrow">Claimant answer</p><p class="compare-answer">${esc(claimantAnswer)}</p>
          <span class="chip ${match ? 'chip-approved' : 'chip-returned'}">${match ? 'Matches expected answer' : 'Does not match expected answer'}</span>
        </div>
        <div class="compare-col">
          <p class="eyebrow">Expected answer (staff only)</p><p class="compare-answer">${esc(expectedAnswer)}</p>
          <span class="fine-print">Compare carefully before deciding.</span>
        </div>
      </div>
      ${!match ? '<label class="field"><span class="field-label">Override reason (required to approve anyway)</span><input class="review-override" maxlength="200" autocomplete="off" placeholder="Explain why this claim should be approved despite mismatch"></label>' : ''}
      <label class="field"><span class="field-label">Rejection reason (required if rejecting)</span><input class="review-reason" maxlength="200" autocomplete="off" placeholder="Reason recorded for staff/audit"></label>
      <div class="sticky-actions">
        <button type="button" data-act="decide" data-decision="approve" data-id="${c.id}"${c.decision !== 'pending' ? ' disabled' : ''}>${icon('check')}<span class="btn-label">Approve claim</span></button>
        <button type="button" class="secondary danger-btn" data-act="decide" data-decision="reject" data-id="${c.id}"${c.decision !== 'pending' ? ' disabled' : ''}>${icon('close')}<span class="btn-label">Reject claim</span></button>
        <span class="fine-print">Decision is recorded with actor and timestamp.</span>
      </div>
    </div>`;
  }

  async function viewDesk() {
    if (!isStaff()) {
      return `<section class="panel">${messageBox('Staff only', 'The Control Desk is restricted to staff and admin accounts.', 'warning')}<button type="button" data-go="home">Back to start</button></section>`;
    }
    const admin = state.user.role === 'admin';
    let pending;
    let approved;
    let allClaims;
    let stats;
    let links;
    let audit;
    let users;
    let settings;
    try {
      [pending, approved, allClaims, stats, links, audit] = await Promise.all([
        api('/api/claims?decision=pending'),
        api('/api/claims?decision=approved'),
        api('/api/claims'),
        api('/api/admin/stats'),
        api('/api/admin/links'),
        api('/api/admin/audit')
      ]);
    } catch (err) {
      return `<section class="panel">${messageBox('Control Desk unavailable', err.message, 'warning')}<button type="button" data-act="retry">Try again</button></section>`;
    }

    let controlError = '';
    if (admin) {
      try {
        [users, settings] = await Promise.all([api('/api/admin/users'), api('/api/admin/settings')]);
      } catch (err) {
        controlError = err.message;
        users = { users: [] };
        settings = { settings: {} };
      }
    }

    const byStatus = stats.byStatus || {};
    const open = (byStatus.Lost || 0) + (byStatus.Found || 0) + (byStatus['Claim Pending'] || 0);
    const pendingClaims = pending.claims || [];
    const approvedClaims = approved.claims || [];
    const all = allClaims.claims || [];
    state.claimsAll = all;
    const awaiting = approvedClaims.filter((c) => !c.handedOver);
    const linkRows = links.links || [];
    const activeLinks = linkRows.filter((l) => !l.revoked).length;
    const events = audit.events || [];
    const userRows = users ? users.users || [] : [];
    const settingRows = settings ? settings.settings || {} : {};

    const tabMap = { manage: 'claims' };
    const rawTab = tabMap[state.deskTab] || state.deskTab;
    const tabs = [
      ['overview', 'Overview'], ['claims', 'Claims'], ['handover', 'Handovers'],
      ['items', 'Items'], ['links', 'Guest Access Links']
    ];
    if (admin) tabs.push(['users', 'Users'], ['settings', 'Settings']);
    tabs.push(['audit', 'Audit']);
    const tab = tabs.some((t) => t[0] === rawTab) ? rawTab : 'overview';

    const tabBar = `<div class="desk-tabs" role="tablist" aria-label="Control Desk sections">
      ${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${id === tab}" data-act="desk-tab" data-tab="${id}">${esc(label)}</button>`).join('')}
    </div>`;
    const panel = (id, _title, body) => `<section class="desk-panel" id="desk-${id}" role="tabpanel"${id === tab ? '' : ' hidden'}>${body}</section>`;

    const filters = [['pending', 'Under review'], ['approved', 'Approved'], ['rejected', 'Not approved'], ['all', 'All']];
    const filteredClaims = (state.deskClaimFilter === 'all'
      ? all
      : all.filter((c) => c.decision === state.deskClaimFilter))
      .slice()
      .sort((a,b) => {
        const order = { pending: 0, approved: 1, rejected: 2 };
        const da = order[a.decision] ?? 3, db = order[b.decision] ?? 3;
        if (da !== db) return da - db;
        if (a.decision === 'pending') {
          if (Boolean(a.answerMatches) !== Boolean(b.answerMatches)) return a.answerMatches ? 1 : -1;
          return new Date(a.createdAt) - new Date(b.createdAt);
        }
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
    const selected = filteredClaims.find((c) => c.id === state.selectedClaimId) || filteredClaims[0] || null;
    state.selectedClaimId = selected ? selected.id : null;
    const claimsBody = `<div class="desk-filter-tabs" role="tablist" aria-label="Claim status">
        ${filters.map(([id, label]) => `<button type="button" role="tab" aria-selected="${state.deskClaimFilter === id}" data-act="claim-filter" data-filter="${id}">${esc(label)}</button>`).join('')}
      </div>
      ${deskQueue(filteredClaims, state.selectedClaimId)}
      ${claimComparison(selected)}
      ${admin ? `
        <div class="admin-claims-extra">
          <button type="button" class="secondary small" data-act="claim-approve" data-id="${selected?.id || ''}" title="Approve claim">Approve</button>
          <button type="button" class="secondary small" data-act="claim-reject" data-id="${selected?.id || ''}" title="Reject claim">Reject</button>
        </div>` : ''}`;

    const approvedSorted = approvedClaims.slice().sort((a,b) => {
      if (Boolean(a.handedOver) !== Boolean(b.handedOver)) return a.handedOver ? 1 : -1;
      return a.handedOver ? (new Date(b.createdAt)-new Date(a.createdAt)) : (new Date(a.createdAt)-new Date(b.createdAt));
    });
    const approvedCards = approvedSorted.length
      ? approvedSorted.map((c) => `<article class="handover-card">
          <div class="review-head"><h3>${esc(c.itemTitle)}</h3>${c.handedOver ? '<span class="chip chip-approved">Completed</span>' : '<span class="chip chip-review">Pending handover</span>'}</div>
          <p><b>Claimant:</b> ${esc(c.claimant ? c.claimant.name : '')}</p>
          <p class="fine-print">Submitted ${esc(fmtDateTime(c.createdAt))}</p>
          ${c.handedOver
            ? '<p>Handover recorded. Case closed.</p>'
            : `<button type="button" data-act="handover" data-id="${c.id}" data-title="${esc(c.itemTitle)}">${icon('check')}<span class="btn-label">Record handover</span></button>`}
        </article>`).join('')
      : emptyState('No approved claims', 'Approved claims waiting for handover will appear here.');

    // Admin moderation queue for Items. Visible to both staff and admin.
    let itemsBody;
    try {
      const { items: list, total } = await api('/api/admin/items', { page: 1, pageSize: 50 });
      const itemFilter = state.deskItemFilter || 'all';
      const filteredList = itemFilter === 'all' ? list : list.filter((it) => (it.moderation_state || 'active') === itemFilter);
      const itemFilterBar = `<div class="desk-filter-tabs" role="tablist" aria-label="Item moderation filter">
        ${[['all','All'],['pending','Pending verification'],['active','Active'],['hidden','Hidden'],['archived','Archived'],['removed','Removed']].map(([id,label]) =>
          `<button type="button" role="tab" aria-selected="${itemFilter===id}" data-act="desk-item-filter" data-filter="${id}">${label}</button>`).join('')}
      </div>`;
      if (filteredList && filteredList.length > 0) {
        itemsBody = `${itemFilterBar}<div class="table-wrap"><table class="admin-table"><thead><tr>
          <th>ID</th><th>Type</th><th>Category</th><th>Title</th><th>Location</th><th>Event Date</th><th>Submitted</th><th>Reporter</th><th>Status</th><th>Moderation State</th><th>Actions</th>
        </tr></thead><tbody>
          ${filteredList.map((it) => {
            const ms = it.moderation_state || 'active';
            const mc = ms === 'active' ? '<span class="chip chip-active">active</span>' :
                     ms === 'pending' ? '<span class="chip chip-pending">Pending verification</span>' :
                     ms === 'hidden' ? '<span class="chip chip-hidden">hidden</span>' :
                     ms === 'archived' ? '<span class="chip chip-archived">archived</span>' :
                     ms === 'removed' ? '<span class="chip chip-removed">removed</span>' : ms;
            const statusChipVal = statusChip(it.status);
            const typeBadge = it.type === 'lost' ? '<span class="chip chip-lost">lost</span>' : '<span class="chip chip-found">found</span>';
            const safeReporter = it.reporter_id ? (it.reporter_email ? maskEmail(it.reporter_email) : `User #${it.reporter_id}`) : 'Guest';
            const reasonDisplay = it.moderation_reason ? `<div class="mod-reason">${esc(it.moderation_reason)}</div>` : '';
            return `<tr>
              <td>${it.id}</td><td>${typeBadge}</td><td>${esc(it.category)}</td><td>${esc(it.title)}</td><td>${esc(it.location || '-')}</td><td>${esc(it.event_date || '-')}</td><td>${fmtDateTime(it.created_at)}</td><td>${safeReporter}</td><td>${statusChipVal}</td><td>${mc}${reasonDisplay}</td>
              <td>
                ${ms === 'pending' ? `<button type="button" class="secondary small" data-act="item-verify" data-id="${it.id}" title="Verify and publish to public Browse">Verify and publish</button>` : ''}
                ${ms === 'active' ? `<button type="button" class="secondary small" data-act="item-hide" data-id="${it.id}" title="Hide from public Browse">Hide</button>` : ''}
                ${ms === 'hidden' ? `<button type="button" class="secondary small" data-act="item-unhide" data-id="${it.id}" title="Unhide to public Browse">Show</button>` : ''}
                ${ms !== 'archived' ? `<button type="button" class="secondary small" data-act="item-archive" data-id="${it.id}" title="Archive report">Archive</button>` : ''}
                ${ms !== 'removed' ? `<button type="button" class="secondary small" data-act="item-remove" data-id="${it.id}" title="Mark as removed">Remove</button>` : ''}
                ${ms !== 'active' && ms !== 'pending' ? `<button type="button" class="secondary small" data-act="item-restore" data-id="${it.id}" title="Restore to active">Restore</button>` : ''}
              </td>`;
          }).join('')}
        </tbody></table></div>
        ${total > 50 ? `<div class="pagination">Showing 1-${Math.min(50, total)} of ${total} items</div>` : ''}`;
      } else {
        itemsBody = `${itemFilterBar}${emptyState('No items in moderation queue', 'No reports match the current filter.')}`;
      }
    } catch (e) {
      itemsBody = `<div class="error-state">Failed to load items moderation queue: ${esc(e.message || e)}</div>`;
    }
    const archiveControl = admin
      ? '<button type="button" class="secondary" data-act="archive">Archive expired listings</button>'
      : '<p class="fine-print">Only an admin can archive expired listings.</p>';

    const linkFilter = state.deskLinkFilter || 'all';
    const filteredLinks = linkRows.filter((l) => {
      if (linkFilter === 'active') return !l.revoked;
      if (linkFilter === 'revoked') return l.revoked;
      if (linkFilter === 'verified') return l.verified;
      return true;
    });
    const linkFilterBar = `<div class="desk-filter-tabs" role="tablist" aria-label="Link filter">
      ${[['all','All'],['active','Active'],['revoked','Revoked'],['verified','Verified']].map(([id,label]) =>
        `<button type="button" role="tab" aria-selected="${linkFilter===id}" data-act="desk-link-filter" data-filter="${id}">${label}</button>`).join('')}
    </div>`;
    const linksBody = linkRows.length
      ? `${linkFilterBar}<div class="table-wrap"><table class="admin-table"><thead><tr>
          <th>Item</th><th>Link</th><th>Contact</th><th>Verified</th><th>Claim</th><th>Status</th><th>Created</th><th></th>
        </tr></thead><tbody>
        ${filteredLinks.length ? filteredLinks.map((l) => `<tr>
          <td>${esc(l.itemTitle)}</td>
          <td>${esc(l.purpose)}</td>
          <td>${esc(l.email || 'Not supplied')}</td>
          <td>${l.verified ? 'Yes' : 'No'}</td>
          <td>${esc(l.claimDecision || '—')}</td>
          <td>${l.revoked ? '<span class="chip chip-returned">Revoked</span>' : '<span class="chip chip-approved">Active</span>'}</td>
          <td>${esc(fmtDateTime(l.createdAt))}</td>
          <td>${l.revoked ? '<span class="fine-print">Off</span>' : `<button type="button" class="secondary" data-act="admin-revoke" data-id="${l.id}">Revoke</button>`}</td>
        </tr>`).join('') : `<tr><td colspan="8">${emptyState('No links match this filter', 'Try another filter.')}</td></tr>`}
        </tbody></table></div>`
      : emptyState('No private links yet', 'Guest report and claim links will be listed here without their secrets.');

    const roleOptions = ['student', 'staff', 'admin'];
    const usersBody = userRows.length
      ? `<div class="table-wrap"><table class="admin-table"><thead><tr>
          <th>Name</th><th>Email</th><th>Role</th><th>Change</th>
        </tr></thead><tbody>
        ${userRows.map((u) => `<tr>
          <td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td>
          <td>${u.id === state.user.id
            ? '<span class="chip chip-neutral">You</span>'
            : `<form class="role-form" data-user-id="${u.id}">
                ${combo('role', 'Role for ' + u.email, roleOptions, u.role, 'Choose a role', '')}
                <button type="button" class="secondary" data-act="save-role">Save</button>
              </form>`}</td>
        </tr>`).join('')}
        </tbody></table></div>`
      : emptyState('No users to manage', 'Signed-in accounts will appear here.');

    const field = (key, label, hint) => `<label>${label}
        <input name="${key}" maxlength="160" value="${esc((settingRows[key] || {}).value || '')}">
        <span class="fine-print">${esc(hint)}</span>
      </label>`;
    const settingsBody = `<form id="settings-form" class="settings-form">
      ${field('desk_location', 'Desk location', 'Leave blank to show the unconfirmed placeholder.')}
      ${field('desk_hours', 'Opening hours', 'Only enter hours confirmed by the owner.')}
      ${field('desk_contact', 'Contact method', 'Only enter contact details approved for publication.')}
      ${field('home_notice', 'Home notice', 'Optional short service notice. Leave blank for none.')}
      <div class="button-row"><button type="button" data-act="save-settings">Save desk settings</button></div>
      <p class="fine-print">These values appear on the public Help page and, if set, above the home board. Nothing is invented by FindU.</p>
    </form>`;

    const auditFilter = state.deskAuditFilter || 'all';
    const auditMatch = (e) => {
      const a = String(e.action || '').toLowerCase();
      if (auditFilter === 'all') return true;
      if (auditFilter === 'claim') return a.includes('claim');
      if (auditFilter === 'handover') return a.includes('handover') || a.includes('return');
      if (auditFilter === 'role') return a.includes('role') || a.includes('user');
      if (auditFilter === 'settings') return a.includes('setting');
      if (auditFilter === 'link') return a.includes('link') || a.includes('revoke');
      return true;
    };
    const filteredAudit = events.filter(auditMatch);
    const auditFilterBar = `<div class="desk-filter-tabs" role="tablist" aria-label="Audit filter">
      ${[['all','All'],['claim','Claims'],['handover','Handovers'],['role','Roles'],['settings','Settings'],['link','Links']].map(([id,label]) =>
        `<button type="button" role="tab" aria-selected="${auditFilter===id}" data-act="desk-audit-filter" data-filter="${id}">${label}</button>`).join('')}
    </div>`;
    const auditBody = events.length
      ? `${auditFilterBar}<div class="table-wrap"><table class="admin-table"><thead><tr>
          <th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Detail</th>
        </tr></thead><tbody>
        ${filteredAudit.length ? filteredAudit.map((e) => `<tr>
          <td>${esc(fmtDateTime(e.createdAt))}</td>
          <td>${esc(e.actor)}</td>
          <td>${esc(e.action)}</td>
          <td>${esc(e.targetType || '—')}${e.targetId ? ' #' + e.targetId : ''}</td>
          <td>${esc(e.detail || '—')}</td>
        </tr>`).join('') : `<tr><td colspan="5">${emptyState('No actions match this filter', 'Try another filter.')}</td></tr>`}
        </tbody></table></div>`
      : emptyState('No recorded actions yet', 'Decisions, handovers, role changes and settings edits will appear here.');

    const attentionQueue = (rows, action) => rows.length
      ? `<ul class="attention-list">${rows.slice(0, 5).map((c) => `
          <li>
            <span><b>${esc(c.itemTitle)}</b><small>Claim #${c.id} · ${esc(c.claimant && c.claimant.name ? c.claimant.name : 'Signed-in claimant')} · ${esc(fmtDateTime(c.createdAt))}</small></span>
            ${action(c)}
          </li>`).join('')}</ul>`
      : '<p class="fine-print">Nothing in this queue.</p>';

    const reviewAttention = attentionQueue(pendingClaims, (c) => `<button type="button" class="secondary" data-act="desk-tab" data-tab="claims" data-filter="pending" data-claim-id="${c.id}">Review proof</button>`);
    const completedHandovers = approvedClaims.filter((c) => c.handedOver);
    const handoverAttention = attentionQueue(awaiting, (c) => `<button type="button" class="secondary" data-act="handover" data-id="${c.id}" data-title="${esc(c.itemTitle)}">Record handover</button>`);

    const overviewBody = `<div class="queue-summary">
        <div class="desk-stat-card"><div class="desk-stat-label">Claims to review</div><div class="desk-stat-value">${pendingClaims.length}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Awaiting handover</div><div class="desk-stat-value">${awaiting.length}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Active listings</div><div class="desk-stat-value">${open}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Active guest links</div><div class="desk-stat-value">${activeLinks}</div></div>
        ${admin ? `
        <div class="desk-stat-card"><div class="desk-stat-label">Active reports</div><div class="desk-stat-value">${stats.totalActive}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Hidden reports</div><div class="desk-stat-value">${stats.totalHidden}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Archived reports</div><div class="desk-stat-value">${stats.totalArchived}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Removed reports</div><div class="desk-stat-value">${stats.totalRemoved}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Open lost</div><div class="desk-stat-value">${stats.openLost}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Open found</div><div class="desk-stat-value">${stats.openFound}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Pending claims</div><div class="desk-stat-value">${stats.pendingClaims}</div></div>
        <div class="desk-stat-card"><div class="desk-stat-label">Pending handovers</div><div class="desk-stat-value">${stats.pendingHandovers}</div></div>` : ''}
      </div>
      <div class="attention-grid">
        <section><h3>Claims awaiting review</h3>${reviewAttention}</section>
        <section><h3>Approved, awaiting handover</h3>${handoverAttention}</section>
      </div>
      ${controlError ? messageBox('Some admin controls could not load', controlError, 'warning') : ''}
      ${settingRows.home_notice && settingRows.home_notice.value
        ? `<div class="notice-bar"><b>Current home notice:</b> ${esc(settingRows.home_notice.value)}</div>`
        : ''}
      <p class="fine-print">Counts reflect this database only. No handover is confirmed until it is recorded.</p>
      <div class="button-row">
        <button type="button" class="secondary" data-act="desk-tab" data-tab="claims">Review claims</button>
        <button type="button" class="secondary" data-act="desk-tab" data-tab="links">Manage links</button>
        ${admin ? '<button type="button" class="secondary" data-act="desk-tab" data-tab="settings">Desk settings</button>' : ''}
      </div>`;

    const panels = {
      overview: panel('overview', 'Overview', overviewBody),
      claims: panel('claims', 'Claims', claimsBody),
      handover: panel('handover', 'Handovers', approvedCards),
      items: panel('items', 'Items', `${itemsBody}<div class="button-row">${archiveControl}</div>`),
      links: panel('links', 'Guest Access Links', linksBody),
      ...(admin ? { users: panel('users', 'Users & Roles', usersBody), settings: panel('settings', 'Settings', settingsBody) } : {}),
      audit: panel('audit', 'Audit', auditBody)
    };
    return `<section class="panel wide-panel portal-shell">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Management Portal'])}
      ${tabBar}
      ${Object.values(panels).join('')}
    </section>`;
  }

  // ---------- Admin panel view
  async function viewAdmin() {
    if (!state.user || state.user.role !== 'admin') {
      return `<section class="panel">${messageBox('Admin panel', 'Admin access denied. Returning home.', 'warning')}<button type="button" data-go="home">Back to start</button></section>`;
    }
    let stats;
    let links;
    let audit;
    let users;
    let settings;
    try {
      [stats, links, audit, users, settings] = await Promise.all([
        api('/api/admin/stats'),
        api('/api/admin/links'),
        api('/api/admin/audit'),
        api('/api/admin/users'),
        api('/api/admin/settings')
      ]);
    } catch (err) {
      return `<section class="panel">${messageBox('Admin panel unavailable', err.message, 'warning')}<button type="button" data-act="retry">Try again</button><button type="button" data-go="home">Back to home</button></section>`;
    }

    const admin = true;
    const byStatus = stats.byStatus || {};
    const open = (byStatus.Lost || 0) + (byStatus.Found || 0) + (byStatus['Claim Pending'] || 0);
    const events = audit.events || [];
    const userRows = users ? users.users || [] : [];
    const settingRows = settings ? settings.settings || {} : {};

    const tabs = [
      ['overview', 'Overview'], ['items', 'Items / Moderation'], ['claims', 'Claims'],
      ['handovers', 'Handovers'], ['settings', 'Settings'], ['users', 'Users & Roles'], ['audit', 'Audit']
    ];
    const tab = tabs.some((t) => t[0] === state.adminTab) ? state.adminTab : 'overview';

    const tabBar = `<div class="desk-tabs" role="tablist" aria-label="Admin panel sections">
      ${tabs.map(([id, label]) => `<button type="button" role="tab" aria-selected="${id === tab}" data-act="admin-tab" data-tab="${id}">${esc(label)}</button>`).join('')}
      <button type="button" data-act="logout" style="margin-left:auto; background:#dc2626; color:#white;">Sign out</button>
    </div>`;
    const panel = (id, _title, body) => `<section class="admin-panel" id="admin-${id}" role="tabpanel"${id === tab ? '' : ' hidden'}>${body}</section>`;

    // Overview stats
    const statCard = (label, value, act, tab, filter) => `<button type="button" class="desk-stat-card stat-clickable" data-act="${act}" ${tab?`data-tab="${tab}"`:''} ${filter?`data-filter="${filter}"`:''}><div class="desk-stat-label">${label}</div><div class="desk-stat-value">${value}</div></button>`;
    const overviewBody = `<div class="queue-summary">
        ${statCard('Active reports', stats.totalActive, 'admin-tab', 'items')}
        ${statCard('Hidden reports', stats.totalHidden, 'admin-tab', 'items')}
        ${statCard('Archived reports', stats.totalArchived, 'admin-tab', 'items')}
        ${statCard('Removed reports', stats.totalRemoved, 'admin-tab', 'items')}
        ${statCard('Open lost', stats.openLost, 'admin-tab', 'items')}
        ${statCard('Open found', stats.openFound, 'admin-tab', 'items')}
        ${statCard('Pending claims', stats.pendingClaims, 'admin-tab', 'claims')}
        ${statCard('Pending handovers', stats.pendingHandovers, 'admin-tab', 'handovers')}
      </div>
      <div class="attention-grid">
        <section><h3>Resolution Center</h3><p class="fine-print">Priority work that needs action now.</p>
          <ul class="attention-list">
            ${stats.pendingClaims > 0 ? `<li><span><b>${stats.pendingClaims} claim(s)</b> awaiting review</span><button type="button" class="secondary small" data-act="admin-tab" data-tab="claims">Review</button></li>` : ''}
            ${stats.pendingHandovers > 0 ? `<li><span><b>${stats.pendingHandovers} handover(s)</b> pending</span><button type="button" class="secondary small" data-act="admin-tab" data-tab="handovers">View</button></li>` : ''}
            ${stats.totalHidden > 0 ? `<li><span><b>${stats.totalHidden} hidden report(s)</b></span><button type="button" class="secondary small" data-act="admin-tab" data-tab="items">Moderate</button></li>` : ''}
            ${!stats.pendingClaims && !stats.pendingHandovers && !stats.totalHidden ? '<li><span class="fine-print">No urgent items right now.</span></li>' : ''}
          </ul>
        </section>
        <section><h3>Recent moderation actions</h3>
          ${stats.recentModeration && stats.recentModeration.length
            ? `<ul class="attention-list">${stats.recentModeration.map((e) => `<li><span>${esc(e.actor)} · ${esc(e.action)} · #${e.targetId}</span><span class="fine-print">${esc(fmtDateTime(e.createdAt))}${e.detail ? ` · ${esc(e.detail)}` : ''}</span></li>`).join('')}</ul>`
            : '<p class="fine-print">No recent moderation actions.</p>'}</section>
      </div>
      <div class="attention-grid" style="margin-top:16px">
        <section><h3>Recent administrative actions</h3>
          ${stats.recentAdmin && stats.recentAdmin.length
            ? `<ul class="attention-list">${stats.recentAdmin.map((e) => `<li><span>${esc(e.actor)} · ${esc(e.action)} · #${e.targetId}</span><span class="fine-print">${esc(fmtDateTime(e.createdAt))}${e.detail ? ` · ${esc(e.detail)}` : ''}</span></li>`).join('')}</ul>`
            : '<p class="fine-print">No recent administrative actions.</p>'}</section>
      </div>`;

    // Items moderation queue (inline in admin panel)
    let itemsBody;
    try {
      const { items: list, total } = await api('/api/admin/items', { page: 1, pageSize: 50 });
      const itemFilter = state.adminItemFilter || 'all';
      const filteredList = itemFilter === 'all' ? list : list.filter((it) => (it.moderation_state || 'active') === itemFilter);
      const itemFilterBar = `<div class="desk-filter-tabs" role="tablist" aria-label="Item moderation filter">
        ${[['all','All'],['pending','Pending verification'],['active','Active'],['hidden','Hidden'],['archived','Archived'],['removed','Removed']].map(([id,label]) =>
          `<button type="button" role="tab" aria-selected="${itemFilter===id}" data-act="admin-item-filter" data-filter="${id}">${label}</button>`).join('')}
      </div>`;
      if (filteredList && filteredList.length > 0) {
        itemsBody = `${itemFilterBar}<div class="table-wrap"><table class="admin-table"><thead><tr>
          <th>ID</th><th>Type</th><th>Category</th><th>Title</th><th>Location</th><th>Event Date</th><th>Submitted</th><th>Reporter</th><th>Status</th><th>Moderation State</th><th>Actions</th>
        </tr></thead><tbody>
          ${filteredList.map((it) => {
            const ms = it.moderation_state || 'active';
            const mc = ms === 'active' ? '<span class="chip chip-active">active</span>' :
                     ms === 'pending' ? '<span class="chip chip-pending">Pending verification</span>' :
                     ms === 'hidden' ? '<span class="chip chip-hidden">hidden</span>' :
                     ms === 'archived' ? '<span class="chip chip-archived">archived</span>' :
                     ms === 'removed' ? '<span class="chip chip-removed">removed</span>' : ms;
            const statusChipVal = statusChip(it.status);
            const typeBadge = it.type === 'lost' ? '<span class="chip chip-lost">lost</span>' : '<span class="chip chip-found">found</span>';
            const safeReporter = it.reporter_id ? (it.reporter_email ? maskEmail(it.reporter_email) : `User #${it.reporter_id}`) : 'Guest';
            return `<tr>
              <td>${it.id}</td><td>${typeBadge}</td><td>${esc(it.category)}</td><td>${esc(it.title)}</td><td>${esc(it.location || '-')}</td><td>${esc(it.event_date || '-')}</td><td>${fmtDateTime(it.created_at)}</td><td>${safeReporter}</td><td>${statusChipVal}</td><td>${mc}</td>
              <td>
                ${ms === 'pending' ? `<button type="button" class="secondary small" data-act="item-verify" data-id="${it.id}" title="Verify and publish to public Browse">Verify and publish</button>` : ''}
                ${ms === 'active' ? `<button type="button" class="secondary small" data-act="item-hide" data-id="${it.id}" title="Hide from public Browse">Hide</button>` : ''}
                ${ms === 'hidden' ? `<button type="button" class="secondary small" data-act="item-unhide" data-id="${it.id}" title="Unhide to public Browse">Show</button>` : ''}
                ${ms !== 'archived' ? `<button type="button" class="secondary small" data-act="item-archive" data-id="${it.id}" title="Archive report">Archive</button>` : ''}
                ${ms !== 'removed' ? `<button type="button" class="secondary small" data-act="item-remove" data-id="${it.id}" title="Mark as removed">Remove</button>` : ''}
                ${ms !== 'active' && ms !== 'pending' ? `<button type="button" class="secondary small" data-act="item-restore" data-id="${it.id}" title="Restore to active">Restore</button>` : ''}
              </td>`;
          }).join('')}
        </tbody></table></div>
        ${total > 50 ? `<div class="pagination">Showing 1-${Math.min(50, total)} of ${total} items</div>` : ''}`;
      } else {
        itemsBody = `${itemFilterBar}${emptyState('No items in moderation queue', 'No reports match the current filter.')}`;
      }
    } catch (e) {
      itemsBody = `<div class="error-state">Failed to load items moderation queue: ${esc(e.message || e)}</div>`;
    }

    // Claims (admin view)
    let claimsBody;
    let allClaimsForAdmin = [];
    try {
      const allClaims = await api('/api/claims');
      const claims = allClaims.claims || [];
      allClaimsForAdmin = claims;
      state.claimsAll = claims;
      const pendingClaims = claims.filter((c) => c.decision === 'pending');
      const approvedClaims = claims.filter((c) => c.decision === 'approved');
      const rejectedClaims = claims.filter((c) => c.decision === 'rejected');
      claimsBody = `<div class="desk-filter-tabs" role="tablist" aria-label="Claim status">
          <button type="button" role="tab" data-act="admin-claim-filter" data-filter="pending" ${state.adminClaimFilter === 'pending' ? 'aria-selected="true"' : ''}>Under review (${pendingClaims.length})</button>
          <button type="button" role="tab" data-act="admin-claim-filter" data-filter="approved" ${state.adminClaimFilter === 'approved' ? 'aria-selected="true"' : ''}>Approved (${approvedClaims.length})</button>
          <button type="button" role="tab" data-act="admin-claim-filter" data-filter="rejected" ${state.adminClaimFilter === 'rejected' ? 'aria-selected="true"' : ''}>Not approved (${rejectedClaims.length})</button>
          <button type="button" role="tab" data-act="admin-claim-filter" data-filter="all" ${state.adminClaimFilter === 'all' ? 'aria-selected="true"' : ''}>All (${claims.length})</button>
        </div>
        ${(() => {
          const filtered = claims
            .filter((c) => state.adminClaimFilter === 'all' || c.decision === state.adminClaimFilter)
            .slice()
            .sort((a,b) => {
              const order = { pending: 0, approved: 1, rejected: 2 };
              const da = order[a.decision] ?? 3, db = order[b.decision] ?? 3;
              if (da !== db) return da - db;
              if (a.decision === 'pending') {
                if (Boolean(a.answerMatches) !== Boolean(b.answerMatches)) return a.answerMatches ? 1 : -1;
                return new Date(a.createdAt) - new Date(b.createdAt);
              }
              return new Date(b.createdAt) - new Date(a.createdAt);
            });
          const selected = filtered.find(c => c.id === state.selectedClaimId) || filtered[0] || null;
          state.selectedClaimId = selected ? selected.id : null;
          return `
        <div class="table-wrap"><table class="admin-table claim-queue"><thead><tr>
          <th>ID</th><th>Item</th><th>Claimant</th><th>Decision</th><th>Match</th><th>Submitted</th><th>Actions</th>
        </tr></thead><tbody>
          ${filtered.length ? filtered.map((c) => `<tr class="${c.id===state.selectedClaimId?'selected':''}">
            <td>#${c.id}</td>
            <td><button type="button" class="text-link" data-act="select-claim" data-id="${c.id}">${esc(c.itemTitle)}</button></td>
            <td>${esc(c.claimant ? c.claimant.name : (c.claimant_name || c.claimant_email || 'Guest'))}</td>
            <td>${claimChip(c.decision)}</td>
            <td>${c.answerMatches ? '<span class="chip chip-approved">Matches</span>' : '<span class="chip chip-returned">Mismatch</span>'}</td>
            <td>${fmtDateTime(c.createdAt)}</td>
            <td>${c.decision === 'pending' ? `<button type="button" class="secondary small" data-act="admin-claim-approve" data-id="${c.id}">Approve</button> <button type="button" class="secondary small" data-act="admin-claim-reject" data-id="${c.id}">Reject</button>` : '<span class="fine-print">Decided</span>'}</td>
          </tr>`).join('') : `<tr><td colspan="7">${emptyState('No claims in this view','Claims matching this filter will appear here.')}</td></tr>`}
        </tbody></table></div>
        ${claimComparison(selected)}
        `;
        })()}`;
    } catch (e) {
      claimsBody = `<div class="error-state">Failed to load claims: ${esc(e.message || e)}</div>`;
    }

    // Users and roles
    let usersBody;
    if (userRows.length > 0) {
      usersBody = `<div class="table-wrap"><table class="admin-table"><thead><tr>
        <th>Name</th><th>Email</th><th>Role</th><th>Actions</th>
      </tr></thead><tbody>
        ${userRows.map((u) => `<tr>
          <td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td>
          <td>
            ${u.id === state.user.id ? '<span class="chip chip-neutral">You (self)</span>' : `
            <form class="role-form" data-user-id="${u.id}">
              ${combo('role', 'Role for ' + u.email, ['student', 'staff', 'admin'], u.role, 'Choose a role', '')}
              <button type="button" class="secondary" data-act="save-role">Save</button>
            </form>`}
          </td>
        </tr>`).join('')}
      </tbody></table></div>`;
    } else {
      usersBody = emptyState('No users to manage', 'Signed-in accounts will appear here.');
    }

    // Settings
    let settingsBody;
    const settingMeta = {
      handover_policy: { label: 'Handover approval policy', hint: 'Use admin_approval_required (default) or staff_can_finalize.', group: 'Workflow policies' },
      reports_accepted: { label: 'New report submissions', hint: 'true to accept new reports, false to pause submissions.', group: 'Report permissions' },
      public_service_notice: { label: 'Public service notice', hint: 'Optional notice shown on public pages.', group: 'Public information' },
      desk_location: { label: 'Desk location', hint: 'Physical desk location for handovers.', group: 'Public information' },
      desk_hours: { label: 'Opening hours', hint: 'Desk operating hours.', group: 'Public information' },
      desk_contact: { label: 'Contact method', hint: 'Desk contact email or phone.', group: 'Public information' },
      home_notice: { label: 'Home notice', hint: 'Notice shown on the home page.', group: 'Public information' }
    };
    const groups = ['Workflow policies', 'Report permissions', 'Public information'];
    settingsBody = `<form id="admin-settings-form" class="settings-form settings-grouped">
      ${groups.map(group => {
        const keys = Object.keys(settingMeta).filter(k => settingMeta[k].group === group);
        return `<section class="settings-group"><h3>${esc(group)}</h3>
          ${keys.map(key => {
            const val = settingRows[key] ? settingRows[key].value : '';
            const m = settingMeta[key];
            return `<label>${esc(m.label)}
              <input name="${key}" maxlength="160" value="${esc(val)}">
              <span class="fine-print">${esc(m.hint)}</span>
            </label>`;
          }).join('')}
        </section>`;
      }).join('')}
      <div class="button-row"><button type="button" data-act="save-settings">Save settings</button></div>
      <p class="fine-print">Changes are saved by the existing settings API and audited where supported.</p>
    </form>`;

    // Audit trail
    let auditBody;
    const auditFilter = state.adminAuditFilter || 'all';
    const auditMatch = (e) => {
      const a = String(e.action || '').toLowerCase();
      if (auditFilter === 'all') return true;
      if (auditFilter === 'claim') return a.includes('claim');
      if (auditFilter === 'handover') return a.includes('handover') || a.includes('return');
      if (auditFilter === 'role') return a.includes('role') || a.includes('user');
      if (auditFilter === 'settings') return a.includes('setting');
      if (auditFilter === 'link') return a.includes('link') || a.includes('revoke');
      return true;
    };
    const filteredAudit = events.filter(auditMatch);
    const auditFilterBar = `<div class="desk-filter-tabs" role="tablist" aria-label="Audit filter">
      ${[['all','All'],['claim','Claims'],['handover','Handovers'],['role','Roles'],['settings','Settings'],['link','Links']].map(([id,label]) =>
        `<button type="button" role="tab" aria-selected="${auditFilter===id}" data-act="admin-audit-filter" data-filter="${id}">${label}</button>`).join('')}
    </div>`;
    if (events.length > 0) {
      auditBody = `${auditFilterBar}<div class="table-wrap"><table class="admin-table"><thead><tr>
        <th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>Detail</th>
      </tr></thead><tbody>
        ${filteredAudit.length ? filteredAudit.map((e) => `<tr>
          <td>${esc(fmtDateTime(e.createdAt))}</td><td>${esc(e.actor)}</td><td>${esc(e.action)}</td>
          <td>${esc(e.targetType || '—')}${e.targetId ? ' #' + e.targetId : ''}</td><td>${esc(e.detail || '—')}</td>
        </tr>`).join('') : `<tr><td colspan="5">${emptyState('No actions match this filter', 'Try another filter.')}</td></tr>`}
      </tbody></table></div>`;
    } else {
      auditBody = emptyState('No recorded actions yet', 'Moderation, role changes, handovers, and settings edits will appear here.');
    }

    // Handovers - real data from /api/handovers (Admin only)
    let handoversBody;
    try {
      const handoverData = await api('/api/admin/handovers?status=all');
      const handovers = handoverData.handovers || [];
      const byStatus = {};
      for (const h of handovers) {
        (byStatus[h.status] = byStatus[h.status] || []).push(h);
      }
      const pending = (byStatus.pending || []).sort((a,b)=>new Date(a.requested_at)-new Date(b.requested_at));
      const approved = (byStatus.approved || []).sort((a,b)=>new Date(b.approved_at||b.requested_at)-new Date(a.approved_at||a.requested_at));
      const rejected = (byStatus.rejected || []).sort((a,b)=>new Date(b.requested_at)-new Date(a.requested_at));
      const reversed = (byStatus.reversed || []).sort((a,b)=>new Date(b.reversed_at||b.requested_at)-new Date(a.reversed_at||a.requested_at));
      const hFilter = state.adminHandoverFilter || 'all';
      const hList = hFilter === 'pending' ? pending : hFilter === 'approved' ? approved : hFilter === 'rejected' ? rejected : hFilter === 'reversed' ? reversed : handovers;
      handoversBody = `
        <div class="queue-summary">
          <div class="desk-stat-card"><div class="desk-stat-label">Pending handover</div><div class="desk-stat-value">${pending.length}</div></div>
          <div class="desk-stat-card"><div class="desk-stat-label">Completed</div><div class="desk-stat-value">${approved.length}</div></div>
          <div class="desk-stat-card"><div class="desk-stat-label">All handovers</div><div class="desk-stat-value">${handovers.length}</div></div>
        </div>
        <div class="desk-filter-tabs" role="tablist" aria-label="Handover filter">
          ${[['all','All'],['pending','Pending approval'],['approved','Completed'],['rejected','Rejected'],['reversed','Reversed']].map(([id,label]) =>
            `<button type="button" role="tab" aria-selected="${hFilter===id}" data-act="admin-handover-filter" data-filter="${id}">${label}</button>`).join('')}
        </div>
        ${hList.length ? `<div class="table-wrap"><table class="admin-table"><thead><tr>
          <th>Handover</th><th>Claim</th><th>Item</th><th>Claimant</th><th>Staff</th><th>Status</th><th>Requested</th><th>Approved</th><th>Action</th>
        </tr></thead><tbody>${hList.map(h => {
          const chipClass = h.status === 'pending' ? 'chip-review' : h.status === 'approved' ? 'chip-approved' : 'chip-returned';
          const action = h.status === 'pending'
            ? `<button type="button" class="secondary small" data-act="admin-handover-approve" data-id="${h.id}" data-title="${esc(h.item_title)}" title="Approve handover">Approve</button>`
            : h.status === 'approved'
            ? `<span class="fine-print">Case closed</span>`
            : `<span class="fine-print">${esc(h.status)}</span>`;
          return `<tr>
            <td>#${h.id}</td><td>#${h.claim_id}</td><td>${esc(h.item_title)}</td><td>${esc(h.claimant_name || h.claimant_email || 'Guest')}</td>
            <td>${esc(h.staff_name || '—')}</td>
            <td><span class="chip ${chipClass}">${esc(h.status)}</span></td>
            <td>${esc(fmtDateTime(h.requested_at))}</td>
            <td>${esc(fmtDateTime(h.approved_at || h.reversed_at))}</td>
            <td>${action}</td>
          </tr>`;
        }).join('')}</tbody></table></div>` : emptyState('No handovers in this view', 'Record a handover from the Claims tab, then approve it here.')}
      `;
    } catch (e) {
      handoversBody = `<div class="error-state">Failed to load handovers: ${esc(e.message || e)}</div>`;
    }

    const panels = {
      overview: panel('overview', 'Overview', overviewBody),
      items: panel('items', 'Items / Moderation', itemsBody),
      claims: panel('claims', 'Claims', claimsBody),
      handovers: panel('handovers', 'Handovers', handoversBody),
      settings: panel('settings', 'Settings', settingsBody),
      users: panel('users', 'Users & Roles', usersBody),
      audit: panel('audit', 'Audit', auditBody)
    };

    return `<section class="panel wide-panel admin-panel-page portal-shell">
      ${crumbs([{ label: 'Home', go: 'home' }, 'Management Portal'])}
      ${tabBar}
      ${Object.values(panels).join('')}
    </section>`;
  }

  // ---------- component interactions

  function closeCombo(root) {
    if (!root || !root.classList.contains('open')) return;
    root.classList.remove('open');
    const trigger = root.querySelector('.combo-trigger');
    const pop = root.querySelector('.combo-pop');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
    if (pop) pop.hidden = true;
  }

  function openCombo(root) {
    document.querySelectorAll('.combo.open').forEach(closeCombo);
    if (!root) return;
    const pop = root.querySelector('.combo-pop');
    const trigger = root.querySelector('.combo-trigger');
    const search = root.querySelector('.combo-search');
    if (!pop || !trigger) return;
    if (search) {
      search.value = '';
      Array.from(root.querySelectorAll('.combo-option')).forEach((o) => { o.hidden = false; });
      const empty = root.querySelector('.combo-empty');
      if (empty) empty.hidden = true;
    }
    root.classList.remove('drop-up');
    const rect = trigger.getBoundingClientRect();
    if (window.innerHeight - rect.bottom < 340 && rect.top > 340) root.classList.add('drop-up');
    root.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
    pop.hidden = false;
    if (search) search.focus();
  }

  function setComboValue(root, value) {
    if (!root) return;
    const hidden = root.querySelector('input[type="hidden"]');
    const safeValue = String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const current = root.querySelector('.combo-option[data-value="' + safeValue + '"]');
    if (hidden) hidden.value = String(value);
    Array.from(root.querySelectorAll('.combo-option')).forEach((o) => {
      o.setAttribute('aria-selected', String(o.dataset.value === String(value)));
    });
    const label = current && current.querySelector('.combo-option-label')
      ? current.querySelector('.combo-option-label').textContent
      : (root.querySelector('.combo-trigger .combo-value') || {}).textContent;
    const display = root.querySelector('.combo-trigger .combo-value');
    if (display && label) display.textContent = label;
    closeCombo(root);
    const trigger = root.querySelector('.combo-trigger');
    if (trigger) trigger.focus();
    if (hidden) hidden.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function closeDate(root, returnFocus) {
    if (!root) return;
    root.classList.remove('open');
    const pop = root.querySelector('.date-pop');
    const trigger = root.querySelector('.date-trigger');
    if (pop) pop.hidden = true;
    if (trigger) {
      trigger.setAttribute('aria-expanded', 'false');
      if (returnFocus) trigger.focus();
    }
  }

  function openDate(root) {
    document.querySelectorAll('.date-field.open').forEach((node) => closeDate(node));
    if (!root) return;
    const pop = root.querySelector('.date-pop');
    const trigger = root.querySelector('.date-trigger');
    if (!pop || !trigger) return;
    if (!pop.innerHTML) pop.innerHTML = calendarMarkup(root);
    root.classList.add('open');
    trigger.setAttribute('aria-expanded', 'true');
    pop.hidden = false;
    const first = pop.querySelector('.date-day.selected:not([disabled])') || pop.querySelector('.date-day:not([disabled])');
    if (first) first.focus();
  }

  function setDateValue(root, value) {
    if (!root || !parseDate(value)) return;
    const hidden = root.querySelector('input[type="hidden"]');
    const display = root.querySelector('.date-value');
    if (hidden) {
      hidden.value = value;
      hidden.dispatchEvent(new Event('change', { bubbles: true }));
    }
    root.dataset.value = value;
    const parsed = parseDate(value);
    root.dataset.cursorY = parsed.getFullYear();
    root.dataset.cursorM = parsed.getMonth() + 1;
    const pop = root.querySelector('.date-pop');
    if (pop) pop.innerHTML = '';
    if (display) display.textContent = fmtDate(value);
    closeDate(root, true);
  }

  function openFilterSheet() {
    const shell = document.getElementById('filter-shell');
    if (!shell) return;
    shell.classList.add('open');
    const scrim = shell.querySelector('.sheet-scrim');
    if (scrim) scrim.hidden = false;
    const sheet = shell.querySelector('#filter-form');
    if (sheet) sheet.setAttribute('aria-hidden', 'false');
    const first = shell.querySelector('#filter-form input[type="search"]');
    if (first) first.focus();
  }

  function closeFilterSheet() {
    const shell = document.getElementById('filter-shell');
    if (!shell) return;
    shell.classList.remove('open');
    const scrim = shell.querySelector('.sheet-scrim');
    if (scrim) scrim.hidden = true;
    const sheet = shell.querySelector('#filter-form');
    if (sheet) sheet.setAttribute('aria-hidden', 'true');
  }

  function persistFilters() {
    storeSet('findu.filters', state.filters);
  }

  function persistViewMode() {
    storeSet('findu.viewMode', state.viewMode);
  }

  function syncCodeBoxes(box) {
    const wrap = box.closest('[data-code-boxes]');
    if (!wrap) return;
    const boxes = Array.from(wrap.querySelectorAll('.code-box'));
    const digits = boxes.map((b) => clean(b.value).replace(/\D/g, '').slice(-1)).join('');
    const hidden = wrap.querySelector('input[type="hidden"]');
    if (hidden) hidden.value = digits;
    return boxes;
  }

  async function copyText(text, inputId) {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied', 'success');
    } catch (_err) {
      const input = document.getElementById(inputId);
      if (input) { input.focus(); input.select(); }
      else if (inputId === 'current-url') {
        const temp = document.createElement('input');
        temp.value = text;
        document.body.appendChild(temp);
        temp.select();
        toast('Select and copy the highlighted link.', 'info');
        return;
      }
      toast('Select and copy the highlighted link.', 'info');
    }
  }

  async function decideClaim(decision, button) {
    const id = button && button.dataset.id ? Number(button.dataset.id) : state.selectedClaimId;
    const c = state.claimsAll.find((row) => row.id === id);
    if (!c) return toast('Select a claim first.', 'warning');
    if (c.decision !== 'pending') return toast('This claim was already decided.', 'warning');
    const review = document.querySelector('.claim-review');
    const typedReason = review && review.querySelector('.review-reason') ? clean(review.querySelector('.review-reason').value) : '';
    const typedOverride = review && review.querySelector('.review-override') ? clean(review.querySelector('.review-override').value) : '';
    const title = c.itemTitle || 'this item';
    const body = { decision, reason: '' };

    if (decision === 'reject') {
      const answer = await openDialog({
        title: 'Reject this claim?',
        message: `The claim for ${title} will be marked Not approved. The claimant is told only that it was not approved; staff record the reason.`,
        confirmLabel: 'Reject claim', cancelLabel: 'Keep reviewing', danger: true,
        requireReason: true, reasonLabel: 'Rejection reason', reasonValue: typedReason
      });
      if (!answer.ok) return;
      body.reason = answer.reason;
    } else if (!c.answerMatches) {
      const answer = await openDialog({
        title: 'Override the answer mismatch?',
        message: `The given answer does not match the expected answer for ${title}. Approving anyway needs a recorded override reason.`,
        confirmLabel: 'Approve with override', cancelLabel: 'Keep reviewing', danger: true,
        requireReason: true, reasonLabel: 'Override reason', reasonValue: typedOverride
      });
      if (!answer.ok) return;
      body.overrideReason = answer.reason;
    } else {
      const answer = await openDialog({
        title: 'Approve this claim?',
        message: `The claim for ${title} will be approved. This does not record a handover; the item will no longer be open for claims.`,
        confirmLabel: 'Approve claim', cancelLabel: 'Keep reviewing'
      });
      if (!answer.ok) return;
    }

    const done = withBusy(button);
    try {
      await api(`/api/claims/${id}/decision`, { method: 'POST', body });
      render();
      toast(decision === 'approve' ? 'Claim approved.' : 'Claim rejected.', 'success');
    } catch (err) {
      toast(err.message, 'warning');
    } finally {
      done();
    }
  }

  // ---------- actions

  async function handleAction(el) {
    const act = el.dataset.act;
    const busyActs = ['logout', 'retry', 'revoke-link', 'create-report-link', 'revoke-report-link', 'mark-read', 'handover', 'archive', 'admin-revoke', 'save-role', 'save-settings', 'resend-code', 'demo-login'];
    const done = busyActs.includes(act) ? withBusy(el) : () => {};
    try {
      if (act === 'how') {
        go('home');
        window.requestAnimationFrame(() => {
          const target = document.getElementById('how-it-works');
          if (target) target.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
        });
        return;
      }
      if (act === 'account-menu') {
        const pop = document.getElementById('account-pop');
        if (pop && !pop.hidden) closeAccountMenu(true);
        else openAccountMenu(el);
        return;
      }
      if (act === 'demo-login') {
        closeAccountMenu();
        const form = document.getElementById('login-form');
        const input = form && form.querySelector('input[name="email"]');
        if (form && input) {
          input.value = el.dataset.email;
          if (typeof form.requestSubmit === 'function') form.requestSubmit();
          else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          return;
        }
        await signInDemo(el.dataset.email);
        return;
      }
      if (act === 'logout') {
        closeAccountMenu();
        clearPrivateState();
        main.innerHTML = '';
        try {
          await api('/api/auth/logout', { method: 'POST', body: {} });
        } catch (_err) { /* local state is cleared even if the network fails */ }
        abortPendingRequests();
        state.user = null;
        state.view = 'home';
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
        state.guestError = null;
        render();
        return;
      }
      if (act === 'bootstrap') {
        go('bootstrap');
        return;
      }
      if (act === 'desk-tab') {
        state.deskTab = el.dataset.tab;
        if (el.dataset.filter) state.deskClaimFilter = el.dataset.filter;
        if (el.dataset.claimId) state.selectedClaimId = Number(el.dataset.claimId);
        render();
        return;
      }
      if (act === 'desk-item-filter') {
        state.deskItemFilter = el.dataset.filter || 'all';
        render();
        return;
      }
      if (act === 'desk-link-filter') {
        state.deskLinkFilter = el.dataset.filter || 'all';
        render();
        return;
      }
      if (act === 'desk-audit-filter') {
        state.deskAuditFilter = el.dataset.filter || 'all';
        render();
        return;
      }
      if (act === 'admin-item-filter') {
        state.adminItemFilter = el.dataset.filter || 'all';
        render();
        return;
      }
      if (act === 'admin-link-filter') {
        state.adminLinkFilter = el.dataset.filter || 'all';
        render();
        return;
      }
      if (act === 'admin-audit-filter') {
        state.adminAuditFilter = el.dataset.filter || 'all';
        render();
        return;
      }
      if (act === 'admin-manage-section') {
        state.adminManageSection = el.dataset.section || 'items';
        render();
        return;
      }
      if (act === 'desk-manage-section') {
        state.deskManageSection = el.dataset.section || 'claims';
        render();
        return;
      }
      if (act === 'admin-tab') {
        state.adminTab = el.dataset.tab;
        render();
        return;
      }
      if (act === 'admin-claim-filter') {
        state.adminClaimFilter = el.dataset.filter;
        render();
        return;
      }
      if (act === 'admin-handover-filter') {
        state.adminHandoverFilter = el.dataset.filter || 'all';
        render();
        return;
      }
      if (act === 'claim-filter') {
        state.deskClaimFilter = el.dataset.filter;
        state.selectedClaimId = null;
        render();
        return;
      }
      if (act === 'claim-approve' || act === 'admin-claim-approve') {
        const id = Number(el.dataset.id);
        const claim = (state.claimsAll || []).find(c => c.id === id);
        const title = claim ? claim.itemTitle : 'this claim';
        const needsOverride = claim && !claim.answerMatches;
        const answer = await openDialog({
          title: needsOverride ? 'Override answer mismatch?' : 'Approve this claim?',
          message: needsOverride
            ? `The claimant answer does not match the expected answer for "${title}". An override reason is required.`
            : `Approve the claim for "${title}"? The claimant will be notified to arrange handover.`,
          confirmLabel: 'Approve claim', cancelLabel: 'Cancel', danger: false,
          requireReason: needsOverride, reasonLabel: 'Override reason', reasonValue: ''
        });
        if (!answer.ok) return;
        const done = withBusy(el);
        try {
          const body = { decision: 'approve' };
          if (needsOverride) body.overrideReason = answer.reason;
          await api(`/api/claims/${id}/decision`, { method: 'POST', body });
          await render();
          toast('Claim approved.', 'success');
        } catch (err) {
          if (String(err.message || '').includes('override reason')) {
            const a2 = await openDialog({ title: 'Override reason required', message: err.message, confirmLabel: 'Approve with reason', cancelLabel: 'Cancel', requireReason: true, reasonLabel: 'Override reason' });
            if (a2.ok) {
              try { await api(`/api/claims/${id}/decision`, { method: 'POST', body: { decision: 'approve', overrideReason: a2.reason } }); await render(); toast('Claim approved.', 'success'); }
              catch (e2) { toast(e2.message, 'warning'); }
            }
          } else {
            toast(err.message, 'warning');
          }
        } finally { done(); }
        return;
      }
      if (act === 'claim-reject' || act === 'admin-claim-reject') {
        const id = Number(el.dataset.id);
        const claim = (state.claimsAll || []).find(c => c.id === id);
        const title = claim ? claim.itemTitle : 'this claim';
        const answer = await openDialog({
          title: 'Reject this claim?',
          message: `Reject the claim for "${title}"? A reason is required and will be recorded for staff.`,
          confirmLabel: 'Reject claim', cancelLabel: 'Cancel', danger: true,
          requireReason: true, reasonLabel: 'Rejection reason', reasonValue: ''
        });
        if (!answer.ok) return;
        const done = withBusy(el);
        try {
          await api(`/api/claims/${id}/decision`, { method: 'POST', body: { decision: 'reject', reason: answer.reason } });
          await render();
          toast('Claim rejected.', 'success');
        } catch (err) {
          toast(err.message, 'warning');
        } finally { done(); }
        return;
      }
      if (act === 'select-claim') {
        state.selectedClaimId = Number(el.dataset.id);
        render();
        return;
      }
      if (act === 'decide') {
        await decideClaim(el.dataset.decision, el);
        return;
      }
      if (act === 'browse-category') {
        state.filters = { q: '', category: clean(el.dataset.category), type: '', from: '', to: '', location: '' };
        persistFilters();
        go('search');
        return;
      }
      if (act === 'clear-filters') {
        state.filters = { q: '', category: '', type: '', from: '', to: '', location: '' };
        persistFilters();
        closeFilterSheet();
        render();
        return;
      }
      if (act === 'remove-filter') {
        delete state.filters[el.dataset.key];
        state.filters[el.dataset.key] = '';
        persistFilters();
        render();
        return;
      }
      if (act === 'filter-type') {
        const form = document.getElementById('filter-form');
        if (!form) return;
        form.elements.type.value = el.dataset.type || '';
        Array.from(form.querySelectorAll('[data-act="filter-type"]')).forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.type === (el.dataset.type || '')));
        });
        form.requestSubmit();
        return;
      }
      if (act === 'open-filters') { openFilterSheet(); return; }
      if (act === 'close-filters') { closeFilterSheet(); return; }
      if (act === 'view-mode') {
        state.viewMode = el.dataset.mode === 'list' ? 'list' : 'grid';
        persistViewMode();
        render();
        return;
      }
      if (act === 'combo-toggle') {
        const root = el.closest('[data-combo]');
        if (root && root.classList.contains('open')) closeCombo(root);
        else openCombo(root);
        return;
      }
      if (act === 'combo-option') {
        setComboValue(el.closest('[data-combo]'), el.dataset.value);
        return;
      }
      if (act === 'date-toggle') {
        const root = el.closest('[data-date-field]');
        if (root && root.classList.contains('open')) closeDate(root, true);
        else openDate(root);
        return;
      }
      if (act === 'date-month') {
        const root = el.closest('[data-date-field]');
        if (!root) return;
        let y = Number(root.dataset.cursorY);
        let m = Number(root.dataset.cursorM) + Number(el.dataset.delta);
        if (m < 1) { m = 12; y -= 1; }
        if (m > 12) { m = 1; y += 1; }
        const now = new Date();
        if (y > now.getFullYear() || (y === now.getFullYear() && m > now.getMonth() + 1)) return;
        root.dataset.cursorY = y;
        root.dataset.cursorM = m;
        const pop = root.querySelector('.date-pop');
        if (pop) {
          pop.innerHTML = calendarMarkup(root);
          const first = pop.querySelector('.date-day:not([disabled])');
          if (first) first.focus();
        }
        return;
      }
      if (act === 'date-day') {
        setDateValue(el.closest('[data-date-field]'), el.dataset.date);
        return;
      }
      if (act === 'date-quick') {
        const root = el.closest('[data-date-field]');
        if (!root) return;
        const name = root.dataset.dateField;
        let value = shiftDate(-1);
        if (el.dataset.kind === 'today') value = todayString();
        if (el.dataset.kind === 'week') value = name === 'from' ? shiftDate(-6) : name === 'to' ? todayString() : shiftDate(-7);
        setDateValue(root, value);
        return;
      }
      if (act === 'copy-link') {
        copyText(state.createdAccess ? state.createdAccess.link : '', 'guest-link-value');
        return;
      }
      if (act === 'copy-report-link') {
        copyText(el.dataset.link || '', el.dataset.input || '');
        return;
      }
      if (act === 'create-report-link') {
        const id = Number(el.dataset.id || state.revokedItemId || 0);
        if (!id) {
          if (state.user) { toast('Choose a report in My report.', 'info'); go('reports'); }
          else toast('Open the report before creating a new link.', 'warning');
          return;
        }
        const r = await api(`/api/items/${id}/report-link`, { method: 'POST', body: {} });
        const links = storeGet('findu-report-links', {});
        links[id] = { link: r.link, token: r.token, revoked: false, createdAt: new Date().toISOString() };
        storeSet('findu-report-links', links);
        state.revokedItemId = null;
        toast('New private link created. Copy it now.', 'success');
        render();
        return;
      }
      if (act === 'revoke-report-link') {
        const id = Number(el.dataset.id);
        const answer = await openDialog({
          title: 'Revoke this private link?',
          message: 'Anyone holding this link will lose access. The report itself stays on the board. You can create a new link afterwards.',
          confirmLabel: 'Revoke link', cancelLabel: 'Keep link', danger: true
        });
        if (!answer.ok) return;
        await api(`/api/items/${id}/report-link/revoke`, { method: 'POST', body: {} });
        const links = storeGet('findu-report-links', {});
        if (links[id]) links[id].revoked = true;
        storeSet('findu-report-links', links);
        toast('Private link revoked.', 'success');
        render();
        return;
      }
      if (act === 'copy-guest-link') {
        const link = window.location.href.replace(/([?&])verify=1&?/, '$1').replace(/[?&]$/, '');
        copyText(link, 'current-url');
        return;
      }
      if (act === 'refresh-guest') {
        state.guest = null;
        state.guestError = null;
        render();
        return;
      }
      if (act === 'resend-code') {
        const r = await api(`/api/guest/access/${state.guestToken}/resend`, { method: 'POST', body: {} });
        state.guest = Object.assign({}, state.guest || {}, r);
        render();
        toast(r.message || 'A new code is ready.', 'success');
        return;
      }
      if (act === 'revoke-link') {
        const answer = await openDialog({
          title: 'Revoke this private link?',
          message: 'This turns off the page and its updates for anyone holding the link. It does not undo the report or a verified claim. You cannot turn the same link back on.',
          confirmLabel: 'Revoke link', cancelLabel: 'Keep link', danger: true
        });
        if (!answer.ok) return;
        await api(`/api/guest/access/${state.guestToken}/revoke`, { method: 'POST', body: {} });
        state.revokedItemId = state.guest && state.guest.item ? state.guest.item.id : null;
        state.guest = null;
        state.guestRevoked = true;
        render();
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
      if (act === 'handover') {
        const title = el.dataset.title || 'this item';
        const answer = await openDialog({
          title: 'Record handover?',
          message: `Confirm that the item has actually been handed over for ${title}. This closes the case and marks it Returned.`,
          confirmLabel: 'Record handover', cancelLabel: 'Cancel', danger: true
        });
        if (!answer.ok) return;
        const done = withBusy(el);
        try {
          await api(`/api/claims/${el.dataset.id}/handover`, { method: 'POST', body: {} });
          render();
          toast('Handover recorded.', 'success');
        } catch (err) {
          toast(err.message, 'warning');
        } finally {
          done();
        }
        return;
      }
      if (act === 'admin-handover-approve' || act === 'admin-handover-reject' || act === 'admin-handover-reverse') {
        const id = Number(el.dataset.id);
        const title = el.dataset.title || 'this item';
        const isApprove = act === 'admin-handover-approve';
        const isReverse = act === 'admin-handover-reverse';
        let answer;
        if (isReverse) {
          answer = await openDialog({
            title: 'Reverse this handover?',
            message: `Reversing the handover for "${title}" will reopen the case and mark the item as Found again. A reason is required.`,
            confirmLabel: 'Reverse handover', cancelLabel: 'Cancel', danger: true,
            requireReason: true, reasonLabel: 'Reversal reason', reasonValue: ''
          });
        } else if (isApprove) {
          answer = await openDialog({
            title: 'Approve this handover?',
            message: `Approve the handover for "${title}"? This marks the item as Returned and closes the case.`,
            confirmLabel: 'Approve handover', cancelLabel: 'Cancel', danger: false,
            requireReason: false, reasonLabel: 'Approval reason', reasonValue: ''
          });
        } else {
          answer = await openDialog({
            title: 'Reject this handover?',
            message: `Reject the handover for "${title}"? A reason is required and will be recorded.`,
            confirmLabel: 'Reject handover', cancelLabel: 'Cancel', danger: true,
            requireReason: true, reasonLabel: 'Rejection reason', reasonValue: ''
          });
        }
        if (!answer.ok) return;
        const done = withBusy(el);
        try {
          const endpoint = isApprove ? '/approve' : isReverse ? '/reverse' : '/reject';
          const body = isReverse || act === 'admin-handover-reject' ? { reason: answer.reason } : { reason: answer.reason || 'Approved by admin' };
          await api(`/api/admin/handovers/${id}${endpoint}`, { method: 'POST', body });
          render();
          toast(isReverse ? 'Handover reversed.' : isApprove ? 'Handover approved.' : 'Handover rejected.', 'success');
        } catch (err) {
          toast(err.message, 'warning');
        } finally {
          done();
        }
        return;
      }
      if (act === 'archive') {
        const answer = await openDialog({
          title: 'Archive expired listings?',
          message: 'Listings past the configured holding period will be marked Archived and removed from the public board. This cannot be undone here.',
          confirmLabel: 'Archive listings', cancelLabel: 'Cancel', danger: true
        });
        if (!answer.ok) return;
        const done = withBusy(el);
        try {
          const r = await api('/api/admin/archive', { method: 'POST', body: {} });
          render();
          toast(r.archived ? `Archived ${r.archived} item(s).` : 'Nothing needed archiving.', 'success');
        } catch (err) {
          toast(err.message, 'warning');
        } finally {
          done();
        }
        return;
      }
      if (act === 'admin-revoke') {
        const answer = await openDialog({
          title: 'Revoke this guest link?',
          message: 'Its private page and updates will stop. The link cannot be restored. A verified claim already sent to staff is not undone.',
          confirmLabel: 'Revoke link', cancelLabel: 'Cancel', danger: true
        });
        if (!answer.ok) return;
        await api(`/api/admin/links/${el.dataset.id}/revoke`, { method: 'POST', body: {} });
        render();
        toast('Private link revoked and recorded.', 'success');
        return;
      }
      if (act === 'save-role') {
        const form = el.closest('form[data-user-id]');
        if (!form) return;
        const role = clean(form.elements.role.value);
        if (!['student', 'staff', 'admin'].includes(role)) return toast('Choose a valid role.', 'warning');
        const answer = await openDialog({
          title: 'Change this account role?',
          message: `The role will become ${role}. Existing sessions for this account will be signed out.`,
          confirmLabel: 'Change role', cancelLabel: 'Cancel', danger: true
        });
        if (!answer.ok) return;
        const r = await api(`/api/admin/users/${form.dataset.userId}/role`, { method: 'POST', body: { role } });
        render();
        toast(r.changed ? 'Role updated. The account must sign in again.' : 'Role was already set.', 'success');
        return;
      }
      if (act === 'save-settings') {
        const form = el.closest('#settings-form') || el.closest('#admin-settings-form') || el.closest('form.settings-form');
        if (!form) return;
        const body = {};
        for (const input of form.elements) {
          if (input.name) body[input.name] = clean(input.value);
        }
        await api('/api/admin/settings', { method: 'PUT', body });
        render();
        toast('Settings saved.', 'success');
        return;
      }
      if (act === 'report-category') {
        const category = el.dataset.category || '';
        if (!CATS.includes(category)) return;
        currentDraft().category = category;
        const form = document.getElementById('report-form');
        if (form && form.elements.category) form.elements.category.value = category;
        Array.from(document.querySelectorAll('[data-act="report-category"]')).forEach((card) => {
          const selected = card.dataset.category === category;
          card.classList.toggle('selected', selected);
          card.setAttribute('aria-pressed', String(selected));
        });
        saveDraft();
        return;
      }
      if (act === 'report-type') {
        const type = el.dataset.type === 'found' ? 'found' : 'lost';
        state.reportType = type;
        currentDraft().type = type;
        const form = document.getElementById('report-form');
        if (form && form.elements.type) form.elements.type.value = type;
        Array.from(document.querySelectorAll('[data-act="report-type"]')).forEach((card) => {
          const selected = card.dataset.type === type;
          card.classList.toggle('selected', selected);
          card.setAttribute('aria-pressed', String(selected));
        });
        saveDraft();
        return;
      }
      if (act === 'report-step') {
        const target = Number(el.dataset.step);
        if (!Number.isFinite(target) || target > state.reportStep) return;
        collectReportForm();
        state.reportStep = Math.max(0, Math.min(3, target));
        saveDraft();
        render();
        return;
      }
      if (act === 'report-next') {
        collectReportForm();
        const error = validateReportStep(state.reportStep, currentDraft());
        if (error) { toast(error, 'warning'); return; }
        state.reportStep = Math.min(3, state.reportStep + 1);
        saveDraft();
        render();
        return;
      }
      if (act === 'report-back') {
        collectReportForm();
        state.reportStep = Math.max(0, state.reportStep - 1);
        saveDraft();
        render();
        return;
      }
      if (act === 'dismiss-draft') {
        clearDraft();
        state.reportStep = 0;
        render();
        toast('Draft cleared.', 'info');
        return;
      }
      if (act === 'discard-draft') {
        const answer = await openDialog({
          title: 'Discard this draft?',
          message: 'The details you entered on this device will be removed. Nothing has been sent to the board yet.',
          confirmLabel: 'Discard draft', cancelLabel: 'Keep editing', danger: true
        });
        if (!answer.ok) return;
        clearDraft();
        state.reportStep = 0;
        render();
        toast('Draft discarded.', 'info');
        return;
      }
      if (act === 'restore-draft') {
        const saved = storeGet('findu.reportDraft', null);
        if (!saved || typeof saved !== 'object') return toast('That draft is no longer available.', 'warning');
        state.reportDraft = Object.assign(draftDefaults(), saved);
        state.reportType = state.reportDraft.type === 'found' ? 'found' : 'lost';
        state.reportStep = Math.min(3, Math.max(0, Number(saved.step) || 0));
        render();
        toast('Draft restored.', 'success');
        return;
      }
      if (act === 'photo-remove') {
        state.reportFile = null;
        if (state.reportPhotoUrl) {
          try { URL.revokeObjectURL(state.reportPhotoUrl); } catch (_err) { /* ignore */ }
          state.reportPhotoUrl = null;
        }
        render();
        return;
      }
      if (act === 'edit-report') {
        const id = Number(el.dataset.id);
        // Pre-fill the draft with the existing item data and go to report view
        const item = state.claimsAll.find((c) => c.itemId === id);
        // We need to fetch the item to pre-fill the draft
        api(`/api/items/${id}`).then(async (res) => {
          const item = res.item;
          state.reportDraft = draftDefaults();
          state.reportDraft.type = item.type;
          state.reportDraft.category = item.category;
          state.reportDraft.title = item.title;
          state.reportDraft.location = item.location;
          state.reportDraft.eventDate = item.eventDate;
          state.reportDraft.question = item.question || '';
          state.reportDraft.answer = item.answer || '';
          state.reportDraft.step = 0;
          state.reportType = item.type;
          state.reportStep = 0;
          state.reportFile = null;
          state.reportPhotoUrl = item.photoUrl;
          toast('Edit your report.', 'info');
          go('report');
        }).catch((err) => toast(err.message, 'warning'));
        return;
      }
      if (act === 'delete-report') {
        const id = Number(el.dataset.id);
        const answer = await openDialog({
          title: 'Delete this report?',
          message: 'Deleting this report will remove it from the public board permanently. This cannot be undone.',
          confirmLabel: 'Delete report', cancelLabel: 'Keep report', danger: true
        });
        if (!answer.ok) return;
        try {
          await api(`/api/items/${id}`, { method: 'DELETE' });
          toast('Report deleted.', 'success');
          go('home');
        } catch (err) {
          toast(err.message, 'warning');
        }
        return;
      }
      if (act === 'withdraw-claim') {
        const id = Number(el.dataset.id);
        const answer = await openDialog({
          title: 'Withdraw this claim?',
          message: 'Withdrawing your claim will remove it from staff review. The item will be open for claims again. This cannot be undone.',
          confirmLabel: 'Withdraw claim', cancelLabel: 'Keep claim', danger: true
        });
        if (!answer.ok) return;
        try {
          await api(`/api/items/${id}/claims`, { method: 'DELETE' });
          toast('Claim withdrawn.', 'success');
          go('claims');
        } catch (err) {
          toast(err.message, 'warning');
        }
        return;
      }
      if (act === 'item-hide') {
        const id = Number(el.dataset.id);
        if (!confirm('Hide this report from public Browse?')) return;
        try {
          main.innerHTML = '';
          main.insertAdjacentHTML('afterbegin', '<div class="loading-state">Loading...</div>');
          const r = await api(`/api/admin/items/${id}/hide`, { method: 'POST', body: { reason: 'Hidden by admin' } });
          await render();
          toast('Report hidden from public Browse.', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }
      if (act === 'item-unhide') {
        const id = Number(el.dataset.id);
        if (!confirm('Unhide this report and restore it to public Browse?')) return;
        try {
          main.innerHTML = '';
          main.insertAdjacentHTML('afterbegin', '<div class="loading-state">Loading...</div>');
          const r = await api(`/api/admin/items/${id}/unhide`, { method: 'POST' });
          await render();
          toast('Report restored from hidden state.', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }
      if (act === 'item-archive') {
        const id = Number(el.dataset.id);
        if (!confirm('Archive this report? This action is reversible.')) return;
        try {
          main.innerHTML = '';
          main.insertAdjacentHTML('afterbegin', '<div class="loading-state">Loading...</div>');
          const r = await api(`/api/admin/items/${id}/archive`, { method: 'POST', body: { reason: 'Archived by admin' } });
          await render();
          toast('Report archived.', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }
      if (act === 'item-restore') {
        const id = Number(el.dataset.id);
        if (!confirm('Restore this archived report to active state?')) return;
        try {
          main.innerHTML = '';
          main.insertAdjacentHTML('afterbegin', '<div class="loading-state">Loading...</div>');
          const r = await api(`/api/admin/items/${id}/restore`, { method: 'POST' });
          await render();
          toast('Report restored from archived state.', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }
      if (act === 'item-remove') {
        const id = Number(el.dataset.id);
        if (!confirm('Mark this report as removed? This is a soft-delete and is reversible.')) return;
        try {
          main.innerHTML = '';
          main.insertAdjacentHTML('afterbegin', '<div class="loading-state">Loading...</div>');
          const r = await api(`/api/admin/items/${id}/remove`, { method: 'POST', body: { reason: 'Removed by admin' } });
          await render();
          toast('Report marked as removed.', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }
      if (act === 'item-verify') {
        const id = Number(el.dataset.id);
        if (!confirm('Verify and publish this report to public Browse?')) return;
        try {
          main.innerHTML = '';
          main.insertAdjacentHTML('afterbegin', '<div class="loading-state">Loading...</div>');
          const r = await api(`/api/admin/items/${id}/verify`, { method: 'POST' });
          await render();
          toast('Report verified and published to public Browse.', 'success');
        } catch (err) {
          toast(err.message, 'error');
        }
        return;
      }
    } catch (err) {
      toast(err.message, 'warning');
    } finally {
      done();
    }
  }

  // ---------- delegated events

  // Fallback for category/illustrative images only. Never swap an uploaded report
  // photo for an illustrative category image - that would hide an upload/display failure.
  document.addEventListener('error', (e) => {
    const img = e.target && e.target.tagName && e.target.tagName.toLowerCase() === 'img' ? e.target : null;
    if (!img || img.dataset.fallbackApplied === '1') return;
    img.dataset.fallbackApplied = '1';
    if (img.dataset.reportPhoto === '1') {
      const unavailable = Object.assign(document.createElement('div'), {
        className: 'photo-unavailable',
        textContent: 'Photo could not be loaded'
      });
      unavailable.setAttribute('role', 'img');
      unavailable.setAttribute('aria-label', 'Uploaded photo could not be loaded');
      img.replaceWith(unavailable);
      return;
    }
    const fallback = img.dataset.fallback || '/images/generic.jpg';
    if (img.getAttribute('src') !== fallback) {
      img.src = fallback;
      img.alt = 'Illustrative category image. Not a photo of the reported item.';
    } else {
      img.replaceWith(Object.assign(document.createElement('span'), {
        className: 'image-missing',
        textContent: 'Image unavailable'
      }));
    }
  }, true);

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

  document.addEventListener('click', (e) => {
    document.querySelectorAll('.combo.open').forEach((root) => {
      if (!root.contains(e.target)) closeCombo(root);
    });
    document.querySelectorAll('.date-field.open').forEach((root) => {
      if (!root.contains(e.target)) closeDate(root);
    });
    const shell = document.getElementById('filter-shell');
    if (shell && shell.classList.contains('open') && !shell.contains(e.target)) closeFilterSheet();
    const accountPop = document.getElementById('account-pop');
    if (accountPop && !accountPop.hidden && !accountPop.contains(e.target)
      && !(e.target.closest && e.target.closest('[data-act="account-menu"]'))) closeAccountMenu();
  });

  function isTyping(target) {
    if (!target) return false;
    const tag = String(target.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target.isContentEditable);
  }

  document.addEventListener('toggle', (e) => {
    const details = e.target.closest && e.target.closest('.faq');
    if (!details) return;
    if (details.open) {
      Array.from(main.querySelectorAll('.faq[open]')).forEach((other) => {
        if (other !== details) {
          other.open = false;
          other.setAttribute('aria-expanded', 'false');
        }
      });
    }
    details.setAttribute('aria-expanded', String(details.open));
  }, true);

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (target.classList && target.classList.contains('combo-search')) {
      const root = target.closest('[data-combo]');
      if (!root) return;
      const query = clean(target.value).toLowerCase();
      let shown = 0;
      Array.from(root.querySelectorAll('.combo-option')).forEach((option) => {
        const text = option.textContent.toLowerCase();
        option.hidden = Boolean(query) && !text.includes(query);
        if (!option.hidden) shown += 1;
      });
      const empty = root.querySelector('.combo-empty');
      if (empty) empty.hidden = shown > 0;
      return;
    }
    if (target.classList && target.classList.contains('code-box')) {
      const boxes = syncCodeBoxes(target);
      if (!boxes) return;
      const index = boxes.indexOf(target);
      const digits = clean(target.value).replace(/\D/g, '');
      if (digits.length > 1) {
        digits.slice(0, 6 - index).split('').forEach((digit, offset) => {
          if (boxes[index + offset]) boxes[index + offset].value = digit;
        });
        syncCodeBoxes(target);
        const next = boxes[Math.min(boxes.length - 1, index + digits.length)];
        if (next) next.focus();
        return;
      }
      target.value = digits.slice(-1);
      if (digits && index < boxes.length - 1) boxes[index + 1].focus();
      return;
    }
    if (target.closest && target.closest('#report-form')) collectReportForm();
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'report-photo') {
      collectReportForm();
      const file = e.target.files && e.target.files[0];
      if (!file) {
        // Picker cancelled or cleared - remove any previously selected file.
        if (state.reportFile) {
          state.reportFile = null;
          if (state.reportPhotoUrl && String(state.reportPhotoUrl).startsWith('blob:')) {
            try { URL.revokeObjectURL(state.reportPhotoUrl); } catch (_err) { /* ignore */ }
          }
          state.reportPhotoUrl = null;
          render();
        }
        return;
      }
      if (!['image/jpeg', 'image/png'].includes(file.type)) {
        e.target.value = '';
        return toast('Choose a JPEG or PNG image.', 'warning');
      }
      if (file.size > 2 * 1024 * 1024) {
        e.target.value = '';
        return toast('Photo is too large (2 MB maximum).', 'warning');
      }
      state.reportFile = file;
      if (state.reportPhotoUrl && String(state.reportPhotoUrl).startsWith('blob:')) {
        try { URL.revokeObjectURL(state.reportPhotoUrl); } catch (_err) { /* ignore */ }
      }
      state.reportPhotoUrl = URL.createObjectURL(file);
      render();
    }
  });

  document.addEventListener('dragover', (e) => {
    const zone = e.target.closest && e.target.closest('.drop-zone');
    if (!zone) return;
    e.preventDefault();
    zone.classList.add('dragging');
  });

  document.addEventListener('dragleave', (e) => {
    const zone = e.target.closest && e.target.closest('.drop-zone');
    if (zone) zone.classList.remove('dragging');
  });

  document.addEventListener('drop', (e) => {
    const zone = e.target.closest && e.target.closest('.drop-zone');
    if (!zone) return;
    e.preventDefault();
    zone.classList.remove('dragging');
    collectReportForm();
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file || !['image/jpeg', 'image/png'].includes(file.type)) return toast('Choose a JPEG or PNG image.', 'warning');
    if (file.size > 2 * 1024 * 1024) return toast('Photo is too large (2 MB maximum).', 'warning');
    state.reportFile = file;
    if (state.reportPhotoUrl) {
      try { URL.revokeObjectURL(state.reportPhotoUrl); } catch (_err) { /* ignore */ }
    }
    state.reportPhotoUrl = URL.createObjectURL(file);
    render();
  });

  document.addEventListener('keydown', (e) => {
    const box = e.target.closest && e.target.closest('.code-box');
    if (box && (e.key === 'Backspace' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const wrap = box.closest('[data-code-boxes]');
      const boxes = wrap ? Array.from(wrap.querySelectorAll('.code-box')) : [];
      const index = boxes.indexOf(box);
      if (index < 0) return;
      if (e.key === 'Backspace' && !box.value && index > 0) {
        e.preventDefault();
        boxes[index - 1].value = '';
        boxes[index - 1].focus();
        syncCodeBoxes(box);
      } else if (e.key === 'ArrowLeft' && index > 0) {
        e.preventDefault();
        boxes[index - 1].focus();
      } else if (e.key === 'ArrowRight' && index < boxes.length - 1) {
        e.preventDefault();
        boxes[index + 1].focus();
      }
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (activeDialog) return;
    const search = e.target.closest && e.target.closest('.combo-search');
    if (search) {
      const root = search.closest('[data-combo]');
      const options = Array.from(root.querySelectorAll('.combo-option:not([hidden])'));
      const current = options.indexOf(document.activeElement.closest('.combo-option'));
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!options.length) return;
        const next = e.key === 'ArrowDown' ? Math.min(options.length - 1, current + 1) : Math.max(0, current - 1);
        options[next].focus();
        return;
      }
      if (e.key === 'Enter' && current >= 0) {
        e.preventDefault();
        e.stopPropagation();
        setComboValue(root, options[current].dataset.value);
        return;
      }
      if (e.key === 'Enter' && options.length === 1) {
        e.preventDefault();
        e.stopPropagation();
        setComboValue(root, options[0].dataset.value);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        const trigger = root.querySelector('.combo-trigger');
        closeCombo(root);
        if (trigger) trigger.focus();
        return;
      }
    }
    const option = e.target.closest && e.target.closest('.combo-option');
    if (option && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      setComboValue(option.closest('[data-combo]'), option.dataset.value);
      return;
    }
    if (e.key === 'Escape') {
      const accountPop = document.getElementById('account-pop');
      if (accountPop && !accountPop.hidden) { e.preventDefault(); closeAccountMenu(true); return; }
      const openDateField = e.target.closest && e.target.closest('.date-field.open');
      if (openDateField) { e.preventDefault(); closeDate(openDateField, true); return; }
      const openComboRoot = e.target.closest && e.target.closest('.combo.open');
      if (openComboRoot) { e.preventDefault(); closeCombo(openComboRoot); return; }
      const shell = document.getElementById('filter-shell');
      if (shell && shell.classList.contains('open')) { e.preventDefault(); closeFilterSheet(); return; }
    }
    const dateTrigger = e.target.closest && e.target.closest('.date-trigger');
    if (dateTrigger && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
      const root = dateTrigger.closest('[data-date-field]');
      if (root && !root.classList.contains('open')) { e.preventDefault(); openDate(root); }
      return;
    }
    if (state.view === 'desk' && state.deskTab === 'claims' && !e.altKey && !e.ctrlKey && !e.metaKey && !isTyping(e.target)) {
      const key = e.key.toLowerCase();
      if (key === 'a' || key === 'r') {
        e.preventDefault();
        decideClaim(key === 'a' ? 'approve' : 'reject');
      }
    }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    e.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    const done = withBusy(submit);
    try {
      if (form.id === 'login-form') {
        const data = new FormData(form);
        await signInDemo(data.get('email'));
        return;
      }

      if (form.id === 'home-search-form') {
        const data = new FormData(form);
        state.filters = {
          q: clean(data.get('q')), category: clean(data.get('category')),
          type: '', from: '', to: '', location: ''
        };
        persistFilters();
        go('search');
        return;
      }

      if (form.id === 'filter-form') {
        const data = new FormData(form);
        state.filters = {
          q: clean(data.get('q')), category: clean(data.get('category')),
          type: clean(data.get('type')), from: clean(data.get('from')),
          to: clean(data.get('to')), location: clean(data.get('location'))
        };
        persistFilters();
        closeFilterSheet();
        render();
        return;
      }

      if (form.id === 'report-form') {
        collectReportForm();
        const draft = currentDraft();
        draft.type = state.reportType;
        for (let step = 0; step < 3; step += 1) {
          const error = validateReportStep(step, draft);
          if (error) { state.reportStep = step; render(); toast(error, 'warning'); return; }
        }
        const body = new FormData();
        ['type', 'category', 'title', 'location', 'eventDate', 'question', 'answer', 'email'].forEach((key) => {
          const value = clean(draft[key]);
          if (value) body.append(key, value);
        });
        if (state.reportFile) body.append('photo', state.reportFile, state.reportFile.name);
        const endpoint = state.user ? '/api/items' : '/api/guest/reports';
        const startedAt = Date.now();
        const r = await api(endpoint, { method: 'POST', body });
        const remaining = Math.max(0, 300 - (Date.now() - startedAt));
        if (remaining) await new Promise((resolve) => window.setTimeout(resolve, remaining));
        state.createdReport = r;
        clearDraft();
        state.reportStep = 0;
        celebrate();
        if (state.user) {
          go('reportDone');
          toast('Report saved.', 'success');
        } else {
          state.guestToken = r.access.token;
          state.createdAccess = Object.assign({}, r.access, { message: r.message });
          state.guest = null;
          state.guestRevoked = false;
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
        celebrate();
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
        state.guestRevoked = false;
        celebrate();
        go('accessIntro');
        toast('Private claim link saved.', 'success');
        return;
      }

      if (form.id === 'bootstrap-form') {
        const data = new FormData(form);
        const secretInput = form.elements.secret;
        try {
          const r = await api('/api/auth/bootstrap/admin', {
            method: 'POST',
            body: { secret: clean(data.get('secret')) }
          });
          state.user = r.user;
          toast('First admin account created.', 'success');
          go('home');
          return;
        } finally {
          // Clear the secret from the DOM immediately after submission,
          // regardless of success or failure.
          if (secretInput) secretInput.value = '';
        }
      }

      if (form.id === 'verify-form') {
        const data = new FormData(form);
        const code = clean(data.get('code'));
        if (!/^\d{6}$/.test(code)) { toast('Enter all six digits.', 'warning'); return; }
        const r = await api(`/api/guest/access/${state.guestToken}/verify`, {
          method: 'POST', body: { code }
        });
        state.guest = r;
        render();
        toast(r.message || 'Email confirmed.', 'success');
      }
    } catch (err) {
      toast(err.message, 'warning');
    } finally {
      done();
    }
  });

  function startupFailure(err) {
    const detail = err && err.message ? String(err.message) : '';
    // Show error as a banner while preserving existing main content
    const errorBanner = document.createElement('section');
    errorBanner.className = 'panel startup-error';
    errorBanner.role = 'alert';
    errorBanner.innerHTML = `
      ${crumbs(['FindU', 'Unable to start'])}
      <h1>FindU could not load</h1>
      <p>We could not reach the service. Your reports are safe; please try again.</p>
      ${detail ? `<p class="fine-print">${esc(detail)}</p>` : ''}
      <button type="button" data-act="retry-startup">Try again</button>
    `;
    // Insert error banner AFTER the existing main content, NOT replacing it
    const main = document.querySelector('main');
    if (main && !main.querySelector('.startup-error')) {
      main.parentNode.insertBefore(errorBanner, main.nextSibling);
    }
  }

  async function start() {
    try {
      const savedFilters = storeGet('findu.filters', null);
      if (savedFilters && typeof savedFilters === 'object') {
        const cleanFilters = { q: '', category: '', type: '', from: '', to: '', location: '' };
        ['q', 'category', 'type', 'from', 'to', 'location'].forEach((key) => {
          if (typeof savedFilters[key] === 'string') cleanFilters[key] = savedFilters[key];
        });
        state.filters = cleanFilters;
      }
      state.viewMode = storeGet('findu.viewMode', 'grid') === 'list' ? 'list' : 'grid';
      const savedDraft = storeGet('findu.reportDraft', null);
      if (savedDraft && typeof savedDraft === 'object' && ['title', 'location', 'question', 'answer', 'category'].some((k) => clean(savedDraft[k]))) {
        state.reportDraft = Object.assign(draftDefaults(), savedDraft);
        state.reportType = state.reportDraft.type === 'found' ? 'found' : 'lost';
        state.reportStep = Math.min(3, Math.max(0, Number(savedDraft.step) || 0));
        toast('Draft restored.', 'info', { label: 'Dismiss', act: 'dismiss-draft' });
      }

      // These checks are independent: a failure in one must not block the board.
      const [providersResult, bootstrapResult, meResult] = await Promise.all([
        api('/api/auth/providers').catch(() => null),
        api('/api/auth/bootstrap/status').catch(() => null),
        api('/api/auth/me').catch(() => null)
      ]);
      if (providersResult) state.providers = Object.assign(state.providers, providersResult);
      if (bootstrapResult) state.bootstrapAvailable = Boolean(bootstrapResult.available);
      state.user = meResult ? meResult.user : null;

      if (googleReturn && state.user) toast(`Signed in as ${state.user.name}.`, 'success');

      // Initialize view from the current URL path so direct navigation works.
      if (!state.guestToken) {
        state.view = viewFromLocation();
      }

      await render();
    } catch (err) {
      startupFailure(err);
    }
  }

  // Handle startup retry without a full page reload so the shell stays visible.
  document.addEventListener('click', (e) => {
    const retry = e.target.closest && e.target.closest('[data-act="retry-startup"]');
    if (!retry) return;
    e.preventDefault();
    main.innerHTML = '<section class="panel" role="status"><h1>Loading FindU…</h1></section>';
    start();
  });

  // Handle browser back/forward navigation by re-parsing the URL.
  window.addEventListener('popstate', () => {
    if (state.guestToken) return;
    state.view = viewFromLocation();
    render();
  });

  start();
})();
