// FieldIn service worker: opens fast and works on a weak connection.
//  - photos and icons: cache first (their file names never change)
//  - JS/CSS: network first (always the newest design), saved copy only when offline
//  - pages: network first, but give up after 4 seconds and use the saved copy
//  - API: never cached, except the public venue and sports lists (network first, saved copy as fallback)
const VERSION = 'fieldin-v80';
const SHELL = ['/', '/index.html', '/styles.css', '/landing.css', '/js/main.js', '/js/core.js', '/js/pages-booking.js', '/js/pages-dashboard.js', '/js/pages-owner-media.js', '/js/pages-social.js', '/js/pages-play.js', '/js/pages-pickup.js',
  '/js/pages-tournaments.js', '/js/pages-clubs.js', '/js/pages-leagues.js', '/js/pages-chat.js', '/js/fx3d.js', '/js/fx-ui.js', '/js/fx-gl.js', '/js/fx-spot.js', '/design.css', '/inline.css', '/js/vendor/anime-lite.js', '/js/insight.js', '/js/i18n.js', '/js/i18n-errors.js', '/fonts/poppins-400.woff2', '/fonts/poppins-700.woff2', '/manifest.webmanifest', '/logo.svg', '/logo-mark.png', '/icons/icon-192.png', '/icons/icon-512.png'];
const put = (req, res) => { if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; };
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, /^\/(assets|fonts)\//.test(u) ? undefined : { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (/^\/api\/(venues|sports)(\/|$|\?)/.test(url.pathname) && !url.pathname.includes('/slots')) {
      e.respondWith(fetch(req).then((r) => put(req, r)).catch(() => caches.match(req)));
    }
    return;
  }
  if (url.pathname.startsWith('/uploads/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => put(req, r))));
    return;
  }
  if (/\.(js|css)$/.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((r) => put(req, r)).catch(() => caches.match(req))); // network first, so a new design always shows up
    return;
  }
  e.respondWith(withTimeout(fetch(req), 4000).then((r) => put(req, r)).catch(() => caches.match(req).then((m) => m || caches.match('/').then((h) => h || caches.match('/index.html')))));
});
