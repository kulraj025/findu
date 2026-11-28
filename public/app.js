// FindU frontend: plain JavaScript, no build step. Talks to the REST API under /api.
(function () {
  'use strict';
  const CATS = ['Electronics', 'Wallet or card', 'Keys', 'Bag', 'Clothing', 'Other'];
  const main = document.getElementById('main');
  const state = { token: null, user: null, view: 'login', id: null, unread: 0, providers: { google: false, mock: true } };
  let filters = { q: '', category: '', type: '', from: '', to: '' };

  try { state.token = localStorage.getItem('findu_token'); } catch (_) { /* storage may be blocked */ }
  const params = new URLSearchParams(location.search);
  let googleReturn = params.get('login') === 'success';
  if (googleReturn) {
    try { localStorage.removeItem('findu_token'); } catch (_) { /* ignore */ }
    state.token = null; // Google uses an HttpOnly cookie, not localStorage.
    state.view = 'search';
    history.replaceState({}, '', location.pathname);
  }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date().toISOString().slice(0, 10);
  const isStaff = () => state.user && state.user.role !== 'student';

  function toast(text, kind) {
    const box = document.getElementById('msg');
    box.innerHTML = `<div class="${kind || 'err'}">${esc(text)}</div>`;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { box.innerHTML = ''; }, 4500);
  }

  async function api(path, opts = {}) {
    const headers = {};
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    let body = opts.body;
    if (body && !(body instanceof FormData)) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
    const res = await fetch('/api' + path, { method: opts.method || 'GET', headers, body, credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      state.user = null; state.view = 'login';
      if (state.token) { state.token = null; try { localStorage.removeItem('findu_token'); } catch (_) { /* ignore */ } }
      throw new Error(data.error || 'Sign in again');
    }
    if (!res.ok) throw new Error(data.error || 'Request failed');
    return data;
  }

  async function logout() {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }); } catch (_) { /* ignore */ }
    state.token = null; state.user = null; state.view = 'login';
    try { localStorage.removeItem('findu_token'); } catch (_) { /* ignore */ }
    await render();
  }

  function go(view, id) { state.view = view; state.id = id || null; render(); }

  // ---------- navigation ----------
  function drawNav() {
    const nav = document.getElementById('nav');
    if (!state.user) { nav.innerHTML = ''; return; }
    const tabs = [['search', 'Search'], ['report', 'Report']];
    if (isStaff()) tabs.push(['desk', 'Desk']);
    tabs.push(['alerts', 'Alerts' + (state.unread ? ` (${state.unread})` : '')]);
    nav.innerHTML = tabs.map(([v, t]) => `<button type="button" data-go="${v}" class="${state.view === v ? 'on' : ''}">${esc(t)}</button>`).join('') +
      `<button type="button" data-act="logout">Sign out (${esc(state.user.name)})</button>`;
  }
  async function refreshUnread() {
    try { state.unread = (await api('/notifications')).unread; drawNav(); } catch (_) { /* ignore */ }
  }

  // ---------- views ----------
  function viewLogin() {
    const google = state.providers.google ? `<a class="google-btn" href="/api/auth/google" role="button">
        <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
          <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62z"/>
          <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"/>
          <path fill="#FBBC05" d="M3.97 10.72a5.41 5.41 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z"/>
          <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.43 1.35l2.57-2.57C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"/>
        </svg><span>Continue with Google</span></a>` : '';
    const demo = state.providers.mock ? `<form class="demo-login" data-form="login">
        <label for="email">University email</label>
        <input id="email" type="email" autocomplete="email" placeholder="name@deu.ac.kr" required>
        <p class="hint">Demo accounts: minji@deu.ac.kr, jun@deu.ac.kr, staff@deu.ac.kr, admin@deu.ac.kr</p>
        <button class="btn" type="submit">Continue with university SSO</button>
      </form>` : '';
    const divider = (google && demo) ? '<div class="divider"><span>or use the course demo</span></div>' : '';

    main.innerHTML = `<div class="auth-shell">
      <section class="auth-card" aria-labelledby="auth-title">
        <img class="auth-logo" src="/logo.svg" alt="FindU" width="64" height="64">
        <h1 id="auth-title">Welcome to FindU</h1>
        <p class="sub">Losing something is stressful. Finding it should not be.</p>
        ${google}${divider}${demo}
        <p class="auth-foot">FindU never asks for your password. Your Google sign-in is handled by Google.</p>
      </section>
      <aside class="auth-art" aria-hidden="true">
        <div class="auth-art-inner">
          <span class="art-chip">Campus lost &amp; found</span>
          <h2>Give every lost thing a way home.</h2>
          <p>Report it, answer one question, and let staff match the right owner — privately.</p>
          <div class="art-points">
            <span><b>01</b> Report an item</span>
            <span><b>02</b> Verify the owner</span>
            <span><b>03</b> Hand it back</span>
          </div>
        </div>
      </aside>
    </div>`;
  }

  const itemCard = (i) => `<button type="button" class="item ${esc(i.type)}" data-open="${i.id}">
    <span class="chip right">${esc(i.status)}</span><b>${esc(i.title)}</b>
    <small>${esc(i.type === 'lost' ? 'Lost' : 'Found')} · ${esc(i.category)} · ${esc(i.location)} · ${esc(i.eventDate)}</small></button>`;

  async function viewSearch() {
    main.innerHTML = `<h1>Search items</h1><p class="sub">Look for something you lost, or browse what was found.</p>
      <div class="card"><div class="row">
        <div><label for="f-q">Keyword</label><input id="f-q" type="search" value="${esc(filters.q)}" placeholder="charger, wallet, library"></div>
        <div><label for="f-cat">Category</label><select id="f-cat"><option value="">All</option>${CATS.map((c) => `<option ${filters.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        <div><label for="f-type">Type</label><select id="f-type"><option value="">All</option><option value="found" ${filters.type === 'found' ? 'selected' : ''}>Found</option><option value="lost" ${filters.type === 'lost' ? 'selected' : ''}>Lost</option></select></div>
      </div><div class="row">
        <div><label for="f-from">From date</label><input id="f-from" type="date" value="${esc(filters.from)}"></div>
        <div><label for="f-to">To date</label><input id="f-to" type="date" value="${esc(filters.to)}"></div>
      </div></div><div id="results" aria-live="polite">Loading…</div>`;
    await loadResults();
  }
  async function loadResults() {
    const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
    try {
      const { items } = await api('/items' + (qs ? '?' + qs : ''));
      const box = document.getElementById('results');
      if (box) box.innerHTML = items.length ? items.map(itemCard).join('') :
        '<p class="muted">No items match. Report yours so a finder can match it.</p>';
    } catch (e) { toast(e.message); }
  }

  async function viewDetail() {
    const { item } = await api('/items/' + state.id);
    let action = '';
    if (item.type === 'found' && item.status === 'Found' && !item.mine && !isStaff()) {
      action = `<form class="card" data-form="claim" data-id="${item.id}"><h2>Is this yours?</h2>
        <label for="ans">${esc(item.question)}</label><input id="ans" maxlength="200" autocomplete="off" required>
        <p class="hint">Staff compare your answer with the finder’s before handing anything over.</p>
        <p><button class="btn" type="submit">Send claim to staff</button></p></form>`;
    } else if (item.status === 'Claim Pending') {
      action = '<p class="note">A claim is waiting for staff review.</p>';
    }
    main.innerHTML = `<p><button class="btn alt" type="button" data-go="search">Back</button></p>
      <div class="card"><span class="chip right">${esc(item.status)}</span><h1>${esc(item.title)}</h1>
      <p><span class="chip s">${esc(item.type === 'lost' ? 'Lost' : 'Found')}</span> <span class="chip s">${esc(item.category)}</span></p>
      ${item.photoUrl ? `<img class="photo" src="${esc(item.photoUrl)}" alt="Photo of ${esc(item.title)}">` : ''}
      <p>Location: ${esc(item.location)}<br>Date: ${esc(item.eventDate)}<br>Reported by: ${esc(item.reporter)}</p>
      ${isStaff() && item.expectedAnswer ? `<p class="note"><b>Staff only.</b> Question: ${esc(item.question)}<br>Expected answer: ${esc(item.expectedAnswer)}</p>` : ''}
      </div>${action}`;
  }

  function viewReport() {
    main.innerHTML = `<h1>Report an item</h1><p class="sub">Tell us what was lost or found. The more detail, the better the match.</p>
      <form class="card" data-form="report">
        <div class="row"><div><label for="r-type">What happened?</label>
          <select id="r-type"><option value="lost">I lost something</option><option value="found">I found something</option></select></div>
        <div><label for="r-cat">Category</label><select id="r-cat">${CATS.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div></div>
        <label for="r-title">Description</label><input id="r-title" maxlength="80" placeholder="Black laptop charger" required>
        <div class="row"><div><label for="r-loc">Where</label><input id="r-loc" maxlength="80" placeholder="Library 2F" required></div>
        <div><label for="r-date">Date</label><input id="r-date" type="date" value="${today()}" max="${today()}" required></div></div>
        <label for="r-photo">Photo (optional, JPEG or PNG, up to 2 MB)</label><input id="r-photo" type="file" accept="image/jpeg,image/png">
        <div id="found-only" hidden>
          <label for="r-q">Verification question</label><input id="r-q" maxlength="120" placeholder="Which brand logo is on it?">
          <label for="r-a">Expected answer (only staff can see it)</label><input id="r-a" maxlength="80">
          <p class="hint">Pick a detail only the real owner would know. Do not post it publicly.</p>
        </div>
        <p><button class="btn" type="submit">Save report</button></p>
      </form><div id="match-box"></div>`;
  }

  async function viewAlerts() {
    const { notifications } = await api('/notifications');
    main.innerHTML = `<h1>Alerts</h1><p class="sub">Matches and status updates for your items and claims.</p>` +
      (notifications.length ? notifications.map((n) => `<div class="note ${n.read ? '' : 'unread'}">${esc(n.message)}<br><small class="muted">${esc(n.createdAt)} UTC</small></div>`).join('')
        : '<p class="muted">Nothing yet. Alerts appear when an item matches or a claim changes.</p>');
    await api('/notifications/read-all', { method: 'POST' });
    state.unread = 0; drawNav();
  }

  async function viewDesk() {
    const [pend, appr, stats] = await Promise.all([
      api('/claims?decision=pending'), api('/claims?decision=approved'), api('/admin/stats')
    ]);
    const waiting = appr.claims.filter((c) => !c.handedOver);
    const s = stats.byStatus;
    main.innerHTML = `<h1>Desk dashboard</h1>
      <div class="stats">
        <div class="card stat"><b>${stats.foundReturnRate}%</b>found items returned</div>
        <div class="card stat"><b>${stats.avgDaysToReturn ?? '–'}</b>average days to return</div>
        <div class="card stat"><b>${s['Claim Pending'] || 0}</b>claims waiting</div>
        <div class="card stat"><b>${(s.Found || 0) + (s.Lost || 0)}</b>open items</div>
      </div>
      <h2>Claims to review</h2>` +
      (pend.claims.length ? pend.claims.map((c) => `<div class="card"><b>${esc(c.itemTitle)}</b>
        <span class="chip ${c.answerMatches ? 'ok' : 'bad'} right">${c.answerMatches ? 'Answer matches' : 'Answer differs'}</span>
        <p>Claimant: ${esc(c.claimant.name)} (${esc(c.claimant.email)})<br>Claimant answered: “${esc(c.answer)}”<br>Expected: “${esc(c.expectedAnswer)}”</p>
        <label for="why-${c.id}">Reason (required to reject)</label><input id="why-${c.id}" maxlength="200">
        <p><button class="btn" type="button" data-decide="approve" data-id="${c.id}">Approve</button>
        <button class="btn bad" type="button" data-decide="reject" data-id="${c.id}">Reject</button></p></div>`).join('')
        : '<p class="muted">No claims waiting.</p>') +
      `<h2>Ready for handover</h2>` +
      (waiting.length ? waiting.map((c) => `<div class="card"><b>${esc(c.itemTitle)}</b><p>Claimant: ${esc(c.claimant.name)} (${esc(c.claimant.email)})</p>
        <button class="btn" type="button" data-handover="${c.id}">Record handover</button></div>`).join('') : '<p class="muted">None yet.</p>') +
      (state.user.role === 'admin' ? '<h2>Administration</h2><button class="btn alt" type="button" data-act="archive">Archive expired items now</button>' : '');
  }

  const views = { login: viewLogin, search: viewSearch, detail: viewDetail, report: viewReport, alerts: viewAlerts, desk: viewDesk };

  async function render() {
    drawNav();
    if (!state.user && state.view !== 'login') {
      try { state.user = (await api('/auth/me')).user; } catch (_) { state.view = 'login'; }
      drawNav();
    }
    try { await views[state.view](); } catch (e) { toast(e.message); }
    main.focus({ preventScroll: true });
    if (state.user) refreshUnread();
    if (googleReturn && state.user) {
      googleReturn = false;
      toast('Signed in with Google', 'ok');
    }
  }

  // ---------- events ----------
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    try {
      if (d.go) go(d.go);
      else if (d.open) go('detail', d.open);
      else if (d.act === 'logout') await logout();
      else if (d.act === 'archive') toast(`Archived ${(await api('/admin/archive', { method: 'POST' })).archived} item(s)`, 'ok');
      else if (d.decide) {
        const reason = document.getElementById('why-' + d.id).value;
        await api(`/claims/${d.id}/decision`, { method: 'POST', body: { decision: d.decide, reason } });
        toast(d.decide === 'approve' ? 'Claim approved' : 'Claim rejected', 'ok'); viewDesk();
      } else if (d.handover) {
        await api(`/claims/${d.handover}/handover`, { method: 'POST' });
        toast('Handover recorded', 'ok'); viewDesk();
      }
    } catch (err) { toast(err.message); }
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const kind = form.dataset.form;
      if (kind === 'login') {
        const r = await api('/auth/login', { method: 'POST', body: { email: document.getElementById('email').value } });
        state.token = r.token; state.user = r.user;
        try { localStorage.setItem('findu_token', r.token); } catch (_) { /* ignore */ }
        go(isStaff() ? 'desk' : 'search');
      } else if (kind === 'claim') {
        await api(`/items/${form.dataset.id}/claims`, { method: 'POST', body: { answer: document.getElementById('ans').value } });
        toast('Claim sent. Staff will review it.', 'ok'); go('alerts');
      } else if (kind === 'report') {
        const fd = new FormData();
        const type = document.getElementById('r-type').value;
        fd.append('type', type);
        fd.append('category', document.getElementById('r-cat').value);
        fd.append('title', document.getElementById('r-title').value);
        fd.append('location', document.getElementById('r-loc').value);
        fd.append('eventDate', document.getElementById('r-date').value);
        if (type === 'found') { fd.append('question', document.getElementById('r-q').value); fd.append('answer', document.getElementById('r-a').value); }
        const file = document.getElementById('r-photo').files[0];
        if (file) fd.append('photo', file);
        const r = await api('/items', { method: 'POST', body: fd });
        toast('Report saved', 'ok');
        form.reset();
        document.getElementById('found-only').hidden = true;
        document.getElementById('match-box').innerHTML = r.matches.length
          ? '<h2>Possible matches</h2>' + r.matches.map(itemCard).join('')
          : '<p class="muted">No match yet. We will alert you when one appears.</p>';
        refreshUnread();
      }
    } catch (err) { toast(err.message); }
    finally { btn.disabled = false; }
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'r-type') {
      const found = e.target.value === 'found';
      document.getElementById('found-only').hidden = !found;
      document.getElementById('r-q').required = found;
      document.getElementById('r-a').required = found;
    }
    const map = { 'f-cat': 'category', 'f-type': 'type', 'f-from': 'from', 'f-to': 'to' };
    if (map[e.target.id]) { filters[map[e.target.id]] = e.target.value; loadResults(); }
  });
  let timer;
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'f-q') return;
    filters.q = e.target.value;
    clearTimeout(timer); timer = setTimeout(loadResults, 250);
  });

  // ---------- start ----------
  async function start() {
    if (!googleReturn) state.view = state.token ? 'search' : 'login';
    try { Object.assign(state.providers, await api('/auth/providers')); } catch (_) { /* use defaults */ }
    await render();
    if (state.user && isStaff() && state.view === 'search') go('desk');
  }
  start();
})();
