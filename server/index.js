// FindU backend. On Vercel the Express app handles /api only; static files are
// served by Vercel from public/. Locally, Express serves the same files for dev.
const express = require('express');
const cookieParser = require('cookie-parser');
const crypto = require('crypto');
const fs = require('fs');
const helmet = require('helmet');
const path = require('path');
const cfg = require('./config');
require('./db');
const { rateLimit } = require('./rateLimit');
const { router: authRouter, requireAuth, SESSION_COOKIE } = require('./auth');
const { HttpError } = require('./util');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Vercel terminates TLS; rate limits need the forwarded client IP.

// The frontend is one self-contained file. Hash its inline scripts so Helmet can
// allow exactly those blocks without turning on a broad 'unsafe-inline'.
// Recomputed on every request so the hash always matches the served index.html,
// even after a redeploy rebuilds public/index.html.
function computeCSP() {
  let content;
  try {
    content = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  } catch (err) {
    console.error('Could not hash inline frontend scripts:', err.message);
    content = '';
  }
  const inlineScriptHashes = [];
  for (const match of content.matchAll(/<script>([\s\S]*?)<\/script>/gi)) {
    inlineScriptHashes.push(`'sha256-${crypto.createHash('sha256').update(match[1]).digest('base64')}'`);
  }
  return inlineScriptHashes;
}

app.use((req, res, next) => {
  const inlineScriptHashes = computeCSP();
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'self'; base-uri 'self'; font-src 'self' https: data:; form-action 'self'; frame-ancestors 'self'; img-src 'self' data: blob: https://blob.vercel-storage.com https://*.public.blob.vercel-storage.com; object-src 'none'; script-src 'self' ${inlineScriptHashes.join(' ')}; script-src-attr 'none'; style-src 'self' https: 'unsafe-inline'${cfg.publicUrl.startsWith('https://') ? ' upgrade-insecure-requests' : ''}`
  );
  next();
});

app.use(helmet({
  referrerPolicy: { policy: 'no-referrer' },
  crossOriginResourcePolicy: { policy: 'same-origin' },
  hsts: cfg.isProd || cfg.onVercel
    ? { maxAge: 31536000, includeSubDomains: true, preload: true }
    : false,
  contentSecurityPolicy: false,
}));
app.use(cookieParser());
app.use(express.json({ limit: '10kb' }));

if (process.env.NODE_ENV !== 'test') {
  // General API reads fail open: availability outweighs rate-limit enforcement
  // when the rate-limit store is temporarily unreachable.
  app.use('/api', rateLimit('api'));
  // Sensitive write routes fail closed: if we cannot verify the rate limit,
  // do not allow the request through.
  app.use('/api/auth/login', rateLimit('login', undefined, { failClosed: true }));
  app.use('/api/guest', rateLimit('guest', undefined, { failClosed: true }));
}

// SameSite=Lax is the first CSRF layer. For cookie-authenticated writes we also
// require a custom header, which a cross-site form cannot set without preflight.
app.use('/api', (req, res, next) => {
  const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  const cookieSession = Boolean(req.cookies && req.cookies[SESSION_COOKIE]);
  const bearer = Boolean(req.get('authorization'));
  if (mutating && cookieSession && !bearer && req.get('x-requested-with') !== 'FindU') {
    return res.status(403).json({ error: 'Security check failed. Reload the page and try again.' });
  }
  next();
});

app.use('/api/auth', authRouter);
app.use('/api/cron', require('./routes/cron'));
app.use('/api/public', require('./routes/public'));
app.use('/api/guest', require('./routes/guest'));
app.use('/api/items', requireAuth, require('./routes/items'));
app.use('/api/notifications', requireAuth, require('./routes/notifications'));
app.use('/api/admin', requireAuth, require('./routes/admin'));
app.use('/api', requireAuth, require('./routes/claims'));
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

// Local/test shell. On Vercel the generated public/index.html is served directly.
if (!cfg.onVercel) {
  app.get('/', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });
}

// Private capability links must load as an app route, not 404 on refresh.
// On Vercel this path is rewritten to /index.html by vercel.json with no-store headers.
app.get('/guest/:token', (req, res, next) => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(req.params.token)) return next();
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// SPA routes for desk/admin panels. Vercel catch-all handles these in production.
app.get(['/admin', '/desk', '/staff', '/login', '/browse', '/items', '/search', '/help', '/privacy', '/report/lost', '/report/found'], (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Local development only. Vercel serves public/ directly and never reaches this.
if (!cfg.onVercel && process.env.NODE_ENV !== 'production') {
  app.use(express.static(path.join(__dirname, '..', 'public'), {
    index: false,
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-store')
  }));
}

// A small allowlist of PostgreSQL/network codes gives deployers an actionable
// hint without leaking connection strings, stack traces, SQL or server internals.
function databaseHint(code) {
  if (code === '42P01') return 'Database schema is missing. Run npm run migrate against the configured DATABASE_URL.';
  if (code === '42703') return 'Database schema is out of date. Run npm run migrate against the configured DATABASE_URL.';
  if (code === '28P01' || code === '28000') return 'Database credentials were rejected. Check DATABASE_URL.';
  if (code === '53300') return 'Database rejected the connection because the connection limit was reached.';
  if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET'].includes(code)) {
    return 'Database host is unreachable. Check DATABASE_URL and network access.';
  }
  return null;
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Photo is too large (2 MB maximum)' : 'Upload error';
    return res.status(400).json({ error: msg });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.status === 400) return res.status(400).json({ error: err.message });
  const hint = databaseHint(err && err.code);
  if (hint) return res.status(500).json({ error: 'Database unavailable', detail: hint });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

if (require.main === module && !cfg.onVercel) {
  const listen = () => {
    console.log(`FindU running at http://localhost:${cfg.port}`);
    if (cfg.mockSso) console.log('Demo sign-in is ON (local only). Do not enable it in production.');
    if (!cfg.email.configured && !cfg.email.devMode) console.log('Guest email delivery is not configured; reports still work, updates cannot be enabled.');
    console.log('Retention is cron-driven; no archive runs at startup.');
  };
  if (process.env.HOST) app.listen(cfg.port, process.env.HOST, listen);
  else app.listen(cfg.port, listen);
}

module.exports = app;
