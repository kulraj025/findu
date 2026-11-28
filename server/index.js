// FindU backend: Express + SQLite. Serves the API under /api and the frontend from /public.
const express = require('express');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const cfg = require('./config');
require('./db');
const { router: authRouter, requireAuth } = require('./auth');
const { archiveExpired } = require('./services');
const { HttpError } = require('./util');

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cookieParser());
app.use(express.json({ limit: '10kb' }));

if (process.env.NODE_ENV !== 'test') {
  const limiter = (limit) => rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false });
  app.use('/api', limiter(600));
  app.use('/api/auth/login', limiter(30));
}

app.use('/api/auth', authRouter);
app.use('/api/items', requireAuth, require('./routes/items'));
app.use('/api/notifications', requireAuth, require('./routes/notifications'));
app.use('/api/admin', requireAuth, require('./routes/admin'));
app.use('/api', requireAuth, require('./routes/claims'));
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), {
  index: false,
  setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff')
}));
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
    if (cfg.mockSso) console.log('Mock SSO is ON (development only). Try staff@deu.ac.kr or minji@deu.ac.kr');
  });
  const archived = archiveExpired();
  if (archived) console.log(`Archived ${archived} expired item(s)`);
  setInterval(archiveExpired, 24 * 3600 * 1000).unref(); // FR-8: daily
}

module.exports = app;
