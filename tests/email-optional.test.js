// Email config is optional. Partial/absent email must not crash startup or block non-email APIs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.join(__dirname, '..');

function runNode(code, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=commonjs', '-e', code], {
      cwd: root,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DB_PATH: ':memory:',
        SEED_DEMO: 'false',
        MOCK_SSO: 'true',
        ...env
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, out, err }));
  });
}

function startApp(env = {}) {
  const code = `
    process.env.NODE_ENV='test';
    process.env.DB_PATH=':memory:';
    process.env.SEED_DEMO='false';
    process.env.MOCK_SSO='true';
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.EMAIL_PROVIDER;
    process.env.EMAIL_DEV_MODE='false';
    Object.assign(process.env, ${JSON.stringify(env)});
    const app = require('./server/index.js');
    const server = app.listen(0, '127.0.0.1', async () => {
      const base = 'http://127.0.0.1:' + server.address().port;
      const paths = ['/api/public/items','/api/public/returns','/api/public/settings','/api/public/stats','/api/auth/providers','/api/auth/bootstrap/status'];
      const results = {};
      for (const p of paths) {
        const r = await fetch(base + p).catch(e => ({ status: 0, _err: e.message }));
        let body = null;
        try { body = await r.json(); } catch {}
        results[p] = { status: r.status, body };
      }
      console.log(JSON.stringify(results));
      server.close();
    });
  `;
  return runNode(code, {});
}

test('both email variables absent: app starts and non-email public APIs are healthy', async () => {
  const r = await startApp({ RESEND_API_KEY: '', EMAIL_FROM: '', BREVO_API_KEY: '', EMAIL_PROVIDER: 'resend' });
  assert.equal(r.code, 0, r.err || r.out);
  const results = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop());
  for (const p of ['/api/public/items','/api/public/returns','/api/public/settings','/api/public/stats','/api/auth/providers','/api/auth/bootstrap/status']) {
    assert.equal(results[p].status, 200, `${p} should be 200`);
  }
  assert.equal(results['/api/auth/providers'].body.emailConfigured, false);
});

test('only RESEND_API_KEY present: app starts, email treated as unconfigured, public APIs healthy', async () => {
  const r = await startApp({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'test-key-not-real', EMAIL_FROM: '' });
  assert.equal(r.code, 0, r.err || r.out);
  const results = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop());
  for (const p of ['/api/public/items','/api/public/returns','/api/public/settings','/api/public/stats','/api/auth/providers','/api/auth/bootstrap/status']) {
    assert.equal(results[p].status, 200, `${p} should be 200`);
  }
  assert.equal(results['/api/auth/providers'].body.emailConfigured, false);
  assert.equal(results['/api/auth/providers'].body.email, false);
});

test('only EMAIL_FROM present: app starts, email treated as unconfigured, public APIs healthy', async () => {
  const r = await startApp({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: '', EMAIL_FROM: 'noreply@example.test' });
  assert.equal(r.code, 0, r.err || r.out);
  const results = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop());
  for (const p of ['/api/public/items','/api/public/returns','/api/public/settings','/api/public/stats','/api/auth/providers','/api/auth/bootstrap/status']) {
    assert.equal(results[p].status, 200, `${p} should be 200`);
  }
  assert.equal(results['/api/auth/providers'].body.emailConfigured, false);
});

test('both present: email is configured normally', async () => {
  const r = await startApp({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'test-key-not-real', EMAIL_FROM: 'noreply@example.test' });
  assert.equal(r.code, 0, r.err || r.out);
  const results = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop());
  for (const p of ['/api/public/items','/api/public/returns','/api/public/settings','/api/public/stats','/api/auth/providers','/api/auth/bootstrap/status']) {
    assert.equal(results[p].status, 200, `${p} should be 200`);
  }
  assert.equal(results['/api/auth/providers'].body.emailConfigured, true);
  assert.equal(results['/api/auth/providers'].body.email, true);
});

test('partial config reports sanitized warning in admin health and disables email test', async () => {
  const code = `
    process.env.NODE_ENV='test';
    process.env.DB_PATH=':memory:';
    process.env.SEED_DEMO='false';
    process.env.MOCK_SSO='true';
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
    process.env.EMAIL_DEV_MODE='false';
    process.env.EMAIL_PROVIDER='resend';
    process.env.RESEND_API_KEY='test-key-not-real';
    process.env.EMAIL_FROM='';
    const app = require('./server/index.js');
    const db = require('./server/db');
    const server = app.listen(0, '127.0.0.1', async () => {
      const base = 'http://127.0.0.1:' + server.address().port;
      // login as admin (mock SSO enabled in test)
      const login = await fetch(base + '/api/auth/login', {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({email:'admin@deu.ac.kr'})}).then(r=>r.json());
      const token = login.token;
      const health = await fetch(base + '/api/admin/health', {headers:{authorization:'Bearer '+token}}).then(r=>r.json());
      const email = await fetch(base + '/api/admin/email', {headers:{authorization:'Bearer '+token}}).then(r=>r.json());
      const testSend = await fetch(base + '/api/admin/email/test', {method:'POST', headers:{authorization:'Bearer '+token,'content-type':'application/json'}, body:JSON.stringify({to:'admin@deu.ac.kr'})});
      const testBody = await testSend.json();
      console.log(JSON.stringify({health, email, testStatus: testSend.status, testBody}));
      server.close();
    });
  `;
  const r = await runNode(code, {});
  assert.equal(r.code, 0, r.err || r.out);
  const result = JSON.parse(r.out.trim().split('\n').filter(Boolean).pop());
  const emailCheck = result.health.checks.find(c => c.name === 'Email');
  assert.ok(emailCheck);
  assert.equal(emailCheck.ok, false);
  assert.match(String(emailCheck.warning || emailCheck.message), /partially configured|not configured/i);
  assert.equal(result.email.configured, false);
  assert.ok(result.email.warning);
  assert.equal(result.testStatus, 503);
  assert.doesNotMatch(JSON.stringify(result), /test-key-not-real/);
});
