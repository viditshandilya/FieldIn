import { stripNul } from './middleware/stripNul.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { globalLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import routes from './routes/index.js';
import webhookRoutes from './routes/webhooks.js';
import seoRoutes from './routes/seo.js';
import { staticSite } from './utils/staticSite.js';
import { spaFallback } from './utils/spaRoutes.js';
import { servePhoto } from './services/mediaService.js';
import { asyncHandler } from './utils/asyncHandler.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS); // wrong value = every user shares one rate-limit bucket, or IPs can be spoofed
  app.use(helmet({
    contentSecurityPolicy: { directives: { ...helmet.contentSecurityPolicy.getDefaultDirectives(), 'img-src': ["'self'", 'data:', 'blob:'], 'style-src': ["'self'"], 'style-src-elem': ["'self'"], 'style-src-attr': ["'unsafe-inline'"], 'font-src': ["'self'", 'data:'], 'script-src': ["'self'", 'https://checkout.razorpay.com'], 'frame-src': ["'self'", 'https://api.razorpay.com', 'https://checkout.razorpay.com'], 'connect-src': ["'self'", 'https://*.razorpay.com'], 'script-src-attr': ["'none'"],
      'frame-ancestors': ["'none'"],            // nobody can embed FieldIn in an iframe (clickjacking)
      'object-src': ["'none'"], 'base-uri': ["'self'"], 'form-action': ["'self'"] } },
    crossOriginEmbedderPolicy: false,
  }));
  if (env.GOOGLE_CLIENT_ID) app.use((_req, res, next) => { // allow Google's sign-in button, only when it is configured
    const g = 'https://accounts.google.com/gsi/';
    const csp = String(res.getHeader('Content-Security-Policy') || '').replace(/(^|;)(script-src |style-src |style-src-elem )/g, `$1$2${g} `);
    res.setHeader('Content-Security-Policy', `${csp};connect-src 'self' ${g};frame-src 'self' ${g} https://api.razorpay.com`);
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups'); next(); });
  app.use((_req, res, next) => { res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self), usb=()'); next(); });
  const origins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: origins, credentials: false, maxAge: 600 })); // tokens travel in the Authorization header, never cookies
  app.use(compression()); // gzip JSON/HTML/JS/CSS: ~70% less bandwidth, much faster on mobile networks
  app.use(pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === '/api/health' || req.url === '/api/live' },       // load balancers poll this constantly
    customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'debug'), // success logs off at 'info'
    serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },
  }));
  app.use(express.json({ limit: '100kb', verify: (req: any, _res, buf) => { if (req.url.startsWith('/api/webhooks')) req.rawBody = buf; } }));
  app.use(stripNul); // NUL characters would crash Postgres text columns (500); drop them from query and body
  // Venue photos come from the database (they used to be files on disk, which hosts wipe on every deploy).
  const photo = (thumb: boolean) => asyncHandler(async (req, res) => {
    const r = await servePhoto(req.params.file, thumb, req.headers['if-none-match']);
    if (!r) { res.status(404).type('text/plain').send('Not found'); return; }
    res.setHeader('ETag', r.etag); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Content-Security-Policy', "default-src 'none'"); res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if ('notModified' in r) { res.status(304).end(); return; }
    res.type('image/webp').send(r.body);
  });
  app.get('/uploads/venues/thumb/:file', photo(true));
  app.get('/uploads/venues/:file', photo(false));
  app.use('/api/webhooks', webhookRoutes); // signature-authenticated, so outside the per-IP limiter
  // Private by default: no browser, proxy or CDN may store an API answer unless a route explicitly says it is public.
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', globalLimiter, routes);
  app.use('/api', notFoundHandler);
  app.use(seoRoutes); // venue pages, sitemap.xml and robots.txt come from the database, so they go before the static files
  // Serve the web app from the same server, so hosting FieldIn is a single deployment.
  const dir = path.resolve(env.STATIC_DIR);
  let appShell: () => string | null = () => null;
  if (fs.existsSync(path.join(dir, 'asset-manifest.json'))) {
    const site = staticSite(dir, env.PUBLIC_URL, { demo: env.PAYMENT_PROVIDER === 'mock' }); // optimised build: in memory, pre-compressed, cached for a year
    app.use(site); appShell = site.indexHtml;
  } else if (fs.existsSync(path.join(dir, 'index.html'))) {
    app.use(express.static(dir, { extensions: ['html'], setHeaders: (res, f) => {
      if (f.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache');
      else if (/\.(png|webmanifest)$/.test(f)) res.setHeader('Cache-Control', 'public, max-age=86400');
      else if (/\.(js|css)$/.test(f)) res.setHeader('Cache-Control', 'no-cache');
      else res.setHeader('Cache-Control', 'no-cache'); // html: always revalidate (cheap 304 via ETag)
    } }));
  }
  // Real addresses for the web app (/venues, /login, /book/...): same app shell, with each page's own title, canonical and indexing rule.
  if (!fs.existsSync(path.join(dir, 'asset-manifest.json')) && fs.existsSync(path.join(dir, 'index.html'))) {
    const devIndex = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace(/https:\/\/(?:YOUR-DOMAIN\.com|www\.example-fieldin\.com)/g, env.PUBLIC_URL.replace(/\/$/, ''));
    appShell = () => devIndex;
  }
  app.use(spaFallback(() => appShell(), env.PUBLIC_URL));
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
