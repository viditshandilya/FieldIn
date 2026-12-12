import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { api, bearer, registerUser, makeVenue } from './helpers.js';
import { env } from '../src/config/env.js';
import { venuePath, slugify } from '../src/routes/seo.js';

const ldOf = (html: string) => JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
const BASE = env.PUBLIC_URL.replace(/\/$/, '');
const pendingBody = (name: string) => ({ name, city: 'Jaipur', area: 'Malviya Nagar', address: '1 Test Road', pricePerHourPaise: 80000, openHour: 6, closeHour: 22, amenities: [], sports: ['cricket'] });

describe('venue pages for Google', () => {
  it('serves a crawlable page with one h1, canonical URL, structured data and a booking link', async () => {
    const { owner, venue } = await makeVenue();
    await api().put(`/api/owner/venues/${venue.id}/amenities`).set(bearer(owner.accessToken)).send({ amenities: ['parking', 'floodlights'], extra: [] });
    await api().put(`/api/owner/venues/${venue.id}/faqs`).set(bearer(owner.accessToken)).send({ items: [{ presetId: 'parking', answerIndex: 0 }] });
    const path = venuePath(venue.name, venue.id);
    const res = await api().get(path);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['cache-control']).toContain('public');
    const html = res.text;
    expect((html.match(/<h1[ >]/g) || []).length).toBe(1);
    expect(html).toContain(`<link rel="canonical" href="${BASE}${path}">`);
    expect(html).toContain(`href="/book/${venue.id}"`);
    expect(html).toContain('<li>Parking</li>');
    expect(html).toMatch(/<title>[^<]{10,75}<\/title>/);
    const graph = ldOf(html)['@graph'];
    const loc = graph.find((g: any) => g['@type'] === 'SportsActivityLocation');
    expect(loc).toMatchObject({ name: venue.name, url: BASE + path });
    expect(loc.address.addressCountry).toBe('IN');
    expect(loc.amenityFeature.map((a: any) => a.name)).toContain('Floodlights');
    expect(graph.find((g: any) => g['@type'] === 'FAQPage').mainEntity[0].name).toBe('Is parking available?');
    expect(graph.find((g: any) => g['@type'] === 'BreadcrumbList')).toBeTruthy();
  });

  it('redirects a wrong slug to the one canonical URL, and 404s unknown or unapproved venues with noindex', async () => {
    const { venue } = await makeVenue();
    const r = await api().get(`/venue/some-old-name-${venue.id}`).redirects(0);
    expect(r.status).toBe(301); expect(r.headers.location).toBe(venuePath(venue.name, venue.id));
    for (const p of ['/venue/nothing-here', '/venue/x-00000000-0000-4000-8000-000000000000']) {
      const n = await api().get(p); expect(n.status).toBe(404); expect(n.text).toContain('noindex');
    }
    const owner = await registerUser();
    const pending = await api().post('/api/venues').set(bearer(owner.accessToken)).send(pendingBody('Pending Arena'));
    expect(pending.status).toBe(201);
    expect((await api().get(venuePath('Pending Arena', pending.body.venue.id))).status).toBe(404);
  });

  it('escapes hostile text so a venue name cannot inject code', async () => {
    const evil = '"><img src=x onerror=alert(1)></title><script>alert(1)</script>';
    const { venue } = await makeVenue({ name: evil });
    const res = await api().get(venuePath(venue.name, venue.id));
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('<script>alert(1)');
    expect(res.text).not.toMatch(/<img src=x onerror/);
    expect(() => ldOf(res.text)).not.toThrow();      // the structured data is still valid JSON
  });

  it('gives every photo descriptive alt text and absolute image URLs in structured data', async () => {
    const { owner, venue } = await makeVenue();
    const png = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#0f0' } }).png().toBuffer();
    await api().post(`/api/owner/venues/${venue.id}/images`).set(bearer(owner.accessToken)).set('Content-Type', 'image/png').send(png);
    const html = (await api().get(venuePath(venue.name, venue.id))).text;
    const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
    expect(imgs.length).toBeGreaterThan(0);
    for (const tag of imgs) { expect(tag).toMatch(/alt="[^"]{15,}"/); expect(tag).toMatch(/width="\d+"/); }
    const loc = ldOf(html)['@graph'].find((g: any) => g['@type'] === 'SportsActivityLocation');
    expect(loc.image[0]).toMatch(/^https?:\/\/.+\/uploads\/venues\/[a-f0-9]{32}\.webp$/);
  });
});

describe('sitemap.xml and robots.txt', () => {
  it('lists the home page and approved venues only, with absolute URLs', async () => {
    const { venue } = await makeVenue();
    const owner = await registerUser();
    const pending = await api().post('/api/venues').set(bearer(owner.accessToken)).send(pendingBody('Hidden Pending Arena'));
    const res = await api().get('/sitemap.xml');
    expect(res.status).toBe(200); expect(res.headers['content-type']).toContain('xml');
    expect(res.text).toContain('<urlset');
    expect(res.text).toContain(`<loc>${BASE}/</loc>`);
    expect(res.text).toContain(`<loc>${BASE}${venuePath(venue.name, venue.id)}</loc>`);
    expect(res.text).not.toContain(pending.body.venue.id);
    expect(res.text).toContain(`${BASE}/football-jaipur`);
  });
  it('robots.txt blocks the API and points to the sitemap', async () => {
    const res = await api().get('/robots.txt');
    expect(res.status).toBe(200); expect(res.text).toContain('Disallow: /api/'); expect(res.text).toContain(`Sitemap: ${BASE}/sitemap.xml`);
  });
  it('slugify is safe for any name', () => {
    expect(slugify('Pink City Turf & Arena!')).toBe('pink-city-turf-arena');
    expect(slugify('"><script>')).toBe('script'); expect(slugify('')).toBe('venue'); expect(slugify('मेरा मैदान')).toBe('venue');
  });
});

describe('area pages and llms.txt', () => {
  it('lists live venues on an area page, and marks an empty area noindex', async () => {
    const { venue } = await makeVenue({ area: 'Mansarovar', sports: ['football'] });
    const ok = await api().get('/football-in-mansarovar-jaipur');
    expect(ok.status).toBe(200);
    expect(ok.text).toContain(`<link rel="canonical" href="${BASE}/football-in-mansarovar-jaipur">`);
    expect(ok.text).toContain('index,follow'); expect(ok.text).toContain(`href="${venuePath(venue.name, venue.id)}"`);
    expect((ok.text.match(/<h1[ >]/g) || []).length).toBe(1);
    const empty = await api().get('/padel-in-c-scheme-jaipur');
    expect(empty.status).toBe(200); expect(empty.text).toContain('noindex,follow');
    expect((await api().get('/football-in-nowhere-jaipur')).status).toBe(404);   // only areas with a guide
    expect((await api().get('/sitemap.xml')).text).toContain(`${BASE}/football-in-mansarovar-jaipur`);
  });
  it('serves llms.txt', async () => {
    const r = await api().get('/llms.txt');
    expect(r.status).toBe(200); expect(r.headers['content-type']).toContain('text/plain'); expect(r.text).toContain('# FieldIn'); expect(r.text).toContain(`${BASE}/venues`);
  });
});
