import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { pool } from '../config/db.js';
import { esc, venuePath } from '../routes/seo.js';

/**
 * Real URLs for the web app (/venues, /login, /book/:id ...).
 *
 * The browser app draws every page itself, so the server's job here is only to send the same app shell for each of these
 * addresses with the right <title>, description, canonical link and robots rule in the first byte of HTML:
 *  - public pages Google should list (/venues, /tournaments ...) say "index" and carry a plain-HTML list of links, so a crawler
 *    sees real content and real links even before any JavaScript runs (the app replaces it as soon as it starts);
 *  - private or personal pages (login, my games, a payment link, a booking) say "noindex" and are also sent with an
 *    X-Robots-Tag header, so they never appear in search results.
 */
export interface SpaMeta { title: string; description: string; index: boolean; h1?: string; intro?: string }

const PUBLIC: Record<string, SpaMeta> = {
  '/venues': { index: true, title: 'Book Turfs & Sports Courts in Jaipur by the Hour | FieldIn', description: 'Browse every approved sports venue in Jaipur: football turf, box cricket, badminton, pickleball, padel and more. See free hours and prices, then book and split the cost.', h1: 'Book sports venues in Jaipur', intro: 'Every venue below is reviewed before it goes live. Pick one to see free hours, photos, amenities and the price per hour.' },
  '/tournaments': { index: true, title: 'Sports Tournaments in Jaipur: Register Your Team | FieldIn', description: 'Find and join local tournaments in Jaipur or host your own. Capacity is enforced, so a full tournament really is full.', h1: 'Tournaments in Jaipur', intro: 'Register your team, or host a tournament at a venue near you.' },
  '/clubs': { index: true, title: 'Sports Clubs and Societies in Jaipur: Join or Start One | FieldIn', description: 'Find a sports club or society in Jaipur for cricket, football, badminton and more, or start one for your colony, college or office.', h1: 'Clubs and societies in Jaipur', intro: 'Join a regular group for your sport, or start your own.' },
  '/leagues': { index: true, title: 'Sports Leagues in Jaipur: Join a Season, Live Points Table | FieldIn', description: 'Join or host a seasonal sports league in Jaipur. Every team plays every other team, with fixtures, results and a live points table.', h1: 'Leagues in Jaipur', intro: 'Register your team for a full season, or host a league of your own.' },
  '/leaderboard': { index: true, title: 'Jaipur Sports Leaderboard: Top Players by Trust Score | FieldIn', description: 'See the most reliable and most active players in Jaipur, ranked by trust score, attendance and streaks.', h1: 'Jaipur leaderboard', intro: 'Players are ranked by trust, activity and streaks.' },
  '/play': { index: true, title: 'Crack the Grid: Solve Sudoku, Save Up to 5% on Bookings | FieldIn', description: 'Clear Sudoku levels to earn 1% off every future booking, up to 5%. Applied automatically, no codes to remember.', h1: 'Crack the Grid: solve Sudoku, save up to 5%', intro: 'Every level you clear takes 1% off all your future bookings, up to 5%.' },
  '/assistant': { index: true, title: 'AI Sports Planner for Jaipur: Best Slot, Price and Weather | FieldIn', description: 'Tell the FieldIn AI what you want to play, in English, Hindi or Hinglish. It checks live free slots, prices and weather, and plans your game or your whole week.', h1: 'AI game planner for Jaipur', intro: 'Describe the sport, area, time and budget and get the best free slot with the cost per person.' },
  '/pickup': { index: true, title: 'Open Games Near You in Jaipur: Join a Pickup Game | FieldIn', description: 'Short of a game? Join an open pickup match in Jaipur or post your own and fill the spots.', h1: 'Open games in Jaipur', intro: 'Join a game that needs players, or post one of your own.' },
};
const PRIVATE_TITLES: Record<string, string> = {
  '/players': 'Find players | FieldIn', '/games': 'My games | FieldIn', '/rewards': 'Rewards & coins | FieldIn', '/chats': 'Messages | FieldIn', '/sos': 'SOS | FieldIn', '/profile': 'My profile | FieldIn',
  '/dashboard': 'Owner dashboard | FieldIn', '/owner': 'List your venue | FieldIn', '/admin': 'Admin | FieldIn', '/login': 'Log in | FieldIn', '/register': 'Create your account | FieldIn',
  '/forgot-password': 'Forgot password | FieldIn', '/reset-password': 'Set a new password | FieldIn', '/verify-email': 'Confirm your email | FieldIn',
};
const PRIVATE_DYNAMIC: [RegExp, string][] = [
  [/^\/book\/[\w-]+$/, 'Book a slot | FieldIn'], [/^\/booking\/[\w-]+$/, 'Your booking | FieldIn'], [/^\/pay\/\w+$/, 'Pay your share | FieldIn'],
  [/^\/squad\/[\w-]+$/, 'Squad | FieldIn'], [/^\/player\/[\w-]+$/, 'Player resume | FieldIn'], [/^\/chat\/[\w-]+$/, 'Chat | FieldIn'], [/^\/pickup\/[\w-]+$/, 'Open game | FieldIn'], [/^\/club\/[\w-]+$/, 'Club | FieldIn'], [/^\/league\/[\w-]+$/, 'League | FieldIn'],
];
const PRIVATE_DESC = 'FieldIn: book sports venues in Jaipur, split the bill and find players.';

export const PUBLIC_APP_PATHS = Object.keys(PUBLIC);
const normalise = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p) || '/';

export function matchSpa(rawPath: string): { path: string; meta: SpaMeta } | null {
  const path = normalise(rawPath);
  if (PUBLIC[path]) return { path, meta: PUBLIC[path] };
  if (PRIVATE_TITLES[path]) return { path, meta: { title: PRIVATE_TITLES[path], description: PRIVATE_DESC, index: false } };
  for (const [re, title] of PRIVATE_DYNAMIC) if (re.test(path)) return { path, meta: { title, description: PRIVATE_DESC, index: false } };
  return null;
}

/** Plain, crawlable content for the public pages. Database text is escaped. */
async function bodyFor(path: string, meta: SpaMeta): Promise<string> {
  if (!meta.index) return '';
  let list = '';
  if (path === '/venues') {
    const rows = (await pool.query(`SELECT id, name, area, city FROM venues WHERE status = 'APPROVED' ORDER BY created_at DESC LIMIT 300`)).rows;
    if (rows.length) list = `<ul class="l-links">${rows.map((v) => `<li><a href="${esc(venuePath(v.name, v.id))}">${esc(v.name)}, ${esc(v.area)}, ${esc(v.city)}</a></li>`).join('')}</ul>`;
    list += '<p>Looking for one sport? <a href="/football-jaipur">Football</a>, <a href="/cricket-jaipur">cricket</a>, <a href="/badminton-jaipur">badminton</a>, <a href="/pickleball-jaipur">pickleball</a>, <a href="/padel-jaipur">padel</a>, <a href="/tennis-jaipur">tennis</a>, <a href="/basketball-jaipur">basketball</a>, <a href="/volleyball-jaipur">volleyball</a> and <a href="/table-tennis-jaipur">table tennis</a> in Jaipur.</p>';
  }
  return `<section class="l-sec"><div class="l-w"><h1>${esc(meta.h1 ?? meta.title)}</h1><p>${esc(meta.intro ?? meta.description)}</p>${list}</div></section>`;
}

const tag = (re: RegExp, to: string) => (html: string) => html.replace(re, to);
export function renderSpaHtml(indexHtml: string, path: string, meta: SpaMeta, base: string, body: string): string {
  const url = esc(base + (path === '/' ? '/' : path));
  const t = esc(meta.title); const d = esc(meta.description);
  const steps = [
    tag(/<title>[\s\S]*?<\/title>/, `<title>${t}</title>`),
    tag(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${d}">`),
    tag(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`),
    tag(/<meta name="robots" content="[^"]*">/, `<meta name="robots" content="${meta.index ? 'index,follow,max-image-preview:large' : 'noindex,nofollow'}">`),
    tag(/<meta property="og:title" content="[^"]*">/g, `<meta property="og:title" content="${t}">`),
    tag(/<meta property="og:description" content="[^"]*">/g, `<meta property="og:description" content="${d}">`),
    tag(/<meta property="og:url" content="[^"]*">/g, `<meta property="og:url" content="${url}">`),
    tag(/<meta name="twitter:title" content="[^"]*">/g, `<meta name="twitter:title" content="${t}">`),
    tag(/<meta name="twitter:description" content="[^"]*">/g, `<meta name="twitter:description" content="${d}">`),
    tag(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/g, ''),                 // the home page's structured data belongs to the home page only
    tag(/<!--home-static-->[\s\S]*?<!--\/home-static-->/, `<!--home-static-->${body}<!--/home-static-->`),
  ];
  return steps.reduce((h, f) => f(h), indexHtml);
}

/** Sends the app shell for every app address. Mounted after the static files, so real files always win. */
export function spaFallback(getIndex: () => string | null, base: string): RequestHandler {
  const root = base.replace(/\/$/, '');
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const m = matchSpa(req.path); const html = m && getIndex();
    if (!m || !html) return next();
    if (req.path.length > 1 && req.path.endsWith('/')) { const q = req.url.slice(req.path.length); res.redirect(301, m.path + q); return; } // one address per page
    bodyFor(m.path, m.meta).then((body) => {
      res.set('Cache-Control', m.meta.index ? 'public, max-age=0, s-maxage=300, must-revalidate' : 'no-store');
      if (!m.meta.index) res.set('X-Robots-Tag', 'noindex, nofollow');
      res.type('html').send(renderSpaHtml(html, m.path, m.meta, root, body));
    }).catch(next);
  };
}
