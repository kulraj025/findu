// Successful report submission must be immediately visible on the public board,
// and public responses must contain only approved/sanitized fields.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');

function runNode(code) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=commonjs', '-e', code], {
      cwd: root,
      env: { ...process.env },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = ''; let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

test('successful guest report is immediately visible on public board with sanitized fields only', async () => {
  const code = `
    process.env.NODE_ENV='test';
    process.env.DB_PATH=':memory:';
    process.env.SEED_DEMO='false';
    process.env.MOCK_SSO='true';
    process.env.EMAIL_DEV_MODE='false';
    delete process.env.RESEND_API_KEY; delete process.env.BREVO_API_KEY; delete process.env.EMAIL_FROM; delete process.env.EMAIL_PROVIDER;
    const app = require('./server/index.js');
    const server = app.listen(0, '127.0.0.1', async () => {
      const base = 'http://127.0.0.1:' + server.address().port;
      const adminLogin = await fetch(base + '/api/auth/login', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({email:'admin@deu.ac.kr'})}).then(r=>r.json());
      const adminToken = adminLogin.token;
      const fd = new FormData();
      fd.append('type','found');
      fd.append('category','Keys');
      fd.append('title','Blue keychain near desk');
      fd.append('location','Library foyer');
      fd.append('eventDate','2026-11-20');
      fd.append('question','What color is the tag?');
      fd.append('answer','green');
      fd.append('email','reporter@campus.edu');
      const r = await fetch(base + '/api/guest/reports', { method:'POST', body: fd });
      const created = await r.json();
      // New reports require verification before public visibility
      await fetch(base + '/api/admin/items/' + created.item.id + '/verify', {
        method: 'POST', headers: {'content-type':'application/json', authorization:'Bearer '+adminToken}, body: JSON.stringify({})
      });
      const board = await fetch(base + '/api/public/items').then(r=>r.json());
      const detail = await fetch(base + '/api/public/items/' + created.item.id).then(r=>r.json());
      console.log(JSON.stringify({ status: r.status, created, board, detail }));
      server.close();
    });
  `;
  const r = await runNode(code);
  assert.equal(r.code, 0, r.err || r.out);
  const result = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop());
  assert.equal(result.status, 201);
  const item = result.created.item;
  assert.equal(item.title, 'Blue keychain near desk');
  const onBoard = result.board.items.find((i) => i.id === item.id);
  assert.ok(onBoard, 'submitted item should appear immediately on public board');
  assert.equal(onBoard.title, 'Blue keychain near desk');

  const forbidden = ['reporter_id','reporterId','reporterEmail','reporter_name','email','contact','answer','proof','questionAnswer','guestToken','token','internalNotes','internal_notes','photo_path'];
  for (const target of [onBoard, result.detail.item, item]) {
    for (const key of forbidden) {
      assert.equal(key in target, false, 'public item must not expose ' + key);
    }
    assert.equal(typeof target.id, 'number');
    assert.equal(typeof target.title, 'string');
    assert.equal(typeof target.category, 'string');
    assert.equal(typeof target.location, 'string');
    assert.equal(typeof target.status, 'string');
  }
  // question is public for found items (ownership question), answer must never be public
  assert.equal(onBoard.question, 'What color is the tag?');
  assert.equal('answer' in onBoard, false);
});

test('successful signed-in report is immediately visible on public board', async () => {
  const code = `
    process.env.NODE_ENV='test';
    process.env.DB_PATH=':memory:';
    process.env.SEED_DEMO='false';
    process.env.MOCK_SSO='true';
    process.env.EMAIL_DEV_MODE='false';
    delete process.env.RESEND_API_KEY; delete process.env.BREVO_API_KEY; delete process.env.EMAIL_FROM; delete process.env.EMAIL_PROVIDER;
    const app = require('./server/index.js');
    const server = app.listen(0, '127.0.0.1', async () => {
      const base = 'http://127.0.0.1:' + server.address().port;
      const adminLogin = await fetch(base + '/api/auth/login', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({email:'admin@deu.ac.kr'})}).then(r=>r.json());
      const adminToken = adminLogin.token;
      const login = await fetch(base + '/api/auth/login', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({email:'min-ji@campus.edu'})}).then(r=>r.json());
      const fd = new FormData();
      fd.append('type','lost');
      fd.append('category','Wallet or card');
      fd.append('title','Black wallet');
      fd.append('location','Cafeteria');
      fd.append('eventDate','2026-11-21');
      const r = await fetch(base + '/api/items', { method:'POST', headers:{authorization:'Bearer '+login.token}, body: fd });
      const created = await r.json();
      // New reports require verification before public visibility
      await fetch(base + '/api/admin/items/' + created.item.id + '/verify', {
        method: 'POST', headers: {'content-type':'application/json', authorization:'Bearer '+adminToken}, body: JSON.stringify({})
      });
      const board = await fetch(base + '/api/public/items').then(r=>r.json());
      console.log(JSON.stringify({ status: r.status, created, board }));
      server.close();
    });
  `;
  const r = await runNode(code);
  assert.equal(r.code, 0, r.err || r.out);
  const result = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop());
  assert.equal(result.status, 201);
  const onBoard = result.board.items.find((i) => i.id === result.created.item.id);
  assert.ok(onBoard, 'submitted item should appear immediately on public board');
  assert.equal('answer' in onBoard, false);
  assert.equal('reporterId' in onBoard, false);
  assert.equal('reporter_id' in onBoard, false);
});
