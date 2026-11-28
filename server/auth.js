// FR-9: university sign-in. Mock SSO is a clearly separated demo mode; Google uses
// OAuth 2.0 authorization code. Sessions are HttpOnly cookies with revocable versions.
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const express = require('express');
const { OAuth2Client } = require('google-auth-library');
const db = require('./db');
const cfg = require('./config');
const { HttpError, bad, clean } = require('./util');

const router = express.Router();
const oauth = new OAuth2Client(cfg.google.clientId, cfg.google.clientSecret, cfg.google.redirectUri);

const SESSION_COOKIE = 'findu_session';
const STATE_COOKIE = 'findu_oauth_state';
const EIGHT_HOURS_MS = 8 * 3600 * 1000;
const baseCookie = { httpOnly: true, sameSite: 'lax', secure: cfg.isProd, path: '/' };

function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, role: u.role };
}

function signSession(res, user) {
  const token = jwt.sign(
    { sub: user.id, ver: user.session_version || 0, jti: crypto.randomUUID() },
    cfg.jwtSecret,
    { expiresIn: '8h' }
  );
  res.cookie(SESSION_COOKIE, token, { ...baseCookie, maxAge: EIGHT_HOURS_MS });
  return token; // Returned for API clients/tests; the browser relies on the cookie.
}

function tokenFrom(req) {
  const header = /^Bearer (.+)$/.exec(req.get('authorization') || '');
  if (header) return header[1];
  return req.cookies && req.cookies[SESSION_COOKIE] ? req.cookies[SESSION_COOKIE] : null;
}

function currentUser(req) {
  const token = tokenFrom(req);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, cfg.jwtSecret);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
    if (!user || payload.ver !== (user.session_version || 0)) return null;
    return user;
  } catch { return null; }
}

function findOrCreateGoogleUser(profile) {
  const email = profile.email.toLowerCase();
  const ssoId = 'google:' + profile.sub;

  const bySso = db.prepare('SELECT * FROM users WHERE sso_id = ?').get(ssoId);
  if (bySso) return bySso;

  // Never silently move an account that is already linked to another identity.
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) {
    const compatible = !existing.sso_id || existing.sso_id === ssoId || existing.sso_id.startsWith('mock-');
    if (!compatible) {
      throw new HttpError(409, 'This email is linked to another sign-in method. Ask the desk to connect it.');
    }
    db.prepare('UPDATE users SET sso_id = ?, name = ? WHERE id = ?')
      .run(ssoId, profile.name || existing.name, existing.id);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
  }

  const info = db.prepare('INSERT INTO users (email, name, role, sso_id) VALUES (?, ?, ?, ?)')
    .run(email, profile.name || email.split('@')[0], 'student', ssoId);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
}

// Demo passwordless sign-in. Only enabled locally; production refuses to start with it on.
router.post('/login', (req, res) => {
  if (!cfg.mockSso) throw new HttpError(501, 'Mock SSO is disabled. Use Google sign-in.');
  const email = clean(req.body?.email, 120).toLowerCase();
  if (!/^[a-z0-9._-]+@deu\.ac\.kr$/.test(email)) throw bad('Use your university email (@deu.ac.kr)');

  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    const info = db.prepare('INSERT INTO users (email, name, role, sso_id) VALUES (?, ?, ?, ?)')
      .run(email, email.split('@')[0], 'student', 'mock-' + email);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  const token = signSession(res, user);
  res.json({ token, user: publicUser(user) });
});

// Lets the frontend show only capabilities that are actually configured.
router.get('/providers', (_req, res) => {
  res.json({
    google: cfg.google.enabled,
    mock: cfg.mockSso,
    email: cfg.email.configured || cfg.email.devMode,
    emailConfigured: cfg.email.configured,
    emailDevMode: cfg.email.devMode
  });
});

// Step 1: send the browser to Google with a random state value (CSRF protection).
router.get('/google', (_req, res) => {
  if (!cfg.google.enabled) throw new HttpError(503, 'Google sign-in is not configured on the server.');
  const state = crypto.randomBytes(24).toString('hex');
  res.cookie(STATE_COOKIE, state, { ...baseCookie, maxAge: 10 * 60 * 1000 });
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
    const expected = req.cookies && req.cookies[STATE_COOKIE];
    const received = clean(req.query.state, 100);
    res.clearCookie(STATE_COOKIE, { path: '/' });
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
    if (!cfg.google.allowAnyDomain && domain !== cfg.google.allowedDomain.replace(/^@/, '').toLowerCase()) {
      throw new HttpError(403, `Please sign in with a ${cfg.google.allowedDomain} account.`);
    }

    const user = findOrCreateGoogleUser({
      sub: payload.sub,
      email,
      name: payload.name || payload.given_name || email.split('@')[0]
    });
    signSession(res, user);
    res.redirect(cfg.publicUrl + '/?login=success');
  } catch (err) {
    next(err);
  }
});

// Incrementing the version revokes every copied token/cookie issued before logout.
router.post('/logout', (req, res) => {
  const user = currentUser(req);
  if (user) db.prepare('UPDATE users SET session_version = session_version + 1 WHERE id = ?').run(user.id);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

function requireAuth(req, _res, next) {
  const user = currentUser(req);
  if (!user) throw new HttpError(401, 'Sign in required');
  req.user = user;
  next();
}

const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'Not allowed for your role');
  next();
};

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

module.exports = { router, requireAuth, requireRole, publicUser, currentUser, SESSION_COOKIE };
