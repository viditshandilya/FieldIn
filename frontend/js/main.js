import './fx3d.js';
import './fx-ui.js';
import './fx-gl.js';
import './fx-spot.js';
import './insight.js';
import { available, getLang, setLang, LANG_NAMES, langChosenByUser } from './i18n.js';
import { chooseLang, h, api, state, restoreSession, clearSession, toast, spinner, empty, istToday } from './core.js';
import * as B from './pages-booking.js';
import * as S from './pages-social.js';
import * as G from './pages-play.js';
import * as T from './pages-tournaments.js';
import { verifyBanner, verifyEmail } from './pages-verify.js';
import * as K from './pages-chat.js';
import * as O from './pages-pickup.js';

// close the "More" menu when the person clicks anywhere else
document.addEventListener('click', (e) => document.querySelectorAll('.more-menu.open').forEach((m) => { if (!m.contains(e.target)) { m.classList.remove('open'); m.querySelector('.more-btn')?.setAttribute('aria-expanded', 'false'); } }));

const routes = [
  [/^\/$/, B.home], [/^\/venues$/, B.venues], [/^\/venue\/([\w-]+)$/, B.venueDetail, ['id']], [/^\/booking\/([\w-]+)$/, B.bookingPage, ['id']],
  [/^\/pay\/(\w+)$/, B.payPage, ['token']], [/^\/owner$/, B.owner],
  [/^\/login$/, S.login], [/^\/register$/, S.register], [/^\/forgot-password$/, S.forgotPassword], [/^\/reset-password$/, S.resetPassword], [/^\/players$/, S.players], [/^\/squad\/([\w-]+)$/, S.squadPage, ['id']],
  [/^\/player\/([\w-]+)$/, S.playerPage, ['id']], [/^\/profile$/, S.profile], [/^\/games$/, S.games], [/^\/leaderboard$/, S.leaderboard],
  [/^\/rewards$/, S.rewards], [/^\/tournaments$/, T.tournaments], [/^\/verify-email$/, verifyEmail], [/^\/chats$/, K.chats], [/^\/chat\/([\w-]+)$/, K.chatPage, ['id']], [/^\/play$/, G.play], [/^\/pickup$/, O.pickup], [/^\/pickup\/([\w-]+)$/, O.pickupDetail, ['id']], [/^\/admin$/, S.admin],
];
const NAV = [['/venues', 'Venues'], ['/players', 'Players'], ['/tournaments', 'Tournaments'], ['/games', 'Games'], ['/play', 'Play & Save'], ['/leaderboard', 'Leaderboard'], ['/rewards', 'Rewards']];
const main = document.getElementById('main');
const TITLES = { '/': 'FieldIn: One Game. Unlimited Connections.', '/venues': 'Book turfs & courts in Jaipur | FieldIn', '/players': 'Find players to join your game | FieldIn',
  '/games': 'My games | FieldIn', '/play': 'Crack the Grid: play Sudoku, save up to 5% | FieldIn', '/leaderboard': 'Leaderboard | FieldIn', '/pickup': 'Open games near you | FieldIn', '/rewards': 'Rewards & coins | FieldIn',
  '/login': 'Log in | FieldIn', '/register': 'Create your account | FieldIn', '/owner': 'List your venue | FieldIn', '/profile': 'My profile | FieldIn', '/admin': 'Admin | FieldIn',
  '/tournaments': 'Tournaments in Jaipur | FieldIn', '/chats': 'Messages | FieldIn', '/forgot-password': 'Forgot password | FieldIn', '/reset-password': 'Set a new password | FieldIn', '/verify-email': 'Confirm your email | FieldIn' };
const titleFor = (path) => TITLES[path] || (path.startsWith('/venue/') ? 'Venue details | FieldIn' : path.startsWith('/booking/') ? 'Your booking | FieldIn' : path.startsWith('/pay/') ? 'Pay your share | FieldIn' : path.startsWith('/pickup/') ? 'Open game | FieldIn' : path.startsWith('/squad/') ? 'Squad | FieldIn' : path.startsWith('/player/') ? 'Player resume | FieldIn' : path.startsWith('/chat/') ? 'Chat | FieldIn' : TITLES['/']);

// Bottom tab bar for phones: the five places people use most, always one thumb-tap away.
function renderTabbar(path) {
  let bar = document.getElementById('tabbar');
  if (!bar) { bar = h('nav', { id: 'tabbar', class: 'tabbar', 'aria-label': 'Quick navigation' }); document.body.append(bar); }
  const tabs = [['/', '🏠', 'Home'], ['/venues', '🏟️', 'Venues'], ['/players', '👥', 'Players'], [state.user ? '/games' : '/play', state.user ? '📅' : '🧩', state.user ? 'My games' : 'Play & Save'], [state.user ? '/profile' : '/login', '👤', state.user ? 'Profile' : 'Log in']];
  const on = (t) => (t === '/' ? (path === '/' || path === '') : path === t || path.startsWith(t + '/'));
  bar.replaceChildren(...tabs.map(([t, icon, label]) => h('a', { href: '#' + t, class: on(t) ? 'on' : '', 'aria-current': on(t) ? 'page' : null }, h('span', { 'aria-hidden': 'true' }, icon), h('b', null, label))));
}

function renderHeader(path) {
  const primary = [['/venues', 'Venues'], ['/players', 'Players'], ['/tournaments', 'Tournaments'], ['/games', 'Games'], ['/play', 'Play & Save']];
  if (state.user) primary.splice(4, 0, ['/chats', 'Messages']);
  const secondary = [['/pickup', 'Open games'], ['/leaderboard', 'Leaderboard'], ['/rewards', 'Rewards']];
  secondary.push(state.user && ['VENUE_OWNER', 'ADMIN'].includes(state.user.role) ? ['/owner', 'My venues'] : ['/owner', 'List venue']);
  if (state.user?.role === 'ADMIN') secondary.push(['/admin', 'Admin']);
  const link = ([p, l]) => h('a', { href: '#' + p, class: path === p ? 'active' : '', 'aria-current': path === p ? 'page' : false }, l, p === '/chats' && state.chatUnread > 0 && h('span', { class: 'badge-dot static', 'aria-label': `${state.chatUnread} unread messages` }, state.chatUnread > 9 ? '9+' : state.chatUnread));
  const makeLangPick = () => h('select', { class: 'lang-pick', 'aria-label': 'Language', onchange: (e) => chooseLang(e.target.value) }, available().map((c) => h('option', { value: c, selected: c === getLang() }, LANG_NAMES[c])));
  const logout = async () => { try { await api('/auth/logout', { method: 'POST', body: { refreshToken: localStorage.getItem('fieldin_rt') || 'x'.repeat(24) } }); } catch {} clearSession(); renderHeader(path); location.hash = '/'; toast('Logged out'); };
  const more = h('div', { class: 'more-menu' },
    h('button', { class: 'more-btn', type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', onclick: (e) => { const m = e.currentTarget.parentElement; const o = m.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', String(o)); } }, 'More ▾'),
    h('div', { class: 'more-pop' }, secondary.map(link)));
  // On small phones the profile / language / log-out controls live inside the menu so the top bar never overflows.
  const extras = h('div', { class: 'only-xs nav-extras' }, makeLangPick(), state.user ? [link(['/profile', 'My profile']), h('button', { class: 'btn outline sm', type: 'button', onclick: logout }, 'Log out')] : [link(['/login', 'Log in'])]);
  const navEl = h('nav', { class: 'nav-links', id: 'navlinks', 'aria-label': 'Main' }, primary.map(link), more, extras);
  const bell = state.user && h('button', { class: 'icon-btn', 'aria-label': `Notifications${state.unread ? ` (${state.unread} unread)` : ''}`, onclick: toggleNotifs }, '🔔', state.unread > 0 && h('span', { class: 'badge-dot' }, state.unread > 9 ? '9+' : state.unread));
  const langPick = makeLangPick(); langPick.classList.add('hide-xs');
  const right = h('div', { class: 'nav-right' }, langPick, h('button', { class: 'icon-btn theme-btn', type: 'button', 'data-theme-toggle': '', 'aria-label': 'Toggle light or dark theme' }), bell,
    state.user ? [h('a', { class: 'btn ghost sm hide-xs', href: '#/profile' }, state.user.fullName.split(' ')[0]), h('button', { class: 'btn outline sm hide-xs', onclick: logout }, 'Log out')]
      : [h('a', { class: 'btn ghost sm hide-xs', href: '#/login' }, 'Log in'), h('a', { class: 'btn sm', href: '#/register' }, 'Sign up')],
    h('button', { class: 'icon-btn menu-btn', 'aria-label': 'Menu', 'aria-controls': 'navlinks', onclick: () => document.getElementById('navlinks').classList.toggle('open') }, '☰'));
  document.getElementById('header').replaceChildren(h('div', { class: 'nav' }, h('a', { class: 'brand', href: '#/', 'aria-label': 'FieldIn home' }, h('span', { class: 'logo-mark' }), h('span', null, h('span', { class: 'b1' }, 'Field'), h('span', { class: 'b2' }, 'In'))), navEl, right));
  renderTabbar(path);
  const vb = verifyBanner(); if (vb) document.getElementById('header').append(vb);
}

async function toggleNotifs() {
  const old = document.getElementById('notif'); if (old) return old.remove();
  const panel = h('div', { class: 'panel', id: 'notif', role: 'dialog', 'aria-label': 'Notifications' }, h('div', { class: 'item muted' }, 'Loading…'));
  document.getElementById('header').append(panel);
  try {
    const d = await api('/notifications');
    panel.replaceChildren(...(d.notifications.length ? d.notifications.map((n) => h('div', { class: 'item' + (n.read ? '' : ' unread') }, h('b', null, n.title), n.body && h('span', { class: 'small muted' }, n.body))) : [h('div', { class: 'item muted' }, 'No notifications yet.')]));
    if (d.unread) { await api('/notifications/read', { method: 'POST', body: {} }); state.unread = 0; setTimeout(() => renderHeader(currentPath()), 0); }
  } catch (e) { panel.replaceChildren(h('div', { class: 'item' }, e.message)); }
}

const currentPath = () => (location.hash.slice(1).split('?')[0] || '/');

// Every page should have exactly one level-1 heading. Pages render asynchronously, so tidy up after each render:
// if none exists, the first heading becomes the page title for assistive tech; extra ones become level 2.
let hfix; const fixHeadings = () => {
  const hs = [...main.querySelectorAll('h1,h2,h3,[aria-level]')].filter((e) => /^H[1-3]$/.test(e.tagName));
  if (!hs.length) return;
  const ones = hs.filter((e) => e.tagName === 'H1' || e.getAttribute('aria-level') === '1');
  if (!ones.length) hs[0].setAttribute('aria-level', '1');
  else ones.slice(1).forEach((e) => e.setAttribute('aria-level', '2'));
};
new MutationObserver(() => { clearTimeout(hfix); hfix = setTimeout(fixHeadings, 60); }).observe(main, { childList: true, subtree: true });

async function route() {
  const [pathRaw, qs] = (location.hash.slice(1) || '/').split('?'); const path = pathRaw || '/'; const query = new URLSearchParams(qs || '');
  document.getElementById('notif')?.remove();
  for (const [re, fn, names] of routes) {
    const m = path.match(re); if (!m) continue;
    const params = Object.fromEntries((names || []).map((n, i) => [n, m[i + 1]]));
    renderHeader(path); window.scrollTo(0, 0);
    try { await fn(main, params, query, () => { renderHeader(path); pollUnread(); }); } catch (e) { main.replaceChildren(h('div', { class: 'alert err' }, e.message)); }
    document.title = titleFor(path); main.focus({ preventScroll: true }); return;
  }
  renderHeader(path); main.replaceChildren(empty('Page not found', 'That page does not exist.', h('a', { class: 'btn sm', href: '#/' }, 'Go home')));
}

async function pollUnread() {
  if (!state.user) { state.unread = 0; state.chatUnread = 0; return; }
  try {
    const d = await api('/notifications'); // one request carries both the notification and the chat counts
    if (d.unread !== state.unread || d.chatUnread !== state.chatUnread) { state.unread = d.unread; state.chatUnread = d.chatUnread; renderHeader(currentPath()); }
  } catch {}
}

window.addEventListener('fieldin:chat-read', () => pollUnread());
async function boot() {
  main.replaceChildren(spinner());
  // While payments are simulated, say so plainly so nobody believes real money moved.
  if (!document.querySelector('.demo-banner')) fetch('/api/config').then((r) => r.json()).then((c) => {
    if (c.paymentsSimulated) document.body.prepend(h('div', { class: 'demo-banner', role: 'status' }, 'Demo mode: payments are simulated, no real money is charged.'));
  }).catch(() => {});
  // Load the sport list and restore the login at the same time (they used to run one after the other).
  await Promise.all([api('/sports', { auth: false }).then((d) => { state.sports = d.sports; }).catch(() => { /* offline: pages degrade gracefully */ }), restoreSession()]);
  await pollUnread();
  window.addEventListener('hashchange', route); await route();
  setInterval(pollUnread, 30000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
// First visit: if the phone's language is one we offer (Hindi, or a reviewed regional language), ask once.
function offerLanguage() {
  if (langChosenByUser()) return;
  const prefs = (navigator.languages?.length ? navigator.languages : [navigator.language || 'en']).map((l) => String(l).toLowerCase().split('-')[0]);
  const code = prefs.find((c) => c !== 'en' && available().includes(c));
  if (!code || code === getLang()) return;
  const done = () => { try { localStorage.setItem('fieldin_lang_set', '1'); } catch { /* storage blocked */ } bar.remove(); };
  const bar = h('div', { class: 'lang-offer', role: 'dialog', 'aria-label': 'Language' },
    h('span', null, 'Use FieldIn in ' + LANG_NAMES[code] + '?'),
    h('button', { class: 'btn sm', onclick: () => chooseLang(code) }, LANG_NAMES[code]),
    h('button', { class: 'btn ghost sm', onclick: done }, 'No thanks'));
  document.body.append(bar);
}
boot().then(offerLanguage);
