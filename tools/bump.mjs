// Gives every module a fresh versioned URL via the import map in index.html,
// so visitors never run a mix of cached old and new modules after a deploy.
// Usage: node tools/bump.mjs   (run before committing a release)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8');
const version = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const modules = readdirSync('src').filter((f) => f.endsWith('.js')).sort();
const map = Object.fromEntries(modules.map((f) => [`./src/${f}`, `./src/${f}?v=${version}`]));
const block = `<script type="importmap">\n${JSON.stringify({ imports: map }, null, 2)}\n  </script>`;
let out = html.replace(/<script type="importmap">[\s\S]*?<\/script>/, block);
if (out === html && !html.includes('type="importmap"')) out = html.replace('<script type="module"', `${block}\n  <script type="module"`);
out = out.replace(/src="src\/main\.js(\?v=\w+)?"/, `src="src/main.js?v=${version}"`).replace(/href="style\.css(\?v=\w+)?"/, `href="style.css?v=${version}"`);
writeFileSync('index.html', out);
console.log(`modules versioned as v=${version} (${modules.length} files)`);
