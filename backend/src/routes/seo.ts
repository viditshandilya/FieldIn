import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { getVenue } from '../services/venueService.js';

/**
 * Search-engine pages: a real, crawlable HTML page for every APPROVED venue, plus sitemap.xml and robots.txt built from the database.
 * Everything that comes from the database is escaped. There is no JavaScript on these pages, so Google sees the content immediately.
 */
const r = Router();
const base = () => env.PUBLIC_URL.replace(/\/$/, '');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const UUID_TAIL = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const SPORT_NAMES: Record<string, string> = { cricket: 'Cricket', football: 'Football', badminton: 'Badminton', basketball: 'Basketball', tennis: 'Tennis', volleyball: 'Volleyball', 'table-tennis': 'Table Tennis', pickleball: 'Pickleball', padel: 'Padel' };
const CITY_PAGES = new Set(['football', 'cricket', 'badminton', 'basketball', 'tennis', 'volleyball', 'table-tennis', 'pickleball', 'padel']);

export const slugify = (s: string) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'venue';
export const venuePath = (name: string, id: string) => `/venue/${slugify(name)}-${id}`;
const ld = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c'); // cannot break out of the <script> block
const trunc = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const hh = (h: number) => String(h % 24).padStart(2, '0') + ':00';
const rupees = (paise: number) => '₹' + Math.round(paise / 100).toLocaleString('en-IN');
const absUrl = (u: string) => (u.startsWith('http') ? u : base() + u);

let shell: { header: string; footer: string } | null = null;
function getShell() {
  if (shell) return shell;
  try {
    const html = fs.readFileSync(path.join(path.resolve(env.STATIC_DIR), 'about.html'), 'utf8');
    shell = { header: html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0] ?? '', footer: html.match(/<footer class="site-footer"[\s\S]*?<\/footer>/)?.[0] ?? '' };
  } catch { shell = { header: '', footer: '' }; }
  return shell;
}
let assets: { css?: string; theme?: string } | null = null;
function getAssets() {
  if (assets) return assets;
  try { assets = JSON.parse(fs.readFileSync(path.join(path.resolve(env.STATIC_DIR), 'asset-manifest.json'), 'utf8')); } catch { assets = {}; }
  return assets!;
}
const page = (head: string, body: string) => {
  const a = getAssets();
  const css = a.css ? `<link rel="stylesheet" href="${a.css}">` : '<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/landing.css">';
  const theme = a.theme ? `<script src="${a.theme}"></script>` : '';
  return `<!doctype html>\n<html lang="en-IN"><head><meta charset="utf-8">${theme}<meta name="viewport" content="width=device-width, initial-scale=1">\n${head}\n${css}</head>\n<body><a class="skip" href="#main">Skip to content</a>${getShell().header}\n<main id="main" tabindex="-1">\n${body}\n</main>\n${getShell().footer}</body></html>\n`;
};

r.get('/venue/:slugId', async (req, res, next) => {
  try {
    const m = req.params.slugId.match(UUID_TAIL);
    let v: Awaited<ReturnType<typeof getVenue>> | null = null;
    if (m) { try { v = await getVenue(m[1].toLowerCase()); } catch { v = null; } }   // no viewer passed: only APPROVED venues are ever public
    if (!v) {
      res.status(404).set('Cache-Control', 'no-store').type('html').send(page('<title>Venue not found | FieldIn</title><meta name="robots" content="noindex">',
        '<section class="l-sec"><div class="l-w"><h1>We could not find that venue</h1><p>It may have been removed or is still waiting for approval.</p><div class="l-cta"><a class="btn" href="/#/venues">Browse all venues</a></div></div></section>'));
      return;
    }
    const canonicalPath = venuePath(v.name, v.id);
    if (req.path !== canonicalPath) { res.redirect(301, canonicalPath); return; }   // one URL per venue, so ranking is not split
    const url = base() + canonicalPath;
    const sports = v.sports.map((s) => SPORT_NAMES[s] ?? s);
    const sportsPhrase = sports.length ? sports.join(', ') : 'Sports';
    const where = `${v.area}, ${v.city}`;
    const title = `${trunc(v.name, 38)} in ${v.area}, ${v.city}: Book Online | FieldIn`;
    const description = trunc(`Book ${v.name} in ${where}. ${sportsPhrase}. From ${rupees(v.pricePerHourPaise)} per hour. Check live availability, split the cost with friends and find players.`, 158);
    const images = v.images.map((i) => absUrl(i.url));
    const others = (await pool.query(
      `SELECT id, name, area FROM venues WHERE status = 'APPROVED' AND lower(city) = lower($1) AND id <> $2 ORDER BY (lower(area) = lower($3)) DESC, created_at DESC LIMIT 6`, [v.city, v.id, v.area])).rows;
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const graph: any[] = [
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'FieldIn', item: base() + '/' }, { '@type': 'ListItem', position: 2, name: `${v.city} venues`, item: base() + '/#/venues' }, { '@type': 'ListItem', position: 3, name: v.name, item: url }] },
      { '@type': 'SportsActivityLocation', '@id': url + '#venue', name: v.name, description: v.description || description, url,
        ...(images.length ? { image: images } : {}),
        address: { '@type': 'PostalAddress', streetAddress: `${v.address}, ${v.area}`, addressLocality: v.city, addressCountry: 'IN' },
        priceRange: `${rupees(v.pricePerHourPaise)} per hour`,
        openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', dayOfWeek: days, opens: hh(v.openHour), closes: hh(v.closeHour) }],
        ...(v.amenities.length ? { amenityFeature: v.amenities.map((a: string) => ({ '@type': 'LocationFeatureSpecification', name: a, value: true })) } : {}) },
    ];
    if (v.faqs.length) graph.push({ '@type': 'FAQPage', mainEntity: v.faqs.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: f.answer } })) });
    const head = `<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="theme-color" content="#050B14">
<link rel="canonical" href="${esc(url)}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:site_name" content="FieldIn"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(images[0] ?? base() + '/og-image.png')}">
<meta name="twitter:card" content="summary_large_image"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" href="/icons/icon-192.png" sizes="192x192">
<script type="application/ld+json">${ld({ '@context': 'https://schema.org', '@graph': graph })}</script>`;
    const alt = (n: number) => `${v!.name}, ${sportsPhrase.toLowerCase()} venue in ${where}: photo ${n} of ${images.length}`;
    const sec = (eye: string, h2: string, inner: string) => `<section class="l-sec" aria-label="${esc(h2)}"><div class="l-w"><p class="l-eye">${esc(eye)}</p><h2>${esc(h2)}</h2>${inner}</div></section>`;
    const card = (h3: string, p: string) => `<div class="l-card"><h3>${esc(h3)}</h3><p>${esc(p)}</p></div>`;
    const sportLinks = v.city.toLowerCase() === 'jaipur'
      ? v.sports.filter((s) => CITY_PAGES.has(s)).map((s) => `<a href="/${s}-jaipur">${esc(SPORT_NAMES[s])} in Jaipur</a>`).join('') : '';
    const body = [
      `<section class="l-hero"><div class="l-w"><p class="l-eye" style="color:#52E979">${esc(sportsPhrase)} · ${esc(where)}</p><h1>${esc(v.name)}</h1><p>${esc(v.description || `${sportsPhrase} venue in ${where}. Book by the hour, split the cost with friends and find players to fill your team.`)}</p><div class="l-cta"><a class="btn" href="/#/venue/${esc(v.id)}">Check live availability and book</a></div></div></section>`,
      images.length ? sec('Photos', `Photos of ${v.name}`, `<div class="l-grid">${images.map((u, i) => `<img src="${esc(u)}" alt="${esc(alt(i + 1))}" width="640" height="480" loading="${i ? 'lazy' : 'eager'}" style="width:100%;height:auto;border-radius:12px">`).join('')}</div>`) : '',
      sec('At a glance', 'Price, hours and sports', `<div class="l-grid">${card('Price', `From ${rupees(v.pricePerHourPaise)} per hour. Weekday off-peak hours and last-minute flash slots can be cheaper.`)}${card('Opening hours', `Every day, ${hh(v.openHour)} to ${hh(v.closeHour)}`)}${card('Sports', sportsPhrase)}${card('Area', where)}</div>`),
      v.amenities.length ? sec('Facilities', `Amenities at ${v.name}`, `<ul>${v.amenities.map((a: string) => `<li>${esc(a)}</li>`).join('')}</ul>`) : '',
      sec('Location', `How to find ${v.name}`, `<p>${esc(v.address)}, ${esc(v.area)}, ${esc(v.city)}.</p><div class="l-cta"><a class="btn ghost" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${v.name} ${v.address} ${v.city}`)}">Open in Google Maps</a></div>`),
      sec('Simple', 'How booking works', `<div class="l-grid">${card('1. Pick a time', 'Choose a free hour on the live calendar.')}${card('2. Pay or split', 'Pay in full, or send each friend their own payment link.')}${card('3. Fill your squad', 'Short of players? Post the positions you need.')}${card('4. Play', 'Show up. Your attendance builds your trust score.')}</div>`),
      v.faqs.length ? sec('FAQ', `Questions about ${v.name}`, v.faqs.map((f) => `<details><summary>${esc(f.question)}</summary><p>${esc(f.answer)}</p></details>`).join('')) : '',
      others.length ? sec('Nearby', `More venues in ${v.city}`, `<div class="l-links">${others.map((o) => `<a href="${esc(venuePath(o.name, o.id))}">${esc(o.name)} (${esc(o.area)})</a>`).join('')}</div>`) : '',
      sportLinks ? sec('Guides', 'Sports guides', `<div class="l-links">${sportLinks}</div>`) : '',
    ].filter(Boolean).join('\n');
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600').type('html').send(page(head, body));
  } catch (e) { next(e); }
});

r.get('/sitemap.xml', async (_req, res, next) => {
  try {
    const venues = (await pool.query(`SELECT id, name FROM venues WHERE status = 'APPROVED' ORDER BY created_at DESC LIMIT 45000`)).rows;
    const staticPaths = ['/', '/list-your-venue', ...[...CITY_PAGES].map((s) => `/${s}-jaipur`), '/about', '/faq', '/contact', '/terms', '/privacy', '/refunds', '/cookies', '/fair-play', '/guidelines', '/disclaimer'];
    const urls = [...staticPaths.map((p) => ({ p, pr: p === '/' ? '1.0' : p.endsWith('-jaipur') || p === '/list-your-venue' ? '0.8' : '0.4' })), ...venues.map((v) => ({ p: venuePath(v.name, v.id), pr: '0.7' }))];
    res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(base() + u.p)}</loc><priority>${u.pr}</priority></url>`).join('\n')}\n</urlset>\n`);
  } catch (e) { next(e); }
});

r.get('/robots.txt', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600').type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${base()}/sitemap.xml\n`);
});

export default r;
