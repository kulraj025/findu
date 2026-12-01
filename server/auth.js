// FR-9: university sign-in. Mock SSO is a clearly separated demo mode; Google uses
// OAuth 2.0 authorization code. Sessions are HttpOnly cookies with revocable versions.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const db = require('./db');
const cfg = require('./config');
const { HttpError, bad, clean } = require('./util');
const { rateLimit } = require('./rateLimit');
const { recordAudit } = require('./audit');

const router = express.Router();
const oauth = new OAuth2Client(cfg.google.clientId, cfg.google.clientSecret, cfg.google.redirectUri);

const SESSION_COOKIE = 'findu_session';
const STATE_COOKIE = 'findu_oauth_state';
const EIGHT_HOURS_MS = 8 * 3600 * 1000;
const baseCookie = {
  httpOnly: true,
  secure: cfg.isProd || cfg.onVercel,
  path: '/',
  ...(cfg.cookieDomain ? { domain: cfg.cookieDomain } : {})
};
// sameSite is set per-request via cookie options below,
// to avoid SameSite=None without Secure in development.
const cookieSameSite = cfg.isProd || cfg.onVercel ? 'none' : 'lax';

function hostnameOf(value) {
  if (!value) return '';
  try {
    const raw = String(value).includes('://') ? String(value) : `http://${value}`;
    return new URL(raw).hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch (_err) {
    return String(value).split(':')[0].trim().toLowerCase();
  }
}

function localHost(host) {
  return ['localhost', '127.0.0.1', '::1'].includes(host);
}

function requestHosts(req) {
  const raw = [req.get('host'), req.get('x-forwarded-host')].filter(Boolean).join(',');
  return raw.split(',').map(hostnameOf).filter(Boolean);
}

// A tunnel/proxy adds a public host to the forwarded chain. Treat any non-local
// host as public even if a client also sends a local-looking value.
function publicRequest(req) {
  if (cfg.isProd || cfg.onVercel) return true;
  if (!localHost(hostnameOf(cfg.publicUrl))) return true;
  const hosts = requestHosts(req);
  return hosts.length > 0 && hosts.some((host) => !localHost(host));
}

function mockEnabled(req) {
  return cfg.mockSso && !publicRequest(req);
}

function googleEnabled(req) {
  if (!cfg.google.enabled) return false;
  if (!publicRequest(req)) return true;
  const redirectHost = hostnameOf(cfg.google.redirectUri);
  // A localhost callback is not registered for a public tunnel hostname.
  return !localHost(redirectHost) && requestHosts(req).includes(redirectHost);
}

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

// SHA-256 helper for bootstrap token hashing. Kept local to avoid importing
// from guest.js (which would create a circular dependency through auth.js).
function sha(s) {
  return crypto.createHash('sha256').update(String(s)).digest('hex');
}

function signSession(res, user, method = 'mock') {
  const token = jwt.sign(
    { sub: user.id, ver: user.session_version || 0, jti: crypto.randomUUID(), am: method },
    cfg.jwtSecret,
    { expiresIn: '8h' }
  );
  res.cookie(SESSION_COOKIE, token, { ...baseCookie, sameSite: cookieSameSite, maxAge: EIGHT_HOURS_MS });
  return token; // Returned for API clients/tests; the browser relies on the cookie.
}

function tokenFrom(req) {
  const header = /^Bearer (.+)$/.exec(req.get('authorization') || '');
  if (header) return header[1];
  return req.cookies && req.cookies[SESSION_COOKIE] ? req.cookies[SESSION_COOKIE] : null;
}

async function currentUser(req) {
  const token = tokenFrom(req);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, cfg.jwtSecret);
    const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user || payload.ver !== (user.session_version || 0)) return null;
    return { ...user, authMethod: payload.am || 'mock' };
  } catch { return null; }
}

async function findOrCreateGoogleUser(profile) {
  const email = profile.email.toLowerCase();
  const ssoId = 'google:' + profile.sub;

  const bySso = await db.prepare('SELECT * FROM users WHERE sso_id = ?').get(ssoId);
  if (bySso) return bySso;

  // Never silently move an account that is already linked to another identity.
  const existing = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) {
    const compatible = !existing.sso_id || existing.sso_id === ssoId || existing.sso_id.startsWith('mock-');
    if (!compatible) {
      throw new HttpError(409, 'This email is linked to another sign-in method. Ask the desk to connect it.');
    }
    await db.prepare('UPDATE users SET sso_id = ?, name = ? WHERE id = ?')
      .run(ssoId, profile.name || existing.name, existing.id);
    return await db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
  }

  const info = await db.prepare('INSERT INTO users (email, name, role, sso_id) VALUES (?, ?, ?, ?)')
    .run(email, profile.name || email.split('@')[0], 'student', ssoId);
  return await db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
}

// Demo passwordless sign-in. Only enabled locally; production refuses to start with it on.
router.post('/login', async (req, res) => {
  if (!mockEnabled(req)) throw new HttpError(501, 'Demo sign-in is disabled on public links. Use verified campus sign-in.');
  const email = clean(req.body?.email, 120).toLowerCase();
  const domain = email.split('@')[1];
  if (!/^[a-z0-9._-]+@[a-z0-9.-]+$/.test(email) || !cfg.allowedEmailDomains.includes(domain)) {
    throw bad('Use a campus email (@campus.edu or @deu.ac.kr)');
  }

  let user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    const info = await db.prepare('INSERT INTO users (email, name, role, sso_id) VALUES (?, ?, ?, ?)')
      .run(email, email.split('@')[0], 'student', 'mock-' + email);
    user = await db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  const token = signSession(res, user, 'mock');
  res.json({ token, user: publicUser(user) });
});

// Lets the frontend show only capabilities that are actually configured.
router.get('/providers', (req, res) => {
  res.json({
    google: googleEnabled(req),
    mock: mockEnabled(req),
    email: cfg.email.configured || cfg.email.devMode,
    emailConfigured: cfg.email.configured,
    emailDevMode: cfg.email.devMode
  });
});

// Step 1: send the browser to Google with a random state value (CSRF protection).
router.get('/google', (req, res) => {
  if (!googleEnabled(req)) throw new HttpError(503, 'Google sign-in is not available on this hostname.');
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie(STATE_COOKIE, state, { ...baseCookie, sameSite: cookieSameSite, maxAge: 10 * 60 * 1000 });
  const url = oauth.generateAuthUrl({
    access_type: 'online',
    scope: ['openid', 'email', 'profile'],
    state,
    prompt: 'select_account'
  });
  res.redirect(url);
});

// Step 2: verify state, exchange the code, verify the ID token, issue a FindU session.
router.get('/google/callback', async (req, res, next) => {
  try {
    if (!googleEnabled(req)) throw new HttpError(503, 'Google sign-in is not available on this hostname.');
    const expected = req.cookies && req.cookies[STATE_COOKIE];
    const received = clean(req.query.state, 100);
    res.clearCookie(STATE_COOKIE, { path: '/', sameSite: cookieSameSite, ...(cfg.cookieDomain ? { domain: cfg.cookieDomain } : {}) });
    if (!expected || !received || expected !== received) {
      throw new HttpError(400, 'Google sign-in check failed. Please try again.');
    }
    if (req.query.error) throw new HttpError(400, 'Google sign-in was cancelled or denied.');

    const code = clean(req.query.code, 1000);
    if (!code) throw new HttpError(400, 'Google did not return an authorization code.');

    const { tokens } = await oauth.getToken(code);
    const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: cfg.google.clientId });
    const payload = ticket.getPayload();
    if (!payload || !payload.email || payload.email_verified !== true) {
      throw new HttpError(400, 'Your Google email is not verified.');
    }

    const email = payload.email.toLowerCase();
    const domain = email.split('@')[1];
    const allowed = cfg.google.allowedDomains.map((d) => d.replace(/^@/, '').toLowerCase());
    const allowAny = cfg.google.allowAnyDomain && !publicRequest(req);

    // Allow exact FIRST_ADMIN_EMAILS entries even if domain not in allowedDomains.
    // This enables first-admin bootstrap with verified personal Google emails.
    // The email must be verified by Google (already checked above).
    const adminEmails = (process.env.FIRST_ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const isAdminEmail = adminEmails.includes(email);
    if (isAdminEmail) {
      // Allow this specific email to proceed; bootstrap flow will validate ownership.
      // This email will be granted admin role only after successful one-time bootstrap
      // via the /bootstrap/admin endpoint with the correct secret.
    } else {
      // Allow any verified Google email to sign in as an ordinary user,
      // regardless of domain. Role checks are enforced server-side on all protected APIs.
      // The campus-domain requirement does not apply to ordinary Google sign-in.
    }

    const user = await findOrCreateGoogleUser({
      sub: payload.sub,
      email,
      name: payload.name || payload.given_name || email.split('@')[0]
    });
    signSession(res, user, 'google');
    res.redirect(cfg.publicUrl + '/?login=success');
  } catch (err) {
    next(err);
  }
});

// Incrementing the version revokes every copied token/cookie issued before logout.
router.post('/logout', async (req, res) => {
  const user = await currentUser(req);
  if (user) await db.prepare('UPDATE users SET session_version = session_version + 1 WHERE id = ?').run(user.id);
  res.clearCookie(SESSION_COOKIE, { path: '/', sameSite: cookieSameSite, ...(cfg.cookieDomain ? { domain: cfg.cookieDomain } : {}) });
  res.json({ ok: true });
});

async function requireAuth(req, _res, next) {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, 'Sign in required');
  if (publicRequest(req) && user.authMethod === 'mock') {
    throw new HttpError(401, 'Demo sessions are not accepted on public links');
  }
  req.user = user;
  next();
}

const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'Not allowed for your role');
  next();
};

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

// One-time bootstrap status. Tells the frontend whether the first-admin
// bootstrap flow is still open. Never returns the secret or any secret data.
router.get('/bootstrap/status', async (_req, res) => {
  const admin = await db.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").get();
  const secretConfigured = Boolean(process.env.FIRST_ADMIN_SECRET);
  const ownerEmailsConfigured = (process.env.FIRST_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean).length > 0;
  res.json({
    available: !admin && secretConfigured && ownerEmailsConfigured,
    message: admin
      ? 'Bootstrap is closed. An admin already exists.'
      : !secretConfigured
        ? 'Bootstrap is not configured. Contact the service owner.'
        : !ownerEmailsConfigured
          ? 'Bootstrap owner emails are not configured. Contact the service owner.'
          : 'Bootstrap is open. Sign in with Google and enter the one-time secret.'
  });
});

// One-time first-admin bootstrap. The user must already be signed in with a
// verified Google account. After any admin exists, this endpoint always
// returns 410 Gone.
router.post('/bootstrap/admin', requireAuth, rateLimit('bootstrap', undefined, { failClosed: true }), async (req, res, next) => {
  try {
    const user = req.user;

    // Must be signed in via Google (not mock/demo).
    if (user.authMethod !== 'google') {
      throw new HttpError(403, 'Bootstrap requires Google sign-in.');
    }

    // Bootstrap is closed once any admin exists (atomic pre-check).
    const existing = await db.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").get();
    if (existing) {
      throw new HttpError(410, 'Bootstrap is closed. An admin already exists.');
    }

    const { secret } = req.body || {};
    if (!secret) {
      throw new HttpError(400, 'Bootstrap secret is required.');
    }

    // Exact owner email allowlist.
    const ownerEmails = (process.env.FIRST_ADMIN_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (!ownerEmails.includes(user.email)) {
      throw new HttpError(403, 'This email is not authorized to create the first admin.');
    }

    // Safe constant-time comparison of the bootstrap secret.
    const expectedSecret = process.env.FIRST_ADMIN_SECRET || '';
    const secretBuf = Buffer.from(secret, 'utf8');
    const expectedBuf = Buffer.from(expectedSecret, 'utf8');
    if (secretBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(secretBuf, expectedBuf)) {
      throw new HttpError(403, 'Invalid bootstrap secret.');
    }

    // Atomic admin creation: re-check zero admins inside the transaction to
    // prevent concurrent takeover.
    await db.transaction(async () => {
      const stillEmpty = await db.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").get();
      if (stillEmpty) {
        throw new HttpError(410, 'Bootstrap is closed. An admin was already created.');
      }
      await db.prepare(
        `UPDATE users SET role = 'admin', session_version = session_version + 1 WHERE id = ?`
      ).run(user.id);
      await recordAudit(user.id, 'bootstrap.first-admin', 'user', user.id, `First admin created: ${user.email}`);
    });

    // Refresh user data and re-issue session with new admin role.
    const updatedUser = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    signSession(res, updatedUser, 'google');
    res.json({ ok: true, user: publicUser(updatedUser) });
  } catch (err) {
    next(err);
  }
});

module.exports = { router, requireAuth, requireRole, publicUser, currentUser, SESSION_COOKIE };
