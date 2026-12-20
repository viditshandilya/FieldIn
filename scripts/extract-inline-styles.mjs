// Moves static inline styles into frontend/inline.css. display:* stays inline because scripts toggle it.
import fs from 'node:fs'; import crypto from 'node:crypto';
const dir = new URL('../frontend/', import.meta.url).pathname, css = dir + 'inline.css';
const rules = new Map();
if (fs.existsSync(css)) for (const m of fs.readFileSync(css, 'utf8').matchAll(/^\.(u-\w+)\.\1\.\1\{(.*)\}$/gm)) rules.set(m[1], m[2]);
const add = (s) => { const n = 'u-' + crypto.createHash('sha1').update(s).digest('hex').slice(0, 6); rules.set(n, s); return n; };
const skip = (s) => /display\s*:|[{}<$]|&/.test(s) || !s.trim();
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
  let t = fs.readFileSync(dir + f, 'utf8');
  t = t.replace(/<[a-zA-Z][^<>]*\sstyle="[^"]*"[^<>]*>/g, (tag) => {
    const s = tag.match(/\sstyle="([^"]*)"/)[1]; if (skip(s)) return tag;
    const n = add(s); const out = tag.replace(/\sstyle="[^"]*"/, '');
    return /\sclass="/.test(out) ? out.replace(/(\sclass="[^"]*)"/, `$1 ${n}"`) : out.replace(/^<([\w-]+)/, `<$1 class="${n}"`);
  });
  if (t.includes('class="u-') || / u-[0-9a-f]{6}/.test(t)) if (!t.includes('/inline.css')) t = t.replace('</head>', '<link rel="stylesheet" href="/inline.css"></head>');
  fs.writeFileSync(dir + f, t);
}
for (const f of fs.readdirSync(dir + 'js').filter((f) => f.endsWith('.js'))) {
  const p = dir + 'js/' + f;
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/\bstyle: '([^'\\]*)'/g, (m, s) => (skip(s) ? m : `cls: '${add(s)}'`)));
}
fs.writeFileSync(css, [...rules].map(([n, s]) => `.${n}.${n}.${n}{${s}}`).join('\n') + '\n');
console.log(rules.size, 'classes');
