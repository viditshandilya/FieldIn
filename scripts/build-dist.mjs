// Production build: frontend/ (source, untouched) -> dist/ (what the server ships).
//   npm run build:dist
// What it does:
//   1. one hashed JS bundle (minified) and ONE hashed CSS file  -> 30 requests become ~8, cached for a year
//   2. converts the OS-only dark/light CSS into a switchable theme (OS default, user can override, no flash)
//   3. shrinks images, makes a small favicon (the old 94 KB one was a PNG inside an SVG)
//   4. removes duplicate og:/twitter: tags; the site URL is filled in by the server from PUBLIC_URL
//   5. writes brotli + gzip copies of every text file, so the server never compresses on the fly
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import postcss from 'postcss';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'frontend');
const dist = path.join(root, 'dist');
const hash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
const write = (rel, data) => { const f = path.join(dist, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const kb = (n) => (n / 1024).toFixed(1) + ' KB';

// Theme toggle glyphs as CSS masks, so they follow currentColor like every other icon.
const maskUrl = (d) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'>${d}</svg>`)}")`;
const SUN = maskUrl('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>');
const MOON = maskUrl('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });

// ---------- 1. JS ----------
// static pages (about, sports, legal...) only need the visual effects, not the whole app: second small entry
const fxEntry = path.join(root, 'dist', '.fx-entry.js');
fs.writeFileSync(fxEntry, ['fx3d', 'fx-ui', 'fx-gl', 'fx-spot', 'insight'].map((n) => `import ${JSON.stringify(path.join(src, 'js', n + '.js'))};`).join('\n'));
const js = await esbuild.build({
  entryPoints: { app: path.join(src, 'js/main.js'), fx: fxEntry }, bundle: true, minify: true, format: 'esm', target: ['chrome89','firefox89','safari15'],
  splitting: true, outdir: path.join(dist, 'assets'), entryNames: '[name].[hash]', chunkNames: 'chunk.[hash]',
  legalComments: 'none', write: true, metafile: true, logLevel: 'warning',
});
const appJs = Object.keys(js.metafile.outputs).find((f) => /app\.[^/]+\.js$/.test(f));
const appJsName = '/assets/' + path.basename(appJs);
const fxJsName = '/assets/' + path.basename(Object.keys(js.metafile.outputs).find((f) => /fx\.[^/]+\.js$/.test(f)));
fs.rmSync(fxEntry);
// every chunk an entry needs at start-up (static imports, followed recursively): the browser can fetch them in parallel
// instead of discovering them one level at a time (app.js -> chunk -> chunk)
const chunksOf = (entry) => { const seen = new Set(); (function go(f) { for (const i of js.metafile.outputs[f]?.imports || []) { if (i.kind !== 'import-statement' || seen.has(i.path)) continue; seen.add(i.path); go(i.path); } })(entry); return [...seen].map((f) => '/assets/' + path.basename(f)); };
const appChunks = chunksOf(appJs);
const fxChunks = chunksOf(Object.keys(js.metafile.outputs).find((f) => /fx\.[^/]+\.js$/.test(f)));

// ---------- 2. CSS (merge + switchable theme) ----------
const cssFiles = ['styles.css', 'landing.css', 'design.css', 'ai.css', 'inline.css'];
const schemeOf = (params) => (/prefers-color-scheme\s*:\s*dark/.test(params) ? 'dark' : /prefers-color-scheme\s*:\s*light/.test(params) ? 'light' : null);
const scoped = (sel, scheme, mode) => {
  const attr = mode === 'auto' ? ':root:not([data-theme])' : `:root[data-theme="${scheme}"]`;
  const s = sel.trim();
  if (/^(html|:root)(?![\w-])/.test(s)) return s.replace(/^(html|:root)/, attr);
  return `${attr} ${s}`;
};
function themeTransform(css) {
  const ast = postcss.parse(css);
  const inKeyframes = (n) => { for (let p = n.parent; p; p = p.parent) if (p.type === 'atrule' && /keyframes$/i.test(p.name)) return true; return false; };
  const atRules = [];
  ast.walkAtRules('media', (at) => { if (schemeOf(at.params)) atRules.push(at); });
  for (const at of atRules) {
    const scheme = schemeOf(at.params);
    const rest = at.params.replace(/\s*(and\s*)?\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)\s*(and\s*)?/g, ' ').replace(/^\s*and\s+|\s+and\s*$/g, '').trim();
    const mk = (mode) => {
      const clone = at.clone();
      clone.walkRules((r) => { if (!inKeyframes(r)) r.selectors = r.selectors.map((s) => scoped(s, scheme, mode)); });
      return clone;
    };
    const manual = mk('manual'), auto = mk('auto');
    // manual choice (data-theme set by the toggle / saved choice): applies at every screen size the original did
    const manualWrap = rest ? at.clone({ params: rest, nodes: [] }) : null;
    if (manualWrap) { manualWrap.append(...manual.nodes); at.before(manualWrap); } else { at.before(manual.nodes); }
    // no-JS fallback: follow the OS exactly as before
    auto.params = at.params; at.before(auto);
    at.remove();
  }
  ast.prepend(postcss.parse(':root[data-theme="dark"]{color-scheme:dark}:root[data-theme="light"]{color-scheme:light}'));
  return ast.toString();
}
let css = cssFiles.map((f) => fs.readFileSync(path.join(src, f), 'utf8')).join('\n');
css = css.replaceAll('/logo.svg', '/logo-mark.png');
css = themeTransform(css);
// layout-shift guards: reserve the header and keep the footer below the first screen until the app has drawn
css += `\n#header{min-height:64px}@media(min-width:641px){#header{min-height:70px}}main#main{min-height:100svh}@media(max-width:380px){.nav-right>a.btn.ghost{display:none}.nav-right{gap:6px}}@media(max-width:230px){.nav-right>.theme-btn{display:none}}.theme-btn::before{content:"";display:block;width:1.15em;height:1.15em;background:currentColor;-webkit-mask:${SUN} center/contain no-repeat;mask:${SUN} center/contain no-repeat}:root[data-theme="light"] .theme-btn::before{-webkit-mask-image:${MOON};mask-image:${MOON}}`;
const cssMin = (await esbuild.transform(css, { loader: 'css', minify: true, target: 'es2020' })).code;
const cssName = `/assets/site.${hash(cssMin)}.css`;
write(cssName, cssMin);

// ---------- 3. theme script (blocking, tiny, no flash) ----------
const themeSrc = `(function(){var d=document.documentElement,k='fieldin-theme-v2',s;try{s=localStorage.getItem(k)}catch(e){}
if(s!=='light'&&s!=='dark')s=null;
var mq=matchMedia('(prefers-color-scheme: light)');
function sys(){return mq.matches?'light':'dark'}
function eff(){return s||sys()}
function apply(){var t=eff();if(d.getAttribute('data-theme')!==t)d.setAttribute('data-theme',t);
 d.setAttribute('data-theme-mode',s?'manual':'auto');
 var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++){m[i].removeAttribute('media');m[i].setAttribute('content',t==='light'?'#F2F5F1':'#050B14')}
 var c=document.querySelector('meta[name="color-scheme"]');if(c)c.setAttribute('content',t);
 var o=t==='light'?'dark':'light',tip='Theme: '+(s?t:'automatic ('+t+')')+'. Tap for '+(o===sys()?'automatic ('+o+')':o);
 var b=document.querySelectorAll('[data-theme-toggle]');for(var j=0;j<b.length;j++){b[j].setAttribute('title',tip);b[j].setAttribute('aria-label',tip)}}
apply();document.addEventListener('DOMContentLoaded',apply);
var onSys=function(){if(!s)apply()};
if(mq.addEventListener)mq.addEventListener('change',onSys);else if(mq.addListener)mq.addListener(onSys);
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-theme-toggle]');if(!b)return;
 var n=eff()==='light'?'dark':'light';
 if(n===sys()){s=null;try{localStorage.removeItem(k)}catch(x){}}else{s=n;try{localStorage.setItem(k,s)}catch(x){}}apply()});
})();`;
const themeMin = (await esbuild.transform(themeSrc, { minify: true })).code;
const themeName = `/assets/theme.${hash(themeMin)}.js`;
write(themeName, themeMin);

// ---------- 4. images ----------
const png = (buf, o = {}) => sharp(buf).png({ palette: true, quality: 90, effort: 10, compressionLevel: 9, ...o }).toBuffer();
const logo = fs.readFileSync(path.join(src, 'logo-mark.png'));
write('logo-mark.png', await png(await sharp(logo).resize(160, 160, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer()));
const ico = await sharp(logo).resize(48, 48, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ palette: true, compressionLevel: 9 }).toBuffer();
write('favicon-32.png', await sharp(logo).resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ palette: true, compressionLevel: 9 }).toBuffer());
{ const h = Buffer.alloc(22); h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h[6] = 48; h[7] = 48; h.writeUInt16LE(1, 12); h.writeUInt16LE(32, 14); h.writeUInt32LE(ico.length, 14 + 4); h.writeUInt32LE(22, 18); write('favicon.ico', Buffer.concat([h, ico])); }
for (const f of fs.readdirSync(path.join(src, 'icons'))) write('icons/' + f, await png(fs.readFileSync(path.join(src, 'icons', f))));
write('og-image.png', await png(fs.readFileSync(path.join(src, 'og-image.png')), { quality: 85 }));
for (const f of fs.readdirSync(path.join(src, 'fonts'))) write('fonts/' + f, fs.readFileSync(path.join(src, 'fonts', f)));
// blog post and blog-index images (the generated pages link to /blog-img/<slug>.svg and .png; without this copy every one 404s in production)
if (fs.existsSync(path.join(src, 'blog-img'))) for (const f of fs.readdirSync(path.join(src, 'blog-img'))) write('blog-img/' + f, fs.readFileSync(path.join(src, 'blog-img', f)));
write('manifest.webmanifest', fs.readFileSync(path.join(src, 'manifest.webmanifest')));
write('i18n-source.json', fs.readFileSync(path.join(src, 'i18n-source.json'))); // the translation admin screens read this from the static folder

// ---------- 5. HTML ----------
const toggle = '<button class="icon-btn theme-btn" type="button" data-theme-toggle aria-label="Toggle light or dark theme"></button>';
const dedupeMeta = (head) => {
  // keep the LAST copy of each og:/twitter: tag (the page-specific block comes after the generic one)
  const re = /<meta\s+(?:property|name)="((?:og|twitter):[^"]+)"[^>]*>/g; const last = new Map(); let m;
  while ((m = re.exec(head))) last.set(m[1], m.index);
  return head.replace(re, (tag, key, idx) => (last.get(key) === idx ? tag : ''));
};
let htmlCount = 0;
for (const f of fs.readdirSync(src).filter((n) => n.endsWith('.html'))) {
  let h = fs.readFileSync(path.join(src, f), 'utf8');
  h = h.replace(/<head>[\s\S]*?<\/head>/, (head) => {
    head = dedupeMeta(head)
      .replace(/<link rel="stylesheet" href="\/(?:styles|landing|design|ai|inline)\.css">/g, '')
      .replace(/<link rel="icon" href="\/logo\.svg"[^>]*>\s*<link rel="icon" href="\/icons\/icon-192\.png"[^>]*>/, '<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32"><link rel="icon" href="/icons/icon-192.png" type="image/png" sizes="192x192">')
      .replace(/<link rel="icon" href="\/logo\.svg"[^>]*>/g, '<link rel="icon" href="/favicon.ico" sizes="48x48">')
      .replace('<meta charset="utf-8">', `<meta charset="utf-8"><script src="${themeName}"></script>`);
    // the home page is the app shell: start its scripts and its public data at the same time as the HTML is parsed
    const isApp = f === 'index.html';
    const early = isApp ? appChunks.map((c) => `<link rel="modulepreload" href="${c}">`).join('') + ['/api/i18n/languages', '/api/sports', '/api/venues'].map((u) => `<link rel="preload" href="${u}" as="fetch" crossorigin>`).join('') : '';
    return head.replace('</head>', `${early}<link rel="stylesheet" href="${cssName}"></head>`);
  });
  h = h.replace(/<script type="module" src="\/js\/main\.js"><\/script>/, `<script type="module" src="${appJsName}"></script>`);
  let fxDone = false;
  h = h.replace(/<script type="module" src="\/js\/(?:fx3d|fx-ui|fx-gl|fx-spot|insight)\.js"><\/script>\s*/g, () => (fxDone ? '' : ((fxDone = true), `<script type="module" src="${fxJsName}"></script>`)));
  h = h.replace(/(<div class="nav-right">)/, `$1${toggle}`);
  h = h.replaceAll('/logo.svg', '/logo-mark.png');
  write(f, h); htmlCount++;
}
for (const f of ['robots.txt']) if (fs.existsSync(path.join(src, f))) write(f, fs.readFileSync(path.join(src, f)));

// ---------- 6. service worker ----------
const files = [];
(function walk(d, rel = '') { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p, rel + n + '/'); else files.push(rel + n); } })(dist);
const shell = ['/', cssName, appJsName, themeName, '/fonts/poppins-400.woff2', '/fonts/poppins-700.woff2', '/logo-mark.png'];
const version = 'fieldin-' + hash(Buffer.from(shell.join() + files.length + hash(cssMin)));
let sw = fs.readFileSync(path.join(src, 'sw.js'), 'utf8');
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`)
  .replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = ${JSON.stringify(shell)};`)
  .replace(/if \(\/\\\.\(js\|css\)\$\/\.test\(url\.pathname\)\) \{[\s\S]*?\n  \}/, `if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) { // hashed names never change: cache first
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => put(req, r))));
    return;
  }`);
write('sw.js', sw);
write('asset-manifest.json', JSON.stringify({ css: cssName, js: appJsName, fx: fxJsName, theme: themeName }));

// ---------- 7. precompress ----------
let raw = 0, br = 0;
for (const rel of files.concat(['sw.js'])) {
  if (!/\.(html|css|js|svg|json|webmanifest|txt|xml|ico)$/.test(rel)) continue;
  const f = path.join(dist, rel); const b = fs.readFileSync(f);
  const brotli = zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: b.length } });
  fs.writeFileSync(f + '.br', brotli); fs.writeFileSync(f + '.gz', zlib.gzipSync(b, { level: 9 }));
  if (/\.(css|js)$/.test(rel) && rel.startsWith('assets')) { raw += b.length; br += brotli.length; }
}
console.log(`dist built: ${htmlCount} pages, JS+CSS ${kb(raw)} -> ${kb(br)} brotli; css ${cssName}, js ${appJsName}`);

// news page script is page-specific, so it ships as its own file (not part of the shared bundles)
fs.mkdirSync(path.join(dist, 'js'), { recursive: true });
fs.copyFileSync(path.join(src, 'js/news.js'), path.join(dist, 'js/news.js'));

// Android app offered from the website
fs.mkdirSync(path.join(dist, "downloads"), { recursive: true });
fs.copyFileSync(path.join(src, "downloads/fieldin.apk"), path.join(dist, "downloads/fieldin.apk"));
