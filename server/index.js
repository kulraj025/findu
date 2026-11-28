// FindU backend: Express + SQLite. Serves the API under /api and the frontend from /public.
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const cfg = require('./config');
require('./db');
const { router: authRouter, requireAuth, SESSION_COOKIE } = require('./auth');
const { archiveExpired } = require('./services');
const { HttpError } = require('./util');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Render terminates TLS; rate limits need the forwarded client IP.
app.use(helmet({ referrerPolicy: { policy: 'no-referrer' }, crossOriginResourcePolicy: { policy: 'same-origin' } }));
app.use(cookieParser());
app.use(express.json({ limit: '10kb' }));

if (process.env.NODE_ENV !== 'test') {
  const limiter = (limit) => rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false });
  app.use('/api', limiter(600));
  app.use('/api/auth/login', limiter(30));
  app.use('/api/guest', limiter(60));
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
app.use('/api/public', require('./routes/public'));
app.use('/api/guest', require('./routes/guest'));
app.use('/api/items', requireAuth, require('./routes/items'));
app.use('/api/notifications', requireAuth, require('./routes/notifications'));
app.use('/api/admin', requireAuth, require('./routes/admin'));
app.use('/api', requireAuth, require('./routes/claims'));
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), {
  index: false,
  setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff')
}));

// Private capability links must load as an app route, not 404 on refresh.
app.get('/guest/:token', (req, res, next) => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(req.params.token)) return next();
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, '..', 'public')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Photo is too large (2 MB maximum)' : 'Upload error';
    return res.status(400).json({ error: msg });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err.status === 400) return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

if (require.main === module) {
  app.listen(cfg.port, () => {
    console.log(`FindU running at http://localhost:${cfg.port}`);
    if (cfg.mockSso) console.log('Demo sign-in is ON (local only). Do not enable it in production.');
    if (!cfg.email.configured && !cfg.email.devMode) console.log('Guest email delivery is not configured; reports still work, updates cannot be enabled.');
  });
  const archived = archiveExpired();
  if (archived) console.log(`Archived ${archived} expired item(s)`);
  setInterval(archiveExpired, 24 * 3600 * 1000).unref(); // FR-8: daily
}

module.exports = app;
