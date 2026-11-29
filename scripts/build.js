// Rebuild the single self-contained index.html from the editable CSS and JS sources.
// The shell markup and the small boot script stay as authored in index.html.
const fs = require('fs');
const path = require('path');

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
fs.writeFileSync(indexFile, html);
console.log(`Rebuilt ${path.relative(root, indexFile)} from style.css and app.js`);
