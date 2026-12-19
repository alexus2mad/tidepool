// Gives every module a fresh versioned URL, so visitors never run a mix of
// cached old and new modules after a deploy. The version is stamped onto each
// relative import inside src/ (import maps don't reach into Web Workers), and
// onto the entry script and stylesheet in index.html.
// Usage: node tools/bump.mjs   (run before committing a release)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const version = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const modules = readdirSync('src').filter((f) => f.endsWith('.js')).sort();
const spec = /(['"])(\.\/[\w-]+\.js)(?:\?v=\w+)?\1/g;
for (const f of modules) {
  const path = `src/${f}`;
  const src = readFileSync(path, 'utf8');
  const out = src.replace(spec, (_, q, p) => `${q}${p}?v=${version}${q}`);
  if (out !== src) writeFileSync(path, out);
}

let html = readFileSync('index.html', 'utf8');
html = html.replace(/\s*<script type="importmap">[\s\S]*?<\/script>/, ''); // superseded by versioned imports
html = html.replace(/src="src\/main\.js(\?v=\w+)?"/, `src="src/main.js?v=${version}"`).replace(/href="style\.css(\?v=\w+)?"/, `href="style.css?v=${version}"`);
writeFileSync('index.html', html);
console.log(`modules versioned as v=${version} (${modules.length} files)`);
