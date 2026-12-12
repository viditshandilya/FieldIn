import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { api, makeVenue } from './helpers.js';
import { env } from '../src/config/env.js';
import { venuePath } from '../src/routes/seo.js';
import { matchSpa, renderSpaHtml } from '../src/utils/spaRoutes.js';

const hasBuild = fs.existsSync(path.join(path.resolve(env.STATIC_DIR), 'index.html'));
const BASE = env.PUBLIC_URL.replace(/\/$/, '');

describe('real URLs for the web app', () => {
  it('recognises app addresses and nothing else', () => {
    expect(matchSpa('/venues')?.meta.index).toBe(true);
    expect(matchSpa('/venues/')?.path).toBe('/venues');
    expect(matchSpa('/login')?.meta.index).toBe(false);
    expect(matchSpa('/book/abc-123')?.meta.index).toBe(false);
    expect(matchSpa('/pay/abcDEF123')?.meta.index).toBe(false);
    expect(matchSpa('/venue/slug-id')).toBeNull();     // owned by the crawlable venue page
    expect(matchSpa('/football-jaipur')).toBeNull();   // a real static file
    expect(matchSpa('/nope')).toBeNull();
  });

  it('rewrites title, canonical, robots and share tags, and drops the home page schema', () => {
    const shell = '<head><title>Home</title><meta name="description" content="x"><link rel="canonical" href="http://h/"><meta name="robots" content="index,follow"><meta property="og:title" content="a"><meta property="og:url" content="b"><script type="application/ld+json">{}</script></head><main><!--home-static-->HOME<!--/home-static--></main>';
    const m = matchSpa('/login')!;
    const out = renderSpaHtml(shell, m.path, m.meta, 'https://x.in', '');
    expect(out).toContain('<title>Log in | FieldIn</title>');
    expect(out).toContain('<link rel="canonical" href="https://x.in/login">');
    expect(out).toContain('content="noindex,nofollow"');
    expect(out).not.toContain('ld+json'); expect(out).not.toContain('HOME');
  });

  it.skipIf(!hasBuild)('serves /venues as an indexable page with a plain list of venue links', async () => {
    const { venue } = await makeVenue();
    const res = await api().get('/venues');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['x-robots-tag']).toBeUndefined();
    expect(res.text).toContain(`<link rel="canonical" href="${BASE}/venues">`);
    expect(res.text).toContain('index,follow');
    expect((res.text.match(/<h1[ >]/g) || []).length).toBe(1);
    expect(res.text).toContain(`href="${venuePath(venue.name, venue.id)}"`);
  });

  it.skipIf(!hasBuild)('keeps personal pages out of search results and sends a trailing slash to one address', async () => {
    for (const p of ['/login', '/games', '/book/abc', '/pay/abcdef123456']) {
      const res = await api().get(p);
      expect(res.status).toBe(200);
      expect(res.headers['x-robots-tag']).toContain('noindex');
      expect(res.text).toContain('noindex,nofollow');
    }
    const r = await api().get('/venues/?sport=football').redirects(0);
    expect(r.status).toBe(301); expect(r.headers.location).toBe('/venues?sport=football');
  });

  it.skipIf(!hasBuild)('lists the public app pages in sitemap.xml', async () => {
    const res = await api().get('/sitemap.xml');
    expect(res.text).toContain(`<loc>${BASE}/venues</loc>`);
    expect(res.text).not.toContain('/login');
  });
});
