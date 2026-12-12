import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import type { Request, Response, NextFunction, RequestHandler } from 'express';

/**
 * Serves the production web build (the `dist/` folder made by `npm run build:dist`) straight from memory.
 *  - every file is read once at start-up, so a request never touches the disk
 *  - text files are sent pre-compressed (brotli, else gzip) with no CPU spent per request
 *  - hashed files in /assets are cached for a year ("immutable"); pages are always re-checked (304 = a few bytes)
 *  - the placeholder site URL in the pages is replaced with PUBLIC_URL, so canonical / Open Graph / schema.org
 *    tags always point at the real domain without rebuilding
 */
const PLACEHOLDER = /https:\/\/(?:YOUR-DOMAIN\.com|www\.example-fieldin\.com)/g;
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive', // Android app download (/downloads/fieldin.apk). Without this line the file was skipped and the link gave 404.
};
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.json', '.webmanifest', '.svg', '.txt', '.xml', '.ico']);

interface Entry { type: string; cache: string; tag: string; plain: Buffer; br?: Buffer; gz?: Buffer }

const cacheFor = (url: string, ext: string): string => {
  if (url.startsWith('/assets/') || url.startsWith('/fonts/')) return 'public, max-age=31536000, immutable';
  if (url === '/sw.js') return 'no-cache';
  if (ext === '.html') return 'no-cache';
  if (url === '/manifest.webmanifest') return 'public, max-age=86400';
  return 'public, max-age=604800, stale-while-revalidate=86400'; // icons, logo, social image: not hashed, but rarely change
};

const DEMO_BANNER = '<div class="demo-banner" role="status">Demo mode: payments are simulated, no real money is charged.</div>';

export function loadSite(dir: string, publicUrl: string, opts: { demo?: boolean } = {}): Map<string, Entry> {
  const site = new Map<string, Entry>();
  const base = publicUrl.replace(/\/$/, '');
  const walk = (d: string, rel = '') => {
    for (const name of fs.readdirSync(d)) {
      const full = path.join(d, name);
      if (fs.statSync(full).isDirectory()) { walk(full, rel + name + '/'); continue; }
      if (/\.(br|gz)$/.test(name)) continue;
      const ext = path.extname(name).toLowerCase();
      const type = TYPES[ext]; if (!type) continue;
      const url = '/' + rel + name;
      let plain = fs.readFileSync(full);
      let br: Buffer | undefined, gz: Buffer | undefined;
      if (ext === '.html') {
        let html = plain.toString('utf8').replace(PLACEHOLDER, base);
        // The app shell says "payments are simulated" in the first byte of HTML, not after an API call (no late paint, no layout shift).
        if (opts.demo && url === '/index.html') html = html.replace(/<body>/, '<body>' + DEMO_BANNER);
        plain = Buffer.from(html);
        br = zlib.brotliCompressSync(plain, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
        gz = zlib.gzipSync(plain, { level: 9 });
      } else if (COMPRESSIBLE.has(ext)) {
        if (fs.existsSync(full + '.br')) br = fs.readFileSync(full + '.br');
        if (fs.existsSync(full + '.gz')) gz = fs.readFileSync(full + '.gz');
      }
      const tag = crypto.createHash('sha1').update(plain).digest('base64url').slice(0, 16);
      const e: Entry = { type, cache: cacheFor(url, ext), tag, plain, br, gz };
      site.set(url, e);
      if (ext === '.html') { site.set(url.slice(0, -5), e); if (url === '/index.html') site.set('/', e); }
    }
  };
  walk(dir);
  return site;
}

export function staticSite(dir: string, publicUrl: string, opts: { demo?: boolean } = {}): RequestHandler & { indexHtml: () => string | null } {
  const site = loadSite(dir, publicUrl, opts);
  const handler = (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let p = req.path;
    try { p = decodeURIComponent(p); } catch { return next(); }
    const e = site.get(p);
    if (!e) return next();
    const ae = String(req.headers['accept-encoding'] || '');
    const enc = e.br && /\bbr\b/.test(ae) ? 'br' : e.gz && /\bgzip\b/.test(ae) ? 'gzip' : '';
    const body = enc === 'br' ? e.br! : enc === 'gzip' ? e.gz! : e.plain;
    const etag = `"${e.tag}${enc ? '-' + enc : ''}"`;
    res.setHeader('Cache-Control', e.cache);
    res.setHeader('ETag', etag);
    res.setHeader('Content-Type', e.type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (p.endsWith('.apk')) res.setHeader('Content-Disposition', 'attachment; filename="fieldin.apk"');
    if (e.br || e.gz) res.setHeader('Vary', 'Accept-Encoding');
    if (enc) res.setHeader('Content-Encoding', enc);
    if (req.headers['if-none-match'] === etag) { res.status(304).end(); return; }
    res.setHeader('Content-Length', body.length);
    res.status(200);
    if (req.method === 'HEAD') { res.end(); return; }
    res.end(body);
  };
  return Object.assign(handler, { indexHtml: () => site.get('/index.html')?.plain.toString('utf8') ?? null }); // the app shell, reused for every app address (/venues, /login ...)
}
