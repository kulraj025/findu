// Vercel Functions entrypoint. All /api requests are routed here by vercel.json.
// Static assets and the generated SPA shell are served from public/ by Vercel.
let app;
try {
  app = require('../server/index');
} catch (err) {
  // Configuration failures happen at module load, before Express can install
  // its JSON error handler. Return a precise, secret-free API response instead
  // of letting the frontend show a generic "board unavailable" message.
  const message = err && err.message ? err.message : 'Server configuration error';
  app = (_req, res) => {
    res.status(500).json({ error: 'Server configuration error', detail: message });
  };
}

module.exports = app;
