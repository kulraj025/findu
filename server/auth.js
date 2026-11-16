// FR-9: authentication through the university account. Mock SSO for development;
// replace the body of POST /api/auth/login with the real OIDC/SAML callback in production.
const jwt = require('jsonwebtoken');
const express = require('express');
const db = require('./db');
const cfg = require('./config');
const { HttpError, bad, clean } = require('./util');

const router = express.Router();

router.post('/login', (req, res) => {
  if (!cfg.mockSso) throw new HttpError(501, 'Mock SSO is disabled. Connect the university SSO here.');
  const email = clean(req.body?.email, 120).toLowerCase();
  if (!/^[a-z0-9._-]+@deu\.ac\.kr$/.test(email)) throw bad('Use your university email (@deu.ac.kr)');

  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    const info = db.prepare('INSERT INTO users (email, name, role, sso_id) VALUES (?, ?, ?, ?)')
      .run(email, email.split('@')[0], 'student', 'mock-' + email);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  const token = jwt.sign({ sub: user.id }, cfg.jwtSecret, { expiresIn: '8h' });
  res.json({ token, user: publicUser(user) });
});

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

function requireAuth(req, _res, next) {
  const m = /^Bearer (.+)$/.exec(req.get('authorization') || '');
  if (!m) throw new HttpError(401, 'Sign in required');
  let payload;
  try { payload = jwt.verify(m[1], cfg.jwtSecret); }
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

module.exports = { router, requireAuth, requireRole };
