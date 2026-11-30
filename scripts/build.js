// Rebuild the single self-contained index.html from the editable CSS and JS sources.
// The shell markup and the small boot script stay as authored in index.html.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const indexFile = path.join(root, 'public', 'index.html');
const styleFile = path.join(root, 'public', 'style.css');
const appFile = path.join(root, 'public', 'app.js');

let html = fs.readFileSync(indexFile, 'utf8');
const style = fs.readFileSync(styleFile, 'utf8').trimEnd();
const app = fs.readFileSync(appFile, 'utf8').trimEnd();

const stylePattern = /(<style>)[\s\S]*?(<\/style>)/;
const appPattern = /(\n  <script>\n)(\/\/ FindU frontend:[\s\S]*?)(  <\/script>)(?=\s*<\/body>)/;

if (!stylePattern.test(html)) throw new Error('Could not find the inline style block in index.html');
if (!appPattern.test(html)) throw new Error('Could not find the app script block in index.html');

// Function replacers keep literal '$1' sequences in app.js from being expanded.
html = html.replace(stylePattern, (_match, open, close) => `${open}\n${style}\n  ${close}`);
html = html.replace(appPattern, (_match, open, _old, close) => `${open}${app}\n  ${close}`);

// Generate a CSP meta tag from the EXACT inline scripts in the final HTML.
// Vercel serves index.html as a static file and bypasses the Express header,
// so the meta tag keeps an equally strict script policy in place there.
// (Meta CSP cannot enforce frame-ancestors or base-uri; those remain in the
// Express header for API responses and any environment that sets headers.)
const inlineScripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
if (inlineScripts.length === 0) throw new Error('No inline scripts found; refusing to build without a CSP');
const hashes = inlineScripts.map((script) => `'sha256-${crypto.createHash('sha256').update(script).digest('base64')}'`);
const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; font-src 'self' https: data:; form-action 'self'; img-src 'self' data: blob: https://blob.vercel-storage.com https://*.public.blob.vercel-storage.com; object-src 'none'; script-src 'self' ${hashes.join(' ')}; script-src-attr 'none'; style-src 'self' https: 'unsafe-inline'">`;

// Replace any previously generated meta tag so repeated builds are idempotent.
html = html.replace(/\n  <meta http-equiv="Content-Security-Policy"[^>]*>/, '');
html = html.replace(/(<meta name="viewport"[^>]*>)/, `$1\n  ${cspMeta}`);

fs.writeFileSync(indexFile, html);
console.log(`Rebuilt ${path.relative(root, indexFile)} from style.css and app.js`);
console.log(`Generated CSP meta tag with ${hashes.length} inline script hashes`);
