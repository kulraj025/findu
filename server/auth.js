// FR-9: university sign-in. Mock SSO for the course demo; Google OAuth 2.0
// authorization-code flow for real sign-in. The access token is never stored
// in the browser for Google sessions — it is an HttpOnly cookie.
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
  const token = jwt.sign({ sub: user.id }, cfg.jwtSecret, { expiresIn: '8h' });
  res.cookie(SESSION_COOKIE, token, { ...baseCookie, maxAge: EIGHT_HOURS_MS });
  return token;
}

function tokenFrom(req) {
  const header = /^Bearer (.+)$/.exec(req.get('authorization') || '');
  if (header) return header[1];
  return req.cookies && req.cookies[SESSION_COOKIE] ? req.cookies[SESSION_COOKIE] : null;
}

function findOrCreateGoogleUser(profile) {
  const email = profile.email.toLowerCase();
  const ssoId = 'google:' + profile.sub;

  let user = db.prepare('SELECT * FROM users WHERE sso_id = ?').get(ssoId);
  if (user) return user;

  // Link to an existing university account by email so demo roles are kept.
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) {
    db.prepare('UPDATE users SET sso_id = ?, name = ? WHERE id = ?')
      .run(ssoId, profile.name || existing.name, existing.id);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id);
  }

  const info = db.prepare('INSERT INTO users (email, name, role, sso_id) VALUES (?, ?, ?, ?)')
    .run(email, profile.name || email.split('@')[0], 'student', ssoId);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
}

// Demo passwordless sign-in. Keep available locally; disable with MOCK_SSO=false.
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

// Lets the frontend show only the providers that are actually configured.
router.get('/providers', (_req, res) => {
  res.json({ google: cfg.google.enabled, mock: cfg.mockSso });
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

// Step 2: verify state, exchange the code, verify the ID token, issue FindU session.
router.get('/google/callback', async (req, res, next) => {
  try {
    const expected = req.cookies && req.cookies[STATE_COOKIE];
    const received = clean(req.query.state, 100);
    res.clearCookie(STATE_COOKIE, { path: '/' });
    if (!expected || !received || expected !== received) {
      throw new HttpError(400, 'Google sign-in check failed. Please try again.');
    }
    if (req.query.error) {
      throw new HttpError(400, 'Google sign-in was cancelled or denied.');
    }

    const code = clean(req.query.code, 1000);
    if (!code) throw new HttpError(400, 'Google did not return an authorization code.');

    const { tokens } = await oauth.getToken(code);
    const ticket = await oauth.verifyIdToken({
      idToken: tokens.id_token,
      audience: cfg.google.clientId
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email || payload.email_verified === false) {
      throw new HttpError(400, 'Your Google email is not verified.');
    }

    const email = payload.email.toLowerCase();
    if (!cfg.google.allowAnyDomain && !email.endsWith(cfg.google.allowedDomain)) {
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

router.post('/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.json({ ok: true });
});

function requireAuth(req, _res, next) {
  const token = tokenFrom(req);
  if (!token) throw new HttpError(401, 'Sign in required');
  let payload;
  try { payload = jwt.verify(token, cfg.jwtSecret); }
  catch { throw new HttpError(401, 'Session expired, sign in again'); }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.sub);
  if (!user) throw new HttpError(401, 'Unknown user');
  req.user = user;
  next();
}

const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'Not allowed for your role');
  next();
};

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

module.exports = { router, requireAuth, requireRole, publicUser };
