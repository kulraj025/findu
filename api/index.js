// Vercel Functions entrypoint. All /api requests are routed here by vercel.json.
// Static assets and the generated SPA shell are served from public/ by Vercel.
module.exports = require('../server/index');
