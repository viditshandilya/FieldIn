// Builds /blog and /blog-<slug> pages + sitemap-blog.xml. Run after build:pages: npm run build:blog
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { POSTS as BASE } from './blog-data.mjs';
import { MORE, FAQ } from './blog-data-more.mjs';
import { LONG as L1 } from './blog-long.mjs';
import { LONG2 } from './blog-long2.mjs';
import { LONG3 } from './blog-long3.mjs';
import { LONG4 } from './blog-long4.mjs';
const LONG = { ...L1, ...LONG2, ...LONG3, ...LONG4 };
import { makeImages } from './blog-images.mjs';
const POSTS = [...BASE, ...MORE].map((p) => (LONG[p.slug] ? { ...p, body: LONG[p.slug] } : p));
const SITE = (process.env.SITE_URL || 'https://YOUR-DOMAIN.com').replace(/\/$/, '');
if (!process.env.SITE_URL) console.warn('\n*** WARNING: SITE_URL is not set. Canonical links and sitemaps will say YOUR-DOMAIN.com. Run like: SITE_URL=https://yourdomain.com npm run build:site ***\n');
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const hasPng = await makeImages(POSTS, path.join(out, 'blog-img'));
const about = fs.readFileSync(path.join(out, 'about.html'), 'utf8');
const header = about.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
const footer = about.match(/<footer class="site-footer"[\s\S]*?<\/footer>/)[0];
const page = (file, title, desc, url, body, ldIn, img = `${SITE}/og-image.png`) => fs.writeFileSync(path.join(out, file), `<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="color-scheme" content="light dark"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#F2F5F1"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#050B14">
<link rel="canonical" href="${url}"><meta name="robots" content="index,follow,max-image-preview:large"><link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/landing.css"><link rel="stylesheet" href="/design.css">
<script type="application/ld+json">${JSON.stringify(ldIn).replace(/</g, '\\u003c')}</script></head>
<body><a class="skip" href="#main">Skip to content</a>${header}
<main id="main" tabindex="-1">${body}</main>
${footer}</body></html>
`);
const cta = '<section class="l-sec"><div class="l-w"><h2>Ready to play?</h2><p>Book a venue, split the bill and find players on FieldIn.</p><div class="l-cta"><a class="btn" href="/venues">Browse venues</a></div></div></section>';
const NAME = { football: 'Football', cricket: 'Cricket', badminton: 'Badminton', pickleball: 'Pickleball', padel: 'Padel', basketball: 'Basketball', volleyball: 'Volleyball', 'table-tennis': 'Table Tennis', tennis: 'Tennis' };
const searches = (sp) => { const n = NAME[sp]; const l = n.toLowerCase(); const t = sp === 'badminton' || sp === 'table-tennis' || sp === 'tennis' || sp === 'padel' || sp === 'pickleball' || sp === 'volleyball' || sp === 'basketball' ? 'court' : 'turf'; return [`${l} ${t} in Jaipur`, `book ${l} ${t} online Jaipur`, `${l} ${t} near me`, `${l} ${t} booking price Jaipur`, `${l} players in Jaipur`, `${l} ${t} for weekend in Jaipur`]; };
const seoBox = (p) => { if (!p.sport || !NAME[p.sport]) return ''; return `<section class="l-sec"><div class="l-w"><h2>${NAME[p.sport]} in Jaipur: more on FieldIn</h2><p>See live ${NAME[p.sport].toLowerCase()} venues and free hours on our <a href="/${p.sport}-jaipur">${NAME[p.sport]} in Jaipur page</a>, or <a href="/venues">browse all venues</a>.</p><p>Related searches: ${searches(p.sport).map(esc).join(' · ')}.</p></div></section>`; };
for (const p of POSTS) {
  const url = `${SITE}/blog-${p.slug}`;
  const at = POSTS.indexOf(p); const pick = [...(p.rel || []).map((sl) => POSTS.find((x) => x.slug === sl)), ...POSTS.filter((x) => x.sport && x.sport === p.sport), ...POSTS.slice(at + 1), ...POSTS].filter((x, i, a) => x && x !== p && a.indexOf(x) === i).slice(0, p.rel ? p.rel.length : 4); const related = pick.map((x) => `<a class="l-card" href="/blog-${x.slug}" style="text-decoration:none"><h3>${esc(x.title)}</h3></a>`).join('');
  const body = `<section class="l-hero"><div class="l-w"><p class="l-eye" style="color:#52E979"><a href="/blog" style="color:inherit">FieldIn Blog</a></p><h1>${esc(p.title)}</h1><p>${esc(p.desc)}</p></div></section>
<section class="l-sec"><div class="l-w"><img src="/blog-img/${p.slug}.svg" alt="${esc(p.title)}" width="1200" height="630" decoding="async" style="width:100%;height:auto;border-radius:16px" fetchpriority="high"></div></section>
<section class="l-sec"><div class="l-w">${p.body.map(([h, t]) => `<h2>${esc(h)}</h2><p>${esc(t)}</p>`).join('')}${(FAQ[p.slug] || []).length ? '<h2>Quick answers</h2>' + FAQ[p.slug].map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('') : ''}</div></section>${seoBox(p)}${cta}
<section class="l-sec"><div class="l-w"><h2>Read next</h2><div class="l-grid">${related}</div></div></section>`;
  const tt = p.sport && !/jaipur/i.test(p.title) && (p.title + ' in Jaipur | FieldIn').length <= 62 ? `${p.title} in Jaipur` : p.title;
  const faq = FAQ[p.slug] || [];
  const crumbs = { '@type': 'BreadcrumbList', itemListElement: [['FieldIn', SITE + '/'], ['Blog', SITE + '/blog'], [p.title, url]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) };
  const faqLd = faq.length ? { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) } : null;
  const art = { '@context': 'https://schema.org', '@type': 'Article', headline: p.title, description: p.desc, inLanguage: 'en-IN', mainEntityOfPage: url, ...(p.date ? { datePublished: p.date, dateModified: p.date } : {}), publisher: { '@type': 'Organization', name: 'FieldIn' }, image: hasPng ? `${SITE}/blog-img/${p.slug}.png` : undefined };
  page(`blog-${p.slug}.html`, `${tt} | FieldIn`, p.desc, url, body, { '@context': 'https://schema.org', '@graph': [{ ...art, '@context': undefined }, crumbs, ...(faqLd ? [faqLd] : [])] }, hasPng ? `${SITE}/blog-img/${p.slug}.png` : undefined);
}
const list = POSTS.map((p) => `<a class="l-card" href="/blog-${p.slug}" style="text-decoration:none"><img src="/blog-img/${p.slug}.svg" alt="" width="1200" height="630" loading="lazy" decoding="async" style="width:100%;height:auto;border-radius:12px;margin-bottom:10px"><h3>${esc(p.title)}</h3><p>${esc(p.desc)}</p></a>`).join('');
page('blog.html', 'FieldIn Blog: Sports, Turf Booking and Team Tips in Jaipur', 'Simple guides on booking turfs, splitting costs, finding players and playing better in Jaipur.', `${SITE}/blog`,
  `<section class="l-hero"><div class="l-w"><p class="l-eye" style="color:#52E979">FieldIn Blog</p><h1>Simple guides for players and venue owners</h1><p>Short, clear answers about booking turfs, splitting costs and finding players.</p></div></section><section class="l-sec"><div class="l-w"><div class="l-grid">${list}</div></div></section>`,
  { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'FieldIn Blog', url: `${SITE}/blog` });
fs.writeFileSync(path.join(out, 'sitemap-blog.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE}/blog</loc><priority>0.7</priority></url>\n${POSTS.map((p) => `  <url><loc>${SITE}/blog-${p.slug}</loc><lastmod>${p.date || '2026-12-01'}</lastmod><priority>0.6</priority></url>`).join('\n')}\n</urlset>\n`);
console.log(`built blog index + ${POSTS.length} posts`);
