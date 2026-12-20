// Generates crawlable SEO landing pages (one per sport, 12 sections each) + sitemap.xml + landing.css.
// Run: npm run build:landing   (run build:pages first; this reuses its header/footer)
// Only states things the app really does. No invented prices, venues, ratings or user counts.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SITE = (process.env.SITE_URL || 'https://YOUR-DOMAIN.com').replace(/\/$/, '');
if (!process.env.SITE_URL) console.warn('\n*** WARNING: SITE_URL is not set. Canonical links and sitemaps will say YOUR-DOMAIN.com. Run like: SITE_URL=https://yourdomain.com npm run build:site ***\n');
const CITY = 'Jaipur';
const AREAS = ['Vaishali Nagar', 'Mansarovar', 'Malviya Nagar', 'C-Scheme'];
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

const SPORTS = [
  { slug: 'football', name: 'Football', noun: 'football turf', players: '10 to 14', fmt: '5-a-side or 7-a-side on artificial turf', tips: ['Book 7-a-side if you have 12 or more, so everyone gets a proper game.', 'Bring turf shoes or flats; studs can be banned on artificial grass.', 'Floodlit slots after sunset are the most popular, so lock them early.'] },
  { slug: 'cricket', name: 'Cricket', noun: 'cricket ground and box cricket arena', players: '12 to 22', fmt: 'box cricket, net practice or a full ground', tips: ['Box cricket suits 6 to 8 a side; nets suit practice sessions.', 'Agree the ball type (tennis or leather) with the venue before you book.', 'Weekend mornings fill first; weekday slots are cheaper off-peak.'] },
  { slug: 'badminton', name: 'Badminton', noun: 'badminton court', players: '2 or 4', fmt: 'singles or doubles on an indoor court', tips: ['A court is for 4 players at once; invite 3 friends or find a partner.', 'Bring your own racquet and shuttles unless the venue lists them.', 'Off-peak weekday hours are the cheapest way to play regularly.'] },
  { slug: 'basketball', name: 'Basketball', noun: 'basketball court', players: '6 to 10', fmt: 'half-court 3x3 or full-court 5x5', tips: ['3x3 needs only 6 players, so a half-court hour splits very cheaply.', 'Check whether the court is indoor or outdoor before you book.', 'Use the squad tool to fill a missing guard or forward.'] },
  { slug: 'tennis', name: 'Tennis', noun: 'tennis court', players: '2 or 4', fmt: 'singles or doubles on a hard or clay court', tips: ['Doubles splits the hour four ways, so the cost per player drops.', 'Ask the venue about the surface; clay and hard courts play differently.', 'Early morning slots avoid the heat.'] },
  { slug: 'volleyball', name: 'Volleyball', noun: 'volleyball court', players: '6 to 12', fmt: 'indoor or sand court, 6 a side', tips: ['A full side is 6 players; invite a squad and split the booking.', 'Check net height and ball availability with the venue.', 'Evening slots are best for outdoor courts.'] },
  { slug: 'table-tennis', name: 'Table Tennis', noun: 'table tennis table', players: '2 to 4', fmt: 'singles or doubles on a tournament table', tips: ['One table, two to four players: a very low cost per head.', 'Bring your own bat if you have one.', 'Quiet weekday hours are easiest to book.'] },
  { slug: 'pickleball', name: 'Pickleball', noun: 'pickleball court', players: '2 or 4', fmt: 'singles or doubles on a small court with paddles', tips: ['Doubles splits the hour four ways, so the cost per player is low.', 'Beginners can enjoy a game on day one; ask the venue if paddles are available.', 'Weekday slots are cheaper off-peak.'] },
  { slug: 'padel', name: 'Padel', noun: 'padel court', players: '4', fmt: 'doubles on an enclosed glass-walled court', tips: ['Padel is nearly always doubles, so invite three friends and split the hour.', 'The ball can bounce off the walls, which keeps rallies long and fun.', 'Ask the venue if rackets are available to rent.'] },
];

const pagesDir = path.join(out, 'about.html');
if (!fs.existsSync(pagesDir)) { console.error('Run npm run build:pages first.'); process.exit(1); }
const about = fs.readFileSync(pagesDir, 'utf8');
const header = about.match(/<header class="site-header">[\s\S]*?<\/header>/)[0];
const footer = about.match(/<footer class="site-footer"[\s\S]*?<\/footer>/)[0];

// landing.css lives in scripts/landing.template.css (logo-themed, v26+). It used to be an inline string that overwrote the themed file on every build.
fs.copyFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'landing.template.css'), path.join(out, 'landing.css'));

const urls = [{ loc: '/', p: '1.0' }];
for (const s of SPORTS) {
  const slug = `${s.slug}-${CITY.toLowerCase()}`;
  const title = `${s.name} in ${CITY}: Book Online & Find Players | FieldIn`;
  const desc = `Book a ${s.noun} in ${CITY} by the hour. Split the cost, find teammates and save with off-peak and flash discounts.`;
  const link = `/venues?sport=${s.slug}`;
  const faq = [
    [`How do I book a ${s.noun} in ${CITY}?`, `Open the live venue list, choose ${s.name.toLowerCase()}, pick a date and an hour, and pay. The slot is held for 10 minutes while you pay, and a booked slot can never be double-booked.`],
    [`How many players do I need?`, `Typically ${s.players} players. ${s.fmt.charAt(0).toUpperCase() + s.fmt.slice(1)}.`],
    ['Can I split the cost with friends?', 'Yes. Choose split payment and every friend gets their own payment link. The booking confirms once everyone has paid, and shares are refunded if the group does not fill in time.'],
    ['How do I find players if I am short?', 'Post a squad request for the positions you need, or browse solo players who have marked themselves available. You can read each player’s athlete resume and trust score first.'],
    ['What discounts are there?', 'Off-peak weekday hours are 20% cheaper. Hours starting within three hours are 25% off as Flash Slots (the bigger of the two applies, they do not stack). Clearing Crack the Grid Sudoku levels gives 1% off every booking, up to 5%.'],
    ['Is payment real?', 'Check the booking page: payment mode is shown at checkout. Refund rules are on the Cancellation and Refunds page.'],
  ];
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'FieldIn', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: `${s.name} in ${CITY}`, item: `${SITE}/${slug}` }] },
    { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ] };
  const card = (h, p) => `<div class="l-card"><h3>${h}</h3><p>${p}</p></div>`;
  const sec = (eye, h, inner) => `<section class="l-sec" aria-label="${esc(h)}"><div class="l-w"><p class="l-eye">${eye}</p><h2>${h}</h2>${inner}</div></section>`;
  const body = [
    /* 1 */ `<section class="l-hero"><div class="l-w"><p class="l-eye" style="color:#52E979">${CITY}</p><h1>${s.name} in ${CITY}, booked in seconds</h1><p>Find a ${s.noun}, split the bill with friends and fill missing spots with verified players. ${s.fmt.charAt(0).toUpperCase() + s.fmt.slice(1)}.</p><div class="l-cta"><a class="btn" href="${link}">See live availability</a><a class="btn ghost" href="/players">Find players</a></div></div></section>`,
    /* 2 */ sec('At a glance', `${s.name} quick facts`, `<div class="l-grid">${card('Players', s.players)}${card('Format', s.fmt)}${card('Slot', 'By the hour, price shown per venue')}${card('Payment', 'Pay in full or split per player')}</div>`),
    /* 3 */ sec('Simple', 'Book in four steps', `<div class="l-grid">${['Choose|Pick ' + s.name.toLowerCase() + ', an area and a date.', 'Hold|The slot is held for 10 minutes while you pay.', 'Invite|Share a WhatsApp link or request players.', 'Play|Show up. Attendance builds your trust score.'].map((x, i) => { const [a, b] = x.split('|'); return `<div class="l-card"><div class="l-n">0${i + 1}</div><h3>${a}</h3><p>${b}</p></div>`; }).join('')}</div>`),
    /* 4 */ sec('Live', `${s.noun.charAt(0).toUpperCase() + s.noun.slice(1)}s near you`, `<p>Availability and prices update live. Open the list to see every approved ${s.name.toLowerCase()} venue and the hours still free.</p><div class="l-cta"><a class="btn" href="${link}">Browse ${s.name.toLowerCase()} venues</a></div>`),
    /* 5 */ sec('Split-pay', 'Split the bill, exactly', `<p>The total is divided with no paise lost: every friend pays their own share through their own link. If the group does not fill in time, paid shares are refunded and the slot is released.</p>`),
    /* 6 */ sec('Two-way matching', 'Short on players? Or looking for a game?', `<div class="l-grid">${card('Captains', 'Post the positions you need and see each applicant’s resume and trust score first.')}${card('Solo players', 'Mark yourself available with your sport and budget, and captains can invite you.')}</div><div class="l-cta"><a class="btn ghost" href="/players">Open player hub</a></div>`),
    /* 7 */ sec('Save money', 'Three ways to pay less', `<div class="l-grid">${card('Off-peak: 20% off', 'Weekday mornings and midday hours are cheaper automatically.')}${card('Flash Slots: 25% off', 'An unbooked hour starting within 3 hours drops in price. It never stacks with off-peak.')}${card('Crack the Grid: up to 5%', 'Each Sudoku level you clear gives 1% off every booking.')}</div>`),
    /* 8 */ sec('Trust', 'Know who you are playing with', `<div class="l-grid">${card('Trust score', 'Built from real attendance, so no-shows show up.')}${card('Athlete resume', 'Games and hours by sport, downloadable as a PDF.')}${card('No double-booking', 'Once an hour is booked, nobody else can take it.')}</div>`),
    /* 9 */ sec('Guide', `${s.name} tips`, `<div class="l-grid">${s.tips.map((t, i) => card('Tip ' + (i + 1), t)).join('')}</div>`),
    /* 10 */ sec('Areas', `${s.name} by area in ${CITY}`, `<div class="l-links">${AREAS.map((a) => `<a href="/${s.slug}-in-${a.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-jaipur">${s.name} in ${a}</a>`).join('')}</div>`),
    /* 11 */ sec('Venue owners', `Own a ${s.noun}?`, `<p>List it for free, review bookings and block maintenance time from your own dashboard. Listings are reviewed before they go live.</p><div class="l-cta"><a class="btn ghost" href="/owner">List your venue</a></div>`),
    /* 12 */ sec('FAQ', 'Questions', faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')),
  ].join('\n');
  const html = `<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><meta name="color-scheme" content="light dark"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#F2F5F1"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#050B14">
<link rel="canonical" href="${SITE}/${slug}"><link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="icon" href="/icons/icon-192.png" sizes="192x192"><link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${SITE}/${slug}"><meta property="og:image" content="${SITE}/og-image.png"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/landing.css"><link rel="stylesheet" href="/design.css">
<script type="application/ld+json">${JSON.stringify(ld)}</script></head>
<body><a class="skip" href="#main">Skip to content</a>${header}
<main id="main" tabindex="-1">
${body}
</main>
${footer}<script type="module" src="/js/fx3d.js"></script><script type="module" src="/js/fx-ui.js"></script><script type="module" src="/js/fx-gl.js"></script><script type="module" src="/js/fx-spot.js"></script><script type="module" src="/js/insight.js"></script></body></html>
`;
  fs.writeFileSync(path.join(out, slug + '.html'), html);
  urls.push({ loc: '/' + slug, p: '0.8' });
}
// sitemap.xml and robots.txt are generated by the server from the database (approved venues included), so no static copies are written.
for (const f of ['sitemap.xml', 'robots.txt']) fs.rmSync(path.join(out, f), { force: true });

// ---------- Social sharing image (1200x630) ----------
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs>
<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#050B14"/><stop offset="0.6" stop-color="#0A2A2E"/><stop offset="1" stop-color="#0B3B45"/></linearGradient>
<linearGradient id="lg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#52E979"/><stop offset="0.55" stop-color="#01D3CD"/><stop offset="1" stop-color="#39AFE3"/></linearGradient></defs>
<rect width="1200" height="630" fill="url(#bg)"/><circle cx="1040" cy="110" r="280" fill="#01D3CD" opacity="0.12"/><circle cx="120" cy="620" r="240" fill="#39AFE3" opacity="0.12"/>
<text x="80" y="260" font-family="Poppins, Arial, Helvetica, sans-serif" font-size="124" font-weight="800" fill="#FFFFFF">Field<tspan fill="url(#lg)">In</tspan></text>
<text x="80" y="352" font-family="Poppins, Arial, Helvetica, sans-serif" font-size="46" font-weight="700" fill="#FFFFFF">Book sports venues. Find players.</text>
<text x="80" y="412" font-family="Poppins, Arial, Helvetica, sans-serif" font-size="46" font-weight="700" fill="url(#lg)">Split the bill.</text>
<text x="80" y="540" font-family="Poppins, Arial, Helvetica, sans-serif" font-size="28" fill="#C9D6DF">Cricket · Football · Badminton · Basketball · Tennis · Volleyball · Table Tennis</text></svg>`;
const ogMark = await sharp(path.join(out, 'logo-mark.png')).resize(250, 250).toBuffer();
await sharp(Buffer.from(og)).composite([{ input: ogMark, left: 880, top: 190 }]).png({ compressionLevel: 9 }).toFile(path.join(out, 'og-image.png'));

// ---------- Home page: pre-rendered content + full SEO head (the app replaces the content once it loads) ----------
const HOME_FAQ = [
  ['Do I need an account?', 'You can browse venues and slots without one. You need a free account to book, so we can send your confirmation and keep your squad together.'],
  ['How does splitting the bill work?', 'Choose split when you book. Every friend gets their own payment link and pays their share. The booking confirms once everyone has paid. If the group does not fill within the hold time, paid shares are refunded and the slot is released.'],
  ['Can two people book the same slot?', 'No. Once an hour is booked, nobody else can book it, even if many people tap at the same second.'],
  ['What discounts are there?', 'Weekday off-peak hours are 20% cheaper. An unbooked hour starting within 3 hours is 25% off (the bigger discount applies; they do not stack). Every Crack the Grid level you clear takes 1% off all your bookings, up to 5%.'],
  ['Can I cancel and get a refund?', 'Yes. Cancel 6 or more hours before the start and, if you paid in full on FieldIn, the money becomes FieldIn credit used on your next booking at any venue. Cancel later and there is no refund, but the money stays as credit at that same venue only, so you can use it when you book there again. A half-payment advance also stays as credit at that venue only. The full rules are on the Cancellation and Refunds page.'],
];
const hsec = (id, eye, h2, inner) => `<section class="l-sec" aria-labelledby="${id}"><div class="l-w"><p class="l-eye">${eye}</p><h2 id="${id}">${h2}</h2>${inner}</div></section>`;
const hcard = (h3, p) => `<div class="l-card"><h3>${h3}</h3><p>${p}</p></div>`;
const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const sportLinksHtml = SPORTS.map((x) => `<a class="l-card" href="/${x.slug}-${CITY.toLowerCase()}" style="text-decoration:none"><h3>${x.name} in ${CITY}</h3><p>${cap1(x.fmt)}.</p></a>`).join('');
const steps = (list) => `<div class="l-grid">${list.map((x, i) => { const [a, b] = x.split('|'); return `<div class="l-card"><div class="l-n">0${i + 1}</div><h3>${a}</h3><p>${b}</p></div>`; }).join('')}</div>`;
const homeBody = [
  `<section class="l-hero"><div class="l-w"><p class="l-eye" style="color:#52E979">${CITY} · Rajasthan · India</p><h1>Book sports venues in ${CITY}. Find players. Split the bill.</h1><p>Want to play this weekend? Pick a turf or court, see which hours are free, pay your share, and get the players you are missing. All on your phone, no calls, no WhatsApp chaos.</p><div class="l-cta"><a class="btn" href="/venues">Find a venue</a><a class="btn ghost" href="/players">Find players</a></div></div></section>`,
  hsec('h-story', 'Sound familiar?', 'Every game starts with the same problems', `<div class="l-grid">${hcard('Which turf is free?', 'You call three places. Nobody picks up, or the hour is already gone. On FieldIn you see free hours live and book in a few taps.')}${hcard('Who will pay?', 'One friend pays, then chases everyone for weeks. On FieldIn every friend pays their own share through their own link.')}${hcard('We are two short!', 'The match is tonight and you need two players. On FieldIn you post what you need and players near you can say yes.')}</div>`),
  hsec('h-facts', 'At a glance', 'Why players choose FieldIn', `<div class="l-grid">${hcard('9 sports', 'Cricket, football, badminton, basketball, tennis, volleyball, table tennis, pickleball and padel.')}${hcard('Pay in full or split', 'Each friend pays their own share through their own link.')}${hcard('No double bookings', 'One hour, one booking. No two bookings for the same hour.')}${hcard('Trust scores', 'See how reliable a player is before you invite them.')}</div>`),
  hsec('h-venues', 'Live availability', `Venues in ${CITY}`, `<p>See free hours, photos, amenities and prices for every approved venue, and book in a few taps.</p><div class="l-cta"><a class="btn" href="/venues">Browse all venues</a></div>`),
  hsec('h-sports', 'Every game', 'Pick your sport', `<div class="l-grid">${sportLinksHtml}</div>`),
  hsec('h-how', 'Simple', 'How FieldIn works', steps(['Choose|Pick a sport, an area and a date, then a free hour.', 'Pay or split|Pay in full, or send each friend their own payment link.', 'Fill your squad|Short of players? Post the positions you need.', 'Play|Show up. Your attendance builds your trust score.'])),
  hsec('h-mm', 'Two-way matching', 'Short of players? Or want a game?', `<div class="l-grid">${hcard('Captains', 'Post the positions you need. See every applicant’s resume and trust score before you say yes.')}${hcard('Solo players', 'Mark yourself available with your sport and budget. Captains can invite you, and you can ask to join open squads.')}${hcard('Chat first', 'Message a player from their profile to agree the details before the game.')}</div><div class="l-cta"><a class="btn ghost" href="/players">Find players</a></div>`),
  hsec('h-split', 'Split-pay', 'Split the bill, to the paisa', `<p>The total is divided between players with nothing lost to rounding. Each friend pays their own share through their own link, so the captain never chases money.</p>`),
  hsec('h-save', 'Save money', 'Three ways to pay less', `<div class="l-grid">${hcard('Off-peak: 20% off', 'Weekday mornings and afternoons cost less.')}${hcard('Flash slots: 25% off', 'An open hour starting within 3 hours drops in price automatically.')}${hcard('Crack the Grid: up to 5%', 'Each Sudoku level you clear takes 1% off every booking.')}</div>`),
  hsec('h-grid', 'Play and save', 'Crack the Grid: solve Sudoku, save up to 5%', `<p>Every Sudoku level you clear takes 1% off all your future bookings, up to 5%. It is applied automatically, with no codes to remember.</p><div class="l-cta"><a class="btn ghost" href="/play">Play Crack the Grid</a></div>`),
  hsec('h-trust', 'Trust', 'Know who you are playing with', `<div class="l-grid">${hcard('Athlete resume', 'Games and hours by sport, downloadable as a PDF.')}${hcard('Attendance and trust score', 'No-shows lower a player’s score, so reliable players stand out.')}${hcard('Leaderboard', 'Climb the rankings by playing, showing up and solving puzzles.')}</div>`),
  hsec('h-comp', 'Compete', 'Tournaments for every level', `<p>Host a tournament or register your team. Capacity is enforced, so a full tournament really is full, and you can find missing players in one tap.</p><div class="l-cta"><a class="btn ghost" href="/tournaments">See tournaments</a></div>`),
  hsec('h-owner', 'For venue owners', 'Own a turf or court?', `<p>List your venue, add photos, tick your amenities and answer common questions from ready-made choices. Approved venues get their own page that Google can find.</p><div class="l-cta"><a class="btn" href="/list-your-venue">Why list on FieldIn</a><a class="btn ghost" href="/owner">Start listing</a></div>`),
  hsec('h-faq', 'FAQ', 'Common questions', HOME_FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')),
].join('\n');
const homeTitle = `Book Sports Venues in ${CITY} & Find Players | FieldIn`;
const homeDesc = `Book cricket, football, badminton, basketball and more in ${CITY} by the hour. Split the cost with friends, find players and save up to 25%.`;
const homeLd = { '@context': 'https://schema.org', '@graph': [
  { '@type': 'Organization', '@id': SITE + '/#org', name: 'FieldIn', url: SITE + '/', logo: SITE + '/icons/icon-512.png', areaServed: `${CITY}, Rajasthan, India` },
  { '@type': 'WebSite', '@id': SITE + '/#site', name: 'FieldIn', url: SITE + '/', inLanguage: 'en-IN', publisher: { '@id': SITE + '/#org' } },
  { '@type': 'FAQPage', mainEntity: HOME_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
] };
const ldScript = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const seoBlock = `<!--seo-->
  <link rel="canonical" href="${SITE}/"><meta name="robots" content="index,follow,max-image-preview:large">
  <meta property="og:type" content="website"><meta property="og:site_name" content="FieldIn"><meta property="og:title" content="${esc(homeTitle)}"><meta property="og:description" content="${esc(homeDesc)}"><meta property="og:url" content="${SITE}/"><meta property="og:image" content="${SITE}/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="FieldIn: book sports venues, find players, split the bill">
  <meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(homeTitle)}"><meta name="twitter:description" content="${esc(homeDesc)}"><meta name="twitter:image" content="${SITE}/og-image.png">
  ${ldScript(homeLd)}
  <!--/seo-->`;
let idx = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
idx = idx.replace(/<html lang="[^"]*">/, '<html lang="en-IN">')
  .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(homeTitle)}</title>`)
  .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${esc(homeDesc)}">`)
  .replace(/<!--seo-->[\s\S]*?<!--\/seo-->\s*/g, '')
  .replace(/^[ \t]*<link rel="canonical"[^>]*>[ \t]*\r?\n/gm, '')
  .replace(/^[ \t]*<meta (?:property="og:|name="twitter:)[^>]*>[ \t]*\r?\n/gm, '')
  .replace(/^[ \t]*<script type="application\/ld\+json">[\s\S]*?<\/script>[ \t]*\r?\n/gm, '')
  .replace(/<link rel="stylesheet" href="\/landing\.css">/g, '')
  .replace(/<link rel="stylesheet" href="\/(landing|design)\.css">/g, '') // so a second run never adds them twice
  .replace('<link rel="stylesheet" href="/styles.css">', () => `${seoBlock}\n  <link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/landing.css"><link rel="stylesheet" href="/design.css">`)
  .replace(/<main id="main" tabindex="-1">[\s\S]*?<\/main>/, () => `<main id="main" tabindex="-1"><!--home-static-->\n${homeBody}\n<!--/home-static--></main>`);
fs.writeFileSync(path.join(out, 'index.html'), idx);

// ---------- Venue-owner landing page ----------
{
  const faq = [
    ['Do I need an account?', 'Yes. Create a free FieldIn account, then choose List your venue and fill in your venue’s details.'],
    ['Which sports can I list?', 'Cricket, football, badminton, basketball, tennis, volleyball and table tennis.'],
    ['How many photos can I add?', 'Up to 8 photos per venue, in JPEG, PNG or WebP, up to 5 MB each. The first photo is your cover photo, and you can change it any time.'],
    ['Do I have to type my amenities and FAQs?', 'No. Tick the amenities you offer and choose from ready-made questions with ready-made answers. If nothing fits, you can write your own.'],
    ['When does my venue go live?', 'Every listing is reviewed before it appears. Once approved it shows in FieldIn search and gets its own page that search engines can read.'],
    ['How do players book?', 'Players pick a free hour on your live calendar and pay through FieldIn, either in full or split between friends.'],
  ];
  const ld2 = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'FieldIn', item: SITE + '/' }, { '@type': 'ListItem', position: 2, name: 'List your venue', item: SITE + '/list-your-venue' }] },
    { '@type': 'FAQPage', mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ] };
  const t = 'List Your Sports Venue Online | FieldIn';
  const d = `List your turf, court or ground on FieldIn. Add photos, tick amenities, set your price, and let players in ${CITY} book online.`;
  const b = [
    `<section class="l-hero"><div class="l-w"><p class="l-eye" style="color:#52E979">For venue owners</p><h1>List your sports venue on FieldIn</h1><p>Fill your empty hours. Players in ${CITY} see your free slots, book and pay online. You get fewer phone calls and more bookings. Setting up takes a few minutes.</p><div class="l-cta"><a class="btn" href="/owner">Start listing</a><a class="btn ghost" href="#how">See how it works</a></div></div></section>`,
    hsec('o-why', 'Benefits', 'Why venue owners list with us', `<div class="l-grid">${hcard('Be found', 'Approved venues appear in FieldIn search and get their own page that Google can read.')}${hcard('Fewer phone calls', 'Players see free hours and prices live and book without calling.')}${hcard('Fill empty hours', 'Unbooked hours starting soon drop in price automatically, so quiet slots get used.')}${hcard('Reliable players', 'Trust scores and attendance records help players show up.')}</div>`),
    `<section class="l-sec" id="how" aria-labelledby="o-how"><div class="l-w"><p class="l-eye">Simple</p><h2 id="o-how">How it works</h2>${steps(['Create an account|It is free and takes a minute. Confirm your email.', 'Add your venue|Name, address, sports, opening hours and hourly price.', 'Add photos and details|Upload up to 8 photos, tick amenities, choose FAQ answers.', 'Get approved|We review every listing. Then players can book.'])}</div></section>`,
    hsec('o-photos', 'Photos', 'Show your venue at its best', `<p>Upload up to 8 photos and choose your cover photo. We resize every image, remove hidden location data and keep your pictures fast to load.</p>`),
    hsec('o-amen', 'Amenities', 'Tick what you offer', `<p>Choose from floodlights, parking, washrooms, changing rooms, drinking water, a cafe, first-aid, CCTV, power backup, Wi-Fi and more. Missing something? Add your own.</p>`),
    hsec('o-faq1', 'Answers ready', 'Common questions, answered in a tap', `<p>Players ask about parking, equipment, footwear, floodlights, spectators and weather. Pick the questions that apply and choose from ready-made answers, or write your own.</p>`),
    hsec('o-control', 'Control', 'You stay in control', `<div class="l-grid">${hcard('Your price', 'Set your hourly rate and opening hours.')}${hcard('Your calendar', 'See bookings and block time for maintenance.')}${hcard('Your listing', 'Update photos, amenities and questions whenever you like.')}</div>`),
    hsec('o-flash', 'Fill the calendar', 'Flash slots and off-peak pricing', `<p>Hours that start within 3 hours get 25% off, and weekday off-peak hours get 20% off, automatically. Players get a deal, and your empty slots get used.</p>`),
    hsec('o-split', 'Split-pay', 'Groups book easily', `<p>Captains can split the cost, and each friend pays their own share. That means fewer cancelled bookings and fewer arguments about money.</p>`),
    hsec('o-review', 'Quality', 'Every listing is reviewed', `<p>We check each venue before it goes live, so players can trust what they see.</p>`),
    hsec('o-need', 'Before you start', 'What you need', `<ul><li>Your venue name and full address</li><li>The sports you offer</li><li>Opening and closing hours</li><li>Your price per hour</li><li>A few clear photos</li></ul>`),
    hsec('o-faq', 'FAQ', 'Questions from venue owners', faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')),
    `<section class="l-sec"><div class="l-w"><h2>Ready to list your venue?</h2><div class="l-cta"><a class="btn" href="/owner">Start listing</a></div></div></section>`,
  ].join('\n');
  const url = SITE + '/list-your-venue';
  fs.writeFileSync(path.join(out, 'list-your-venue.html'), `<!doctype html>
<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t)}</title><meta name="description" content="${esc(d)}"><meta name="color-scheme" content="light dark"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#F2F5F1"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#050B14">
<link rel="canonical" href="${url}"><meta name="robots" content="index,follow,max-image-preview:large"><link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="icon" href="/icons/icon-192.png" sizes="192x192"><link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(d)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og-image.png"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/landing.css"><link rel="stylesheet" href="/design.css">
${ldScript(ld2)}</head>
<body><a class="skip" href="#main">Skip to content</a>${header}
<main id="main" tabindex="-1">
${b}
</main>
${footer}<script type="module" src="/js/fx3d.js"></script><script type="module" src="/js/fx-ui.js"></script><script type="module" src="/js/fx-gl.js"></script><script type="module" src="/js/fx-spot.js"></script><script type="module" src="/js/insight.js"></script></body></html>
`);
}
console.log(`built ${SPORTS.length} sport pages + home page + owner page + og-image`);
