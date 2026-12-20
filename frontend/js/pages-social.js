import { icon } from './icons.js';
import { here, h, api, passwordInput, state, rupees, fmtDateTime, fmtDate, istToday, hourLabel, toast, spinner, empty, errorBox, field, formErrors, avatar, sportChips, cap, download, copy, setSession, clearSession, tr } from './core.js';
import { columnChart, donutChart, ringGauge, monthLabel } from './charts.js';
import { STATES, LANG_NAMES, languagesForState, suggestedLang, getLang, setLang, langChosenByUser } from './i18n.js';
import { go } from './pages-booking.js';
import { ratingsBlock } from './pages-pickup.js';

const after = () => { const a = sessionStorage.getItem('fieldin_after'); sessionStorage.removeItem('fieldin_after'); return a ? a.replace(/^#/, '') : state.user?.role === 'VENUE_OWNER' ? '/dashboard' : '/'; };
const needLogin = (hash) => { sessionStorage.setItem('fieldin_after', hash || here()); toast('Please log in first'); go('/login'); };

// ---------- auth ----------
export function login(main, _p, query, rerender) {
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Log in');
  const form = h('form', { class: 'card stack auth-card', onsubmit: async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(form)); btn.disabled = true; btn.textContent = tr('Logging in…');
    try { setSession(await api('/auth/login', { method: 'POST', auth: false, body: d })); rerender(); go(after()); } catch (er) { formErrors(er, form); btn.disabled = false; btn.textContent = 'Log in'; }
  } }, h('h2', null, 'Welcome back'), h('p', { class: 'muted small', cls: 'u-fe7b49' }, 'Log in to book, split the bill and find players.'),
    field('Email or mobile number', h('input', { name: 'identifier', required: true, autocomplete: 'username', autocapitalize: 'none', inputmode: 'email', placeholder: 'you@example.com or 98765 43210' })),
    field('Password', passwordInput({ name: 'password', required: true, autocomplete: 'current-password' })),
    h('div', { class: 'row spread' }, h('span'), h('a', { class: 'small', href: '/forgot-password' }, 'Forgot password?')),
    btn, h('p', { class: 'small muted center' }, 'New here? ', h('a', { href: '/register' }, 'Create an account')));
  main.replaceChildren(h('div', { class: 'auth-wrap' }, form));
  googleButton(form, () => { rerender(); go(after()); });
}

export function forgotPassword(main) {
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Send reset link');
  const form = h('form', { class: 'card stack auth-card', onsubmit: async (e) => {
    e.preventDefault(); btn.disabled = true;
    try {
      await api('/auth/forgot-password', { method: 'POST', auth: false, body: { email: form.email.value } });
      main.replaceChildren(h('div', { class: 'auth-wrap' }, h('div', { class: 'card stack auth-card center' }, h('h2', null, 'Check your email'),
        h('p', null, `If ${form.email.value.trim()} has a FieldIn account, we have sent a link to choose a new password. It works for 1 hour.`),
        h('p', { class: 'muted small' }, 'Nothing in your inbox? Look in Spam or Promotions, then try again after a minute.'), h('a', { class: 'btn outline', href: '/login' }, 'Back to log in'))));
    } catch (er) { formErrors(er, form); btn.disabled = false; }
  } }, h('h2', null, 'Forgot your password?'), h('p', { class: 'muted small', cls: 'u-543571' }, 'Enter the email you signed up with. We will send you a link to choose a new one.'),
    field('Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email', autocapitalize: 'none' })), btn,
    h('p', { class: 'small muted center' }, h('a', { href: '/login' }, 'Back to log in')));
  main.replaceChildren(h('div', { class: 'auth-wrap' }, form));
}

// The link in the "confirm your email" message lands here (it used to point at a page that did not exist).
export async function verifyEmail(main, _p, query) {
  const token = query.get('token') || '';
  const box = (title, text, ...actions) => main.replaceChildren(h('div', { class: 'auth-wrap' }, h('div', { class: 'card stack auth-card center' }, h('h2', null, title), h('p', { class: 'muted' }, text), ...actions)));
  if (token.length < 20) return box('This link is incomplete', 'Open the link from your email again, or log in and ask for a new one.', h('a', { class: 'btn', href: '/login' }, 'Log in'));
  main.replaceChildren(spinner());
  try {
    const r = await api('/auth/email/verify', { method: 'POST', auth: false, body: { token } });
    if (state.user) state.user.emailVerified = true;
    box(r.alreadyVerified ? 'Your email is already confirmed' : 'Email confirmed', 'Thank you. Your account is ready to use.', h('a', { class: 'btn', href: state.user ? '/games' : '/login' }, state.user ? 'Go to my games' : 'Log in'));
  } catch (er) {
    box('We could not confirm this link', ['INVALID_TOKEN', 'TOKEN_EXPIRED'].includes(er.code) ? 'The link has expired or was already replaced by a newer one. Log in and request a new confirmation email.' : er.message, h('a', { class: 'btn', href: '/login' }, 'Log in'));
  }
}

export function resetPassword(main, _p, query) {
  const token = query.get('token') || '';
  if (token.length < 20) return main.replaceChildren(h('div', { class: 'auth-wrap' }, h('div', { class: 'card stack auth-card center' }, h('h2', null, 'This link is incomplete'), h('p', { class: 'muted' }, 'Open the link from your email again, or ask for a new one.'), h('a', { class: 'btn', href: '/forgot-password' }, 'Get a new link'))));
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Save new password');
  const mismatch = h('p', { class: 'small', role: 'alert', hidden: true, cls: 'u-59f248' });
  const form = h('form', { class: 'card stack auth-card', onsubmit: async (e) => {
    e.preventDefault();
    if (form.newPassword.value !== form.confirmPassword.value) { mismatch.textContent = 'The two passwords do not match. Please type the same password in both boxes.'; mismatch.hidden = false; form.confirmPassword.focus(); return; }
    mismatch.hidden = true; btn.disabled = true;
    try {
      await api('/auth/reset-password', { method: 'POST', auth: false, body: { token, newPassword: form.newPassword.value } });
      clearSession(); toast('Password changed. Please log in.'); go('/login');
    } catch (er) { formErrors(er, form); btn.disabled = false; if (['INVALID_TOKEN', 'TOKEN_EXPIRED'].includes(er.code)) form.append(h('a', { class: 'btn outline', href: '/forgot-password' }, 'Get a new link')); }
  } }, h('h2', null, 'Choose a new password'),
    field('New password', passwordInput({ name: 'newPassword', required: true, minlength: 8, autocomplete: 'new-password' }), '8 or more characters, with a letter and a number'),
    field('Confirm new password', passwordInput({ name: 'confirmPassword', required: true, minlength: 8, autocomplete: 'new-password' })), mismatch, btn);
  main.replaceChildren(h('div', { class: 'auth-wrap' }, form));
}


// Step 1 of signup: pick your state, and the site offers that state's language (plus Hindi and English).
function stateLang() {
  let st = 'Rajasthan'; try { st = localStorage.getItem('fieldin_state') || st; } catch { /* storage blocked */ }
  const stSel = h('select', { 'aria-label': 'State', onchange: (e) => {
    try { localStorage.setItem('fieldin_state', e.target.value); } catch { /* storage blocked */ }
    const sug = suggestedLang(e.target.value);
    if (!langChosenByUser() && sug !== getLang()) setLang(sug, false); else fillLangs(e.target.value);
  } }, STATES.map((n) => h('option', { value: n, selected: n === st }, n)));
  const langSel = h('select', { 'aria-label': 'Language', onchange: (e) => setLang(e.target.value, true) });
  function fillLangs(state) { langSel.replaceChildren(...languagesForState(state).map((c) => h('option', { value: c, selected: c === getLang() }, LANG_NAMES[c]))); }
  fillLangs(st);
  return h('div', { class: 'form-grid' }, field('Choose your state', stSel), field('Language', langSel));
}
export function register(main, _p, query, rerender) {
  const sports = new Set(); const f = (n, p = {}) => h('input', { name: n, ...p });
  const btn = h('button', { class: 'btn block', type: 'submit' }, 'Create account');
  let kind = query.get('as') === 'owner' ? 'VENUE_OWNER' : 'PLAYER';
  const kinds = h('div', { class: 'acct-kind', role: 'radiogroup', 'aria-label': 'I am a' });
  const paintKinds = () => kinds.replaceChildren(...[['PLAYER', 'run', 'I want to play', 'Book grounds, find players, join games'], ['VENUE_OWNER', 'venues', 'I own a turf or court', 'List it, take bookings, manage slots on your own dashboard']].map(([k, ic, t, d]) =>
    h('button', { type: 'button', class: 'acct-opt', role: 'radio', 'aria-checked': String(kind === k), onclick: () => { kind = k; paintKinds(); btn.textContent = tr(kind === 'VENUE_OWNER' ? 'Create owner account' : 'Create account'); } }, h('b', { class: 'with-ico' }, icon(ic), t), h('span', { class: 'small muted' }, d))));
  paintKinds(); if (kind === 'VENUE_OWNER') btn.textContent = tr('Create owner account');
  const form = h('form', { class: 'card stack auth-card wide', onsubmit: async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(form)); if (!d.referralCode) delete d.referralCode; d.accountType = kind; btn.disabled = true; btn.textContent = tr('Creating your account…');
    try { setSession(await api('/auth/register', { method: 'POST', auth: false, body: { ...d, sports: [...sports] } })); rerender(); toast(kind === 'VENUE_OWNER' ? 'Welcome! Add your venue to start taking bookings.' : 'Welcome to FieldIn!'); go(kind === 'VENUE_OWNER' ? '/owner' : after()); } catch (er) { formErrors(er, form); btn.disabled = false; btn.textContent = tr('Create account'); }
  } }, h('h2', null, 'Create your FieldIn account'), kinds, stateLang(), h('p', { class: 'muted small' }, 'Free to join. Your phone number and area help us show you nearby games and players you can trust.'),
    h('div', { class: 'form-grid' }, field('Full name', f('fullName', { required: true, autocomplete: 'name' })), field('Email', f('email', { type: 'email', required: true, autocomplete: 'email', autocapitalize: 'none' })),
      field('Mobile number (India)', f('mobile', { type: 'tel', inputmode: 'numeric', required: true, placeholder: '98765 43210', autocomplete: 'tel' })), field('Password', passwordInput({ name: 'password', required: true, minlength: 8, autocomplete: 'new-password' }), '8 or more characters, with a letter and a number'),
      field('City', f('city', { required: true, value: 'Jaipur', autocomplete: 'address-level2' })), field('Area / locality', f('area', { required: true, autocomplete: 'address-level3', placeholder: 'e.g. Vaishali Nagar, Mansarovar, Malviya Nagar' }))),
    field('Sports you play', sportChips(sports)), field('Referral code (optional)', f('referralCode', { value: query.get('ref') || '', maxlength: 12 }), 'You both get bonus coins'),
    btn, h('p', { class: 'small muted center' }, 'Already registered? ', h('a', { href: '/login' }, 'Log in')));
  main.replaceChildren(h('div', { class: 'auth-wrap wide' }, form));
}

// ---------- player cards / resume ----------
function resumeCard(r, { compact } = {}) {
  return h('div', { class: 'stack' },
    h('div', { class: 'row' }, avatar(r.fullName, r.online), h('div', null, h('h3', { cls: 'u-116966' }, r.fullName), h('div', { class: 'muted small' }, `${r.area}, ${r.city} · ${cap(r.skillLevel)}${r.preferredPosition ? ' · ' + r.preferredPosition : ''}`))),
    r.tier && h('div', { class: 'row', cls: 'u-38fdbf' }, h('span', { class: 'pill amber', title: 'Tier comes from leaderboard points earned by playing' }, `${r.tier.label} tier`), r.tier.next && h('span', { class: 'muted small' }, `${r.tier.next.pointsNeeded} points to ${r.tier.next.label}`), r.trustDecay > 0 && h('span', { class: 'muted small' }, `Trust is down ${r.trustDecay} from inactivity. One game restores it.`)),
    r.badges && !compact && h('div', { class: 'row', cls: 'u-fdb7df' }, r.badges.map((b) => h('span', { class: 'pill' + (b.earned ? ' green' : ' locked'), title: b.how }, icon(b.icon), b.label))),
    h('div', { class: 'stats-strip', cls: 'u-116966' }, [[r.gamesPlayed, 'Games played'], [r.hoursPlayed + ' h', 'On the field'], [r.venuesPlayed, 'Venues'], [r.trustScore + '/100', 'Trust score']].map(([a, b]) => h('div', { class: 'stat' }, h('b', null, a), h('span', null, b)))),
    r.noShows > 0 && h('div', { class: 'small muted' }, `${Math.round(r.onTimeRate * 100)}% reliable · ${r.noShows} no-show${r.noShows > 1 ? 's' : ''}`),
    !compact && [h('div', { class: 'chart-grid' },
      h('div', { class: 'chart-card' }, h('h4', null, 'Hours by sport'), r.hoursBySport.length ? donutChart(r.hoursBySport.map((s) => ({ label: s.sport, value: s.hours, sub: `${s.games} game${s.games === 1 ? '' : 's'}` })), { total: r.hoursPlayed, unit: 'h', ariaLabel: 'Hours by sport' }) : h('p', { class: 'muted small' }, 'No completed games yet.')),
      h('div', { class: 'chart-card' }, h('h4', null, 'Games per month'), h('p', { class: 'chart-note' }, 'Last 6 months'), (r.gamesByMonth || []).some((m) => m.games > 0) ? columnChart(r.gamesByMonth.map((m) => ({ label: monthLabel(m.month), value: m.games })), { unit: 'games', ariaLabel: 'Games per month' }) : h('p', { class: 'muted small' }, 'Your monthly games show up here after your first confirmed game.')),
      h('div', { class: 'chart-card' }, h('h4', null, 'Trust score'), ringGauge(r.trustScore, { label: 'out of 100', ariaLabel: 'Trust score' }), h('p', { class: 'ring-text' }, r.gamesPlayed + r.noShows > 0 ? `${Math.round(r.onTimeRate * 100)}% of booked games attended` : 'Builds up as you play and show up'))),
      h('h4', null, 'Recent matches'), r.recentMatches.length ? h('ul', { class: 'list' }, r.recentMatches.map((m) => h('li', null, `${fmtDate(m.date)} · ${m.sport} at ${m.venue}`))) : h('p', { class: 'muted small' }, 'Matches appear after the captain confirms attendance.')],
    r.sports.length > 0 && h('div', { class: 'row' }, r.sports.map((s) => h('span', { class: 'pill' }, s))));
}

export async function playerPage(main, { id }) {
  if (!state.user) return needLogin();
  main.replaceChildren(spinner());
  try {
    const { resume } = await api(`/players/${id}/resume`); const mine = id === state.user.id;
    const lb = !mine ? await api('/friends') : null;
    const rel = lb && ['friends', 'incoming', 'outgoing'].find((k) => lb[k].some((x) => x.userId === id));
    const ratings = await ratingsBlock(id);
    main.replaceChildren(h('div', { class: 'card', cls: 'u-df6af4' }, resumeCard(resume),
      h('div', { class: 'row', cls: 'u-1b0f49' }, h('button', { class: 'btn outline', onclick: () => download(`/players/${id}/resume.pdf`, `fieldin-${resume.fullName.replace(/\W+/g, '-')}.pdf`).catch((e) => toast(e.message, true)) }, 'Download PDF resume'),
        !mine && h('button', { class: 'btn outline', onclick: async () => { try { const { conversation } = await api('/chats', { method: 'POST', body: { userId: id } }); go('/chat/' + conversation.id); } catch (e) { toast(e.message, true); } } }, 'Message'),
        !mine && (rel === 'friends' ? h('span', { class: 'pill green' }, 'Friends') : rel === 'outgoing' ? h('span', { class: 'pill' }, 'Request sent') : h('button', { class: 'btn', onclick: async (e) => { try { await api('/friends/requests', { method: 'POST', body: { userId: id } }); toast('Friend request sent'); e.target.replaceWith(h('span', { class: 'pill' }, 'Request sent')); } catch (er) { toast(er.message, true); } } }, 'Add friend')))), ratings);
  } catch (e) { main.replaceChildren(errorBox(e)); }
}

export async function profile(main) {
  if (!state.user) return needLogin();
  const sports = new Set(state.user.sports);
  const fForm = h('form', { class: 'card stack', onsubmit: async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(fForm));
    try { const { user } = await api('/users/me', { method: 'PATCH', body: { fullName: d.fullName, city: d.city, area: d.area, skillLevel: d.skillLevel, gender: d.gender || null, preferredPosition: d.preferredPosition || '', bio: d.bio || '', sports: [...sports] } }); state.user = user; toast('Profile saved'); } catch (er) { formErrors(er, fForm); }
  } }, h('h3', null, 'Edit profile'),
    h('div', { class: 'form-grid' }, field('Name', h('input', { name: 'fullName', value: state.user.fullName, autocomplete: 'name' })), field('City', h('input', { name: 'city', value: state.user.city, autocomplete: 'address-level2' })), field('Area', h('input', { name: 'area', value: state.user.area })),
      field('Skill level', h('select', { name: 'skillLevel' }, ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PRO'].map((s) => h('option', { value: s, selected: s === state.user.skillLevel }, cap(s))))),
      field('Gender (optional)', h('select', { name: 'gender' }, [['', 'Prefer not to say'], ['FEMALE', 'Female'], ['MALE', 'Male'], ['OTHER', 'Other']].map(([v, l]) => h('option', { value: v, selected: v === (state.user.gender || '') }, l))), 'Used only to let you join or host women-only games. It is not verified.'),
      field('Preferred position', h('input', { name: 'preferredPosition', value: state.user.preferredPosition || '', placeholder: 'e.g. Striker' }))),
    field('Sports', sportChips(sports)), field('Bio', h('textarea', { name: 'bio', rows: 2, maxlength: 500 }, state.user.bio || '')), h('button', { class: 'btn', type: 'submit' }, 'Save changes'));
  const holder = h('div', { class: 'card' }, spinner());
  main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'My profile'), h('p', null, 'Your athlete resume updates automatically after every game your captain confirms.')), holder, h('div', { cls: 'u-86de7a' }, fForm));
  try {
    const { resume } = await api(`/players/${state.user.id}/resume`);
    holder.replaceChildren(resumeCard(resume), h('div', { class: 'row', cls: 'u-1b0f49' }, h('button', { class: 'btn outline', onclick: () => download(`/players/${state.user.id}/resume.pdf`, 'fieldin-resume.pdf').catch((e) => toast(e.message, true)) }, 'Download PDF resume')))
    api('/recommendations/venues').then(({ venues }) => { if (venues.length) holder.append(h('div', { class: 'card stack', cls: 'u-86de7a' }, h('h3', null, 'Venues you may like'), venues.map((v) => h('a', { class: 'card flat row spread', cls: 'u-7ed833', href: '/book/' + v.id }, h('div', null, h('b', null, v.name), h('div', { class: 'muted small' }, `${v.area} · ${v.reason}`)), h('b', null, rupees(v.pricePaise) + '/h'))))); }).catch(() => {});
    holder.after(await ratingsBlock(state.user.id));
  } catch (e) { holder.replaceChildren(errorBox(e)); }
}

// ---------- players: squads + solo hub ----------
export async function players(main, _p, query) {
  if (!state.user) return needLogin('/players');
  let tab = query.get('squadFor') ? 'create' : (query.get('tab') || 'squads');
  const body = h('div');
  const tabs = h('div', { class: 'tabs', role: 'tablist' });
  const draw = () => {
    tabs.replaceChildren(...[['squads', 'Open squads'], ['solo', 'Solo players'], ['create', 'Post a squad']].map(([k, l]) => h('button', { class: 'tab', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; draw(); } }, l)));
    body.replaceChildren(spinner()); ({ squads: squadsTab, solo: soloTab, create: createTab })[tab](body, query);
  };
  main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'Players'), h('p', null, 'Join a squad that needs your position, or go solo and let captains find you. Captains see your full resume before accepting, so only real players get in.')), tabs, body);
  draw();
}

const sportFilter = (state2, reload) => h('div', { class: 'card flat form-grid', cls: 'u-87c136' },
  field('Sport', h('select', { onchange: (e) => { state2.sport = e.target.value; reload(); } }, h('option', { value: '' }, 'All sports'), state.sports.map((s) => h('option', { value: s.slug }, s.name)))),
  field('Area', h('input', { placeholder: 'Any area', oninput: (e) => { clearTimeout(state2.t); state2.t = setTimeout(() => { state2.area = e.target.value.trim(); reload(); }, 300); } })));

async function squadsTab(body) {
  const f = { sport: '', area: '' }; const list = h('div', { class: 'grid g2' });
  const load = async () => { list.replaceChildren(spinner()); const p = new URLSearchParams(); if (f.sport) p.set('sport', f.sport); if (f.area) p.set('area', f.area);
    try { const { squads } = await api('/squads?' + p); list.replaceChildren(...(squads.length ? squads.map(squadCard) : [empty('No open squads', 'Be the first to post one.')])); } catch (e) { list.replaceChildren(errorBox(e)); } };
  body.replaceChildren(sportFilter(f, load), list); load();
}
const squadCard = (s) => h('article', { class: 'card stack' },
  h('div', { class: 'row spread' }, h('h3', { cls: 'u-116966' }, s.title), h('span', { class: 'pill green' }, s.sportName)),
  h('div', { class: 'muted small' }, `${fmtDateTime(s.startsAt)} · ${s.area}, ${s.city} · Captain ${s.captainName}`),
  h('div', { class: 'stack' }, s.positions.map((p) => h('div', { class: 'row spread small' }, h('span', null, p.name), h('span', { class: 'pill ' + (p.open ? 'amber' : 'green') }, p.open ? `${p.open} open` : 'filled')))),
  h('a', { class: 'btn sm', href: '/squad/' + s.id }, s.captainId === state.user.id ? 'Manage squad' : 'View & request'));

export async function squadPage(main, { id }) {
  if (!state.user) return needLogin();
  main.replaceChildren(spinner());
  const render = async () => {
    let s; try { s = (await api('/squads/' + id)).squad; } catch (e) { return main.replaceChildren(errorBox(e)); }
    const isCap = s.captainId === state.user.id;
    const pos = h('select', null, s.positions.filter((p) => p.open).map((p) => h('option', { value: p.name }, `${p.name} (${p.open} open)`)));
    const msg = h('input', { placeholder: 'Say hi (optional)', maxlength: 200 });
    main.replaceChildren(h('a', { href: '/players', class: 'small back' }, icon('arrow-left'), 'Players'),
      h('div', { class: 'card stack', cls: 'u-56f435' },
        h('div', { class: 'row spread' }, h('h2', { cls: 'u-116966' }, s.title), h('span', { class: 'pill ' + (s.status === 'OPEN' ? 'green' : '') }, s.status.toLowerCase())),
        h('p', { class: 'muted', cls: 'u-116966' }, `${s.sportName} · ${fmtDateTime(s.startsAt)} · ${s.area}, ${s.city}`),
        h('p', { cls: 'u-116966' }, 'Captain: ', h('a', { href: '/player/' + s.captainId }, s.captainName)),
        h('h4', null, 'Positions'), s.positions.map((p) => h('div', { class: 'row spread' }, h('span', null, p.name), h('span', null, `${p.filled}/${p.needed} filled`))),
        s.members.length > 0 && [h('h4', null, 'In the squad'), h('ul', { class: 'list' }, s.members.map((m) => h('li', { class: 'row spread' }, h('a', { href: '/player/' + m.userId }, m.name), h('span', { class: 'muted small' }, m.position))))],
        !isCap && s.status === 'OPEN' && (s.myRequest?.status === 'PENDING' ? h('div', { class: 'alert info' }, s.myRequest.kind === 'INVITE' ? 'You have an invite. Answer it from My games.' : 'Request sent. The captain will review your resume.')
          : s.myRequest?.status === 'ACCEPTED' ? h('div', { class: 'alert' }, 'You are in this squad!')
          : h('div', { class: 'stack' }, h('h4', null, 'Request to join'), h('div', { class: 'form-grid' }, field('Position', pos), field('Message', msg)),
            h('button', { class: 'btn', onclick: async () => { try { await api(`/squads/${id}/requests`, { method: 'POST', body: { position: pos.value, message: msg.value } }); toast('Request sent'); render(); } catch (e) { toast(e.message, true); } } }, 'Request to join'))),
        isCap && s.status !== 'CLOSED' && h('button', { class: 'btn danger sm', onclick: async () => { if (confirm('Close this squad?')) { await api(`/squads/${id}/close`, { method: 'POST' }); render(); } } }, 'Close squad')),
      isCap && h('div', { class: 'card stack', cls: 'u-86de7a' }, h('h3', null, `Requests (${s.requests?.length || 0})`),
        s.requests?.length ? s.requests.map((q) => h('div', { class: 'card flat stack' }, h('div', { class: 'row spread' }, h('b', null, `Wants to play: ${q.position}`), h('a', { href: '/player/' + q.player.id, class: 'small' }, 'Full resume')), q.message && h('p', { class: 'muted small', cls: 'u-116966' }, '“' + q.message + '”'), resumeCard(q.player, { compact: true }),
          h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: async () => { try { await api(`/squad-requests/${q.id}/decision`, { method: 'POST', body: { accept: true } }); toast('Player added'); render(); } catch (e) { toast(e.message, true); render(); } } }, 'Accept'),
            h('button', { class: 'btn ghost sm', onclick: async () => { await api(`/squad-requests/${q.id}/decision`, { method: 'POST', body: { accept: false } }); render(); } }, 'Decline')))) : h('p', { class: 'muted' }, 'No pending requests. Invite solo players from the Solo tab.')));
  };
  render();
}

async function soloTab(body) {
  const f = { sport: '', area: '' }; const list = h('div', { class: 'grid g2' });
  const budget = h('input', { type: 'number', min: 0, step: 50, placeholder: 'Max you will pay per game (₹)', cls: 'u-55585d' });
  const toggle = h('button', { class: 'btn outline' }, 'Loading…');
  const setBtn = (on) => { toggle.textContent = on ? 'I am available. Click to hide me' : 'Show me to squad captains'; toggle.onclick = async () => { try { await api('/solo/me', { method: 'PUT', body: { available: !on, budgetPaise: budget.value ? Math.round(+budget.value * 100) : null } }); setBtn(!on); toast(!on ? 'You are visible to captains' : 'You are hidden'); } catch (e) { toast(e.message, true); } }; };
  api(`/players/${state.user.id}/resume`).then(({ resume }) => { setBtn(resume.soloAvailable); if (resume.soloBudgetPaise != null) budget.value = resume.soloBudgetPaise / 100; });
  const load = async () => { list.replaceChildren(spinner()); const p = new URLSearchParams(); if (f.sport) p.set('sport', f.sport); if (f.area) p.set('area', f.area);
    try { const { players: ps } = await api('/solo?' + p);
      const sq = (await api('/squads/mine')).squads.filter((x) => x.role === 'CAPTAIN' && x.status === 'OPEN');
      list.replaceChildren(...(ps.length ? ps.map((p) => h('article', { class: 'card stack' }, h('div', { class: 'row' }, avatar(p.name, p.online), h('div', null, h('a', { href: '/player/' + p.userId }, h('b', null, p.name)), h('div', { class: 'muted small' }, `${p.area}, ${p.city} · ${cap(p.skillLevel)}`))),
        h('div', { class: 'row' }, h('span', { class: 'pill green' }, `Trust ${p.trustScore}`), h('span', { class: 'pill' }, `${p.gamesPlayed} games`), p.budgetPaise != null && h('span', { class: 'pill amber' }, `Budget ${rupees(p.budgetPaise)}`), p.sports.slice(0, 3).map((s) => h('span', { class: 'pill' }, s))),
        sq.length > 0 && inviteControl(p, sq))) : [empty('No solo players match', 'Try another sport or area, or switch yourself on above so captains can find you.')])); } catch (e) { list.replaceChildren(errorBox(e)); } };
  body.replaceChildren(h('div', { class: 'card flat row', cls: 'u-87c136' }, toggle, budget), sportFilter(f, load), list); load();
}
function inviteControl(p, squads) {
  const sel = h('select', { 'aria-label': 'Squad' }, squads.map((s) => h('option', { value: s.id }, s.title)));
  const posSel = h('select', { 'aria-label': 'Position' });
  const fill = () => { const s = squads.find((x) => x.id === sel.value); posSel.replaceChildren(...s.positions.filter((x) => x.open).map((x) => h('option', { value: x.name }, x.name))); };
  sel.addEventListener('change', fill); fill();
  return h('div', { class: 'row' }, sel, posSel, h('button', { class: 'btn sm', onclick: async () => { try { await api(`/squads/${sel.value}/invites`, { method: 'POST', body: { userId: p.userId, position: posSel.value } }); toast('Invite sent'); } catch (e) { toast(e.message, true); } } }, 'Invite'));
}

function createTab(body, query) {
  const bookingId = query.get('squadFor') || undefined; const f = (n, p = {}) => h('input', { name: n, ...p });
  const positions = [{ name: '', needed: 1 }]; const posBox = h('div', { class: 'stack' });
  const drawPos = () => posBox.replaceChildren(...positions.map((p, i) => h('div', { class: 'row' }, h('input', { placeholder: 'Position, e.g. Goalkeeper', value: p.name, cls: 'u-eb6218', 'aria-label': 'Position name', oninput: (e) => { p.name = e.target.value; } }), h('input', { type: 'number', min: 1, max: 11, value: p.needed, cls: 'u-581be4', 'aria-label': 'How many', oninput: (e) => { p.needed = +e.target.value || 1; } }), positions.length > 1 && h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { positions.splice(i, 1); drawPos(); } }, 'Remove'))));
  drawPos();
  const form = h('form', { class: 'card stack', onsubmit: async (e) => { e.preventDefault(); const d = Object.fromEntries(new FormData(form));
    try { const { squad } = await api('/squads', { method: 'POST', body: { sport: d.sport, title: d.title, city: d.city, area: d.area, date: d.date, hour: +d.hour, bookingId, positions: positions.filter((p) => p.name.trim()) } }); toast('Squad posted'); go('/squad/' + squad.id); } catch (er) { formErrors(er, form); } } },
    h('h3', null, 'Post a squad'), h('p', { class: 'muted small' }, 'List the exact positions you need. Only players who play that sport can request, and you see each resume before accepting.'),
    bookingId && h('div', { class: 'alert info' }, 'This squad is linked to your booking, so accepted players are added to it automatically.'),
    h('div', { class: 'form-grid' }, field('Title', f('title', { required: true, placeholder: 'Sunday 7-a-side' })), field('Sport', h('select', { name: 'sport' }, state.sports.map((s) => h('option', { value: s.slug }, s.name)))),
      field('City', f('city', { value: state.user.city, required: true })), field('Area', f('area', { value: state.user.area, required: true })), field('Date', f('date', { type: 'date', value: istToday(1), min: istToday(), required: true })),
      field('Start hour (0-23)', f('hour', { type: 'number', min: 0, max: 23, value: 18, required: true }))),
    h('button', { type: 'button', class: 'btn ghost sm', onclick: async (ev) => {
      const d = Object.fromEntries(new FormData(form)); const names = positions.map((p) => p.name.trim()).filter(Boolean); const btn = ev.currentTarget;
      if (!names.length) return toast('Add at least one position first', true);
      btn.disabled = true;
      try { const r = await api('/ai/squad-post', { method: 'POST', body: { sport: d.sport, area: d.area, when: d.date ? `${d.date} ${d.hour}:00` : undefined, positions: names, kind: 'title' } }); form.elements.title.value = r.message.slice(0, 100); }
      catch (er) { toast(er.message, true); } btn.disabled = false; } }, 'Suggest a title with AI'),
    h('h4', null, 'Positions needed'), posBox, h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { positions.push({ name: '', needed: 1 }); drawPos(); } }, '+ Add position'),
    h('button', { class: 'btn', type: 'submit' }, 'Post squad'));
  body.replaceChildren(form);
}

// ---------- games ----------
export async function games(main) {
  if (!state.user) return needLogin('/games');
  main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'My games'), h('p', null, 'Your bookings, squads and invites in one place.')), h('div', { id: 'g', class: 'stack' }, spinner()));
  const box = document.getElementById('g');
  try {
    const [{ bookings }, sq, fr] = await Promise.all([api('/bookings'), api('/squads/mine'), api('/friends')]);
    const invites = sq.myRequests.filter((r) => r.kind === 'INVITE' && r.status === 'PENDING');
    box.replaceChildren(
      fr.incoming.length > 0 && h('div', { class: 'card stack' }, h('h3', null, 'Friend requests'), fr.incoming.map((f) => h('div', { class: 'row spread' }, h('a', { href: '/player/' + f.userId }, f.name), h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: async () => { await api(`/friends/requests/${f.friendshipId}/accept`, { method: 'POST' }); toast('You are now friends'); games(main); } }, 'Accept'), h('button', { class: 'btn ghost sm', onclick: async () => { await api(`/friends/requests/${f.friendshipId}`, { method: 'DELETE' }); games(main); } }, 'Decline'))))),
      invites.length > 0 && h('div', { class: 'card stack' }, h('h3', null, 'Squad invites'), invites.map((i) => h('div', { class: 'row spread' }, h('span', null, `${i.captainName} invited you to ${i.title} as ${i.position}`), h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: async () => { try { await api(`/squad-invites/${i.id}/response`, { method: 'POST', body: { accept: true } }); toast('You joined the squad'); games(main); } catch (e) { toast(e.message, true); } } }, 'Accept'), h('button', { class: 'btn ghost sm', onclick: async () => { await api(`/squad-invites/${i.id}/response`, { method: 'POST', body: { accept: false } }); games(main); } }, 'Decline'))))),
      h('div', { class: 'card stack' }, h('h3', null, 'Bookings'), bookings.length ? h('ul', { class: 'list' }, bookings.map((b) => h('li', { class: 'row spread' }, h('div', null, h('a', { href: '/booking/' + b.id }, h('b', null, b.venueName)), h('div', { class: 'muted small' }, fmtDateTime(b.startsAt))), h('div', { class: 'row' }, h('span', null, rupees(b.totalPaise)), h('span', { class: 'pill ' + ({ CONFIRMED: 'green', COMPLETED: 'navy', PENDING_PAYMENT: 'amber' }[b.status] || 'red') }, b.status.toLowerCase().replace('_', ' ')))))) : h('p', { class: 'muted' }, 'No bookings yet. ', h('a', { href: '/venues' }, 'Find a venue'))),
      h('div', { class: 'card stack' }, h('h3', null, 'Squads'), sq.squads.length ? h('ul', { class: 'list' }, sq.squads.map((s) => h('li', { class: 'row spread' }, h('a', { href: '/squad/' + s.id }, s.title), h('span', { class: 'pill' }, s.role.toLowerCase() + ' · ' + s.status.toLowerCase())))) : h('p', { class: 'muted' }, 'You are not in any squads yet.')));
  } catch (e) { box.replaceChildren(errorBox(e)); }
}

// ---------- leaderboard ----------
export async function leaderboard(main, _p, query) {
  let scope = query.get('scope') === 'all' ? 'all' : 'nearby';
  const box = h('div', { class: 'card' }, spinner()); const online = h('div', { class: 'card' });
  const load = async () => {
    box.replaceChildren(spinner());
    try {
      const d = await api(`/leaderboard?scope=${scope}&limit=${scope === 'all' ? 100 : 10}`, { auth: !!state.user });
      const row = (e, faded) => h('div', { class: 'lb-row' + (e.isMe ? ' me' : '') + (faded ? ' faded' : '') }, h('span', { class: 'rank' }, '#' + e.rank), h('div', { class: 'row', cls: 'u-8d7302' }, avatar(e.name, e.online), h('div', null, h('a', { href: '/player/' + e.userId }, h('b', null, e.name)), h('div', { class: 'muted small' }, `${e.area}, ${e.city}`))),
        h('div', { class: 'small muted hide-sm' }, `${e.gamesPlayed} games · trust ${e.trustScore}`), h('div', { class: 'row', cls: 'u-42e515' }, h('b', null, e.points + ' pts'),
          state.user && !e.isMe && e.friendStatus === 'NONE' && h('button', { class: 'btn ghost sm', onclick: async (ev) => { try { await api('/friends/requests', { method: 'POST', body: { userId: e.userId } }); ev.target.replaceWith(h('span', { class: 'pill' }, 'Sent')); } catch (er) { toast(er.message, true); } } }, 'Add'),
          e.friendStatus === 'FRIEND' && h('span', { class: 'pill green' }, 'Friend'), e.friendStatus === 'REQUESTED' && h('span', { class: 'pill' }, 'Sent')));
      const rows = d.entries.map((e, i) => row(e, !state.user && i >= 3));
      box.replaceChildren(h('div', { class: 'row spread' }, h('h3', { cls: 'u-116966' }, scope === 'nearby' ? (state.user ? `Top players in ${state.user.city}` : 'Top players') : 'Full leaderboard'), h('span', { class: 'muted small' }, `${d.total} players`)),
        ...(rows.length ? rows : [h('p', { class: 'muted' }, 'No players yet.')]),
        scope === 'nearby' ? h('div', { class: 'center', cls: 'u-d6f2af' }, state.user ? h('button', { class: 'btn outline', onclick: () => { scope = 'all'; load(); } }, 'See full leaderboard') : h('a', { class: 'btn', href: '/register' }, 'Join to see everyone')) : h('div', { class: 'center', cls: 'u-d6f2af' }, h('button', { class: 'btn ghost', onclick: () => { scope = 'nearby'; load(); } }, 'Back to nearby')));
      online.replaceChildren(h('h3', null, `Online now (${d.online.length})`), d.online.length ? h('div', { class: 'row' }, d.online.map((o) => h('a', { class: 'row', href: '/player/' + o.userId, cls: 'u-097c5b' }, avatar(o.name, true), h('span', null, o.name)))) : h('p', { class: 'muted small' }, 'Nobody else is online right now.'));
    } catch (e) { box.replaceChildren(errorBox(e)); }
  };
  main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'Leaderboard'), h('p', null, 'Points come only from real games: 10 per game, 2 per hour, minus 15 for every no-show. Nearby players come first.')), h('div', { class: 'grid', cls: 'u-943a00' }, box, online));
  load();
}

// ---------- rewards: coins wallet, store, referrals (the Sudoku discount lives on /play) ----------
export async function rewards(main) {
  if (!state.user) return needLogin('/rewards');
  main.replaceChildren(spinner());
  const render = async () => {
    let w; try { w = await api('/rewards/wallet'); } catch (e) { return main.replaceChildren(errorBox(e)); }
    const link = `${location.origin}/register?ref=${w.referralCode}`;
    const ref = h('input', { name: 'code', placeholder: 'Friend’s code', autocomplete: 'off', cls: 'u-9f14c5', 'aria-label': 'Friend’s referral code' });
    const act = (path, body, okMsg) => async (e) => { e.preventDefault(); try { const r = await api(path, { method: 'POST', body }); toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); render(); } catch (er) { toast(er.message, true); } };
    const rvmIn = h('input', { name: 'rvm', placeholder: 'Code, e.g. RVM-7KQ2-M9XA', autocomplete: 'off', autocapitalize: 'characters', maxlength: 24, cls: 'u-e39805', 'aria-label': 'Code printed on the machine receipt' });
    const rvmCard = h('div', { class: 'card stack rvm-card' },
      h('span', { class: 'rvm-tag' }, 'Eco-Rewards'),
      h('h3', null, 'Recycle a bottle, earn coins'),
      h('p', { class: 'muted small', cls: 'u-116966' }, 'Use the public recycling machines (RVMs) at railway stations, metro stations and transit hubs. The receipt prints a one-time code. Type it here to add coins to your wallet.'),
      h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); const code = rvmIn.value.trim(); if (!code) return toast(tr('Type the code from your receipt first'), true); act('/rewards/rvm', { code }, (r) => `+${r.coinsAdded} ${tr('coins added to your wallet')}`)(e); } },
        rvmIn, h('button', { class: 'btn', type: 'submit' }, 'Redeem code')),
      h('p', { class: 'small muted', cls: 'u-116966' }, 'Each code works once. Up to 5 codes a day.'));
    main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'Rewards'), h('p', null, 'Earn coins for booking and playing. Spend them on discounts and gear.')),
      h('div', { class: 'grid', cls: 'u-943a00' },
        h('div', { class: 'stack' },
          rvmCard,
          (w.venueCredits || []).length > 0 && h('div', { class: 'card stack' }, h('p', { class: 'muted', cls: 'u-116966' }, 'Credit at venues'),
            h('ul', { class: 'list' }, w.venueCredits.map((c) => h('li', { class: 'row spread' }, h('a', { href: '/book/' + c.venueId }, c.venueName), h('b', { cls: 'u-b71c92' }, rupees(c.paise))))),
            h('p', { class: 'small muted', cls: 'u-116966' }, 'Advance you already paid to a venue and kept after cancelling or rescheduling. It is not cash: it is taken off your next booking at that same venue.')),
          (w.creditPaise > 0 || w.creditLedger.length > 0) && h('div', { class: 'card stack' }, h('p', { class: 'muted', cls: 'u-116966' }, 'FieldIn credit'), h('div', { cls: 'u-e5fb5e' }, rupees(w.creditPaise)),
            h('p', { class: 'small muted', cls: 'u-116966' }, 'Money from cancelled bookings. It is used automatically on your next booking.'),
            w.creditLedger.length ? h('ul', { class: 'list' }, w.creditLedger.slice(0, 8).map((l) => h('li', { class: 'row spread small' }, h('span', null, l.reason), h('b', { style: `color:var(${l.deltaPaise >= 0 ? '--green-d' : '--red'})` }, (l.deltaPaise >= 0 ? '+' : '−') + rupees(Math.abs(l.deltaPaise)))))) : null),
          h('div', { class: 'card stack' }, h('p', { class: 'muted', cls: 'u-116966' }, 'Wallet balance'), h('div', { cls: 'u-a17604' }, w.coins.toLocaleString('en-IN')),
            h('p', { class: 'small muted', cls: 'u-116966' }, `${w.rates.perBookedHour} coins per booked hour, ${w.rates.perGame} per game played, ${w.rates.referral} for a referral.`),
            w.ledger.length ? h('ul', { class: 'list' }, w.ledger.slice(0, 8).map((l) => h('li', { class: 'row spread small' }, h('span', null, l.reason), h('b', { style: `color:var(${l.delta >= 0 ? '--green-d' : '--red'})` }, (l.delta >= 0 ? '+' : '') + l.delta)))) : h('p', { class: 'muted small' }, 'No activity yet. Book a game to start earning.')),
          h('a', { class: 'card stack promo-card', href: '/play' }, h('h3', null, 'Crack the Grid: up to 5% off'), h('p', { class: 'small', cls: 'u-116966' }, 'Solve Sudoku levels. Each one takes 1% off every booking.'), h('span', { class: 'btn sm' }, 'Play now')),
          h('div', { class: 'card stack' }, h('h3', null, 'Your coupons'), w.coupons.length ? h('ul', { class: 'list' }, w.coupons.map((c) => h('li', { class: 'row spread small' }, h('span', null, h('b', null, c.code), ' ', h('span', { class: 'muted' }, c.name)), h('span', { class: 'pill ' + (c.used ? '' : 'green') }, c.used ? 'used' : c.kind === 'pickup' ? 'show at venue' : 'ready')))) : h('p', { class: 'muted small' }, 'Redeem coins in the store to get coupons.'))),
        h('div', { class: 'stack' },
          h('div', { class: 'card stack' }, h('h3', null, 'Rewards store'), w.store.map((it) => h('div', { class: 'card flat stack' }, h('b', null, it.name), h('p', { class: 'muted small', cls: 'u-116966' }, it.desc),
            h('div', { class: 'row spread' }, h('b', null, `${it.cost} coins`), h('button', { class: 'btn sm', disabled: w.coins < it.cost, onclick: act('/rewards/redeem', { itemId: it.id }, it.kind === 'coupon' ? 'Coupon added. Apply it when you book.' : 'Code ready. Show it at a partner venue.') }, w.coins < it.cost ? `Need ${it.cost - w.coins} more` : 'Redeem'))))),
          h('div', { class: 'card stack' }, h('h3', null, 'Invite friends, earn 50 coins each'), h('p', { class: 'muted small', cls: 'u-116966' }, 'Share your code. When a friend adds it, you both get coins.'),
            h('div', { class: 'row' }, h('b', { cls: 'u-ac7663' }, w.referralCode), h('button', { class: 'btn outline sm', onclick: () => copy(w.referralCode) }, 'Copy code'),
              h('a', { class: 'btn sm', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(`Join me on FieldIn to book turfs and find players. Use my code ${w.referralCode}: ${link}`) }, 'WhatsApp')),
            w.referrals > 0 && h('p', { class: 'small muted', cls: 'u-116966' }, `${w.referrals} friend${w.referrals > 1 ? 's' : ''} joined with your code.`),
            !w.referralUsed && h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); act('/rewards/referral', { code: ref.value }, '+50 coins added')(e); } }, ref, h('button', { class: 'btn outline', type: 'submit' }, 'Use friend’s code')))))); 
  };
  render();
}

// ---------- admin ----------
export async function admin(main) {
  if (state.user?.role !== 'ADMIN') return main.replaceChildren(empty('Admins only', 'You do not have access to this page.'));
  const render = async () => {
    try {
      const [st, pending, users, lg] = await Promise.all([api('/admin/stats'), api('/admin/venues?status=PENDING'), api('/admin/users'), api('/admin/i18n')]);
      main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'Admin'), h('p', null, 'Review venue listings and manage accounts. Every action is logged.')),
        h('div', { class: 'stats-strip' }, [[st.users.total, 'Users'], [st.users.week, 'New this week'], [st.venues.approved, 'Live venues'], [st.venues.pending, 'Awaiting review'], [st.bookings.confirmed, 'Confirmed bookings'], [rupees(st.payments.chargedPaise - st.payments.refundedPaise), 'Net payments']].map(([a, b]) => h('div', { class: 'stat' }, h('b', null, a), h('span', null, b)))),
        h('div', { class: 'card stack' }, h('h3', null, 'Venues awaiting approval'), pending.venues.length ? pending.venues.map((v) => h('div', { class: 'card flat row spread' }, h('div', null, h('b', null, v.name), h('div', { class: 'muted small' }, `${v.address}, ${v.area}, ${v.city} · ${rupees(v.pricePerHourPaise)}/hr · ${v.sports.join(', ')}`)),
          h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: async () => { await api(`/admin/venues/${v.id}/approve`, { method: 'POST' }); toast('Approved'); render(); } }, 'Approve'),
            h('button', { class: 'btn danger sm', onclick: async () => { const reason = prompt('Reason for rejecting (shown to the owner):'); if (!reason || reason.trim().length < 3) return; await api(`/admin/venues/${v.id}/reject`, { method: 'POST', body: { reason } }); render(); } }, 'Reject')))) : h('p', { class: 'muted' }, 'Nothing waiting.')),
        h('div', { class: 'card stack', cls: 'u-86de7a' }, h('h3', null, 'Users'), h('ul', { class: 'list' }, users.users.slice(0, 40).map((u) => h('li', { class: 'row spread' }, h('div', null, h('b', null, u.fullName), h('div', { class: 'muted small' }, `${u.email} · ${u.mobile} · ${u.role.toLowerCase()}`)),
          u.role !== 'ADMIN' && h('button', { class: 'btn ghost sm', onclick: async () => { await api(`/admin/users/${u.id}/status`, { method: 'POST', body: { status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' } }); render(); } }, u.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'))))));
      api('/admin/demand-heatmap').then((d) => { const top = Math.max(1, ...d.areas.map((a) => a.gap)); main.append(h('div', { class: 'card stack', cls: 'u-86de7a' }, h('h3', null, 'Where to add venues next'), h('p', { class: 'muted small' }, `Confirmed bookings per live venue in the last ${d.days} days. Longer bar = more demand per venue.`), d.areas.length ? d.areas.map((a) => h('div', { class: 'row', cls: 'u-8d7302' }, h('span', { cls: 'u-b62dc2' }, a.area), h('div', { style: `height:10px;border-radius:5px;background:var(--green,#16a34a);width:${Math.max(4, Math.round(a.gap / top * 100))}%` }), h('span', { class: 'muted small' }, `${a.bookings} bookings, ${a.venues} venue${a.venues === 1 ? '' : 's'}`))) : h('p', { class: 'muted' }, 'No data yet.'))); }).catch(() => {});
      main.append(languagesCard(lg.languages, render));
    } catch (e) { main.replaceChildren(errorBox(e)); }
  };
  main.replaceChildren(spinner()); render();
}

// ---------- admin: languages (draft until a native speaker has reviewed) ----------
const csvCell = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false; text = text.replace(/^\ufeff/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}
function languagesCard(langs, rerender) {
  const guard = (fn) => async () => { try { await fn(); } catch (e) { toast(e.message || 'Something went wrong', true); } };
  const exportCsv = (l) => guard(async () => {
    const { rows } = await api(`/admin/i18n/${l.code}/export`);
    const csv = '\ufeff' + [['English', 'Hindi (reference)', l.name + ' (' + l.code + ')'].map(csvCell).join(','), ...rows.map((r) => [r.en, r.hi, r.value].map(csvCell).join(','))].join('\n') + '\n';
    const a = h('a', { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: `fieldin-${l.code}.csv` }); document.body.append(a); a.click(); a.remove();
  });
  const importCsv = (l, file) => guard(async () => {
    const rows = parseCsv(await file.text()).slice(1).map((r) => ({ en: r[0] ?? '', value: (r[2] ?? '').trim() })).filter((r) => r.en);
    if (!rows.length) throw new Error('This file has no rows. Use the file you exported.');
    let saved = 0, unknown = 0;
    for (let i = 0; i < rows.length; i += 100) { const r = await api(`/admin/i18n/${l.code}/import`, { method: 'POST', body: { rows: rows.slice(i, i + 100) } }); saved += r.saved; unknown += r.unknown; }
    toast(`Saved ${saved} texts as draft` + (unknown ? `, ${unknown} not recognised` : '') + '. Not visible to users yet.'); rerender();
  });
  const review = (l) => guard(async () => {
    const name = prompt(`Name of the native ${l.name} speaker who checked every text:`); if (!name || name.trim().length < 2) return;
    await api(`/admin/i18n/${l.code}/review`, { method: 'POST', body: { reviewerName: name.trim() } }); toast(l.name + ' is now live for users'); rerender();
  });
  const hide = (l) => guard(async () => { await api(`/admin/i18n/${l.code}/hide`, { method: 'POST' }); toast(l.name + ' is hidden from users'); rerender(); });
  return h('div', { class: 'card stack', cls: 'u-86de7a' },
    h('h3', null, 'Languages'),
    h('p', { class: 'muted small' }, 'English and Hindi are always on. Other languages stay hidden until a native speaker has checked every text. Steps: 1. Download the file. 2. The speaker fills the last column. 3. Upload it. 4. Tap “Make live”.'),
    h('ul', { class: 'list' }, langs.map((l) => {
      const input = h('input', { type: 'file', accept: '.csv,text/csv', hidden: true, 'aria-label': 'Upload ' + l.name, onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importCsv(l, f)(); } });
      return h('li', { class: 'row spread' },
        h('div', null, h('b', null, l.name + ' (' + l.code + ')'), ' ', h('span', { class: 'pill ' + (l.status === 'reviewed' ? 'green' : '') }, l.status === 'reviewed' ? 'Live' : 'Hidden (draft)'),
          h('div', { class: 'muted small' }, `${l.translated} of ${l.total} texts` + (l.reviewerName ? ` · checked by ${l.reviewerName}` : ''))),
        h('div', { class: 'row' }, h('button', { class: 'btn ghost sm', onclick: exportCsv(l) }, 'Download file'), input,
          h('button', { class: 'btn ghost sm', onclick: () => input.click() }, 'Upload file'),
          l.status === 'reviewed' ? h('button', { class: 'btn danger sm', onclick: hide(l) }, 'Hide') : h('button', { class: 'btn sm', onclick: review(l) }, 'Make live')));
    })));
}
export { clearSession };

async function googleButton(form, done) {
  const { googleClientId } = await api('/config', { auth: false }).catch(() => ({}));
  if (!googleClientId) return;
  const slot = h('div', { class: 'center' }); form.append(slot);
  const script = h('script', { src: 'https://accounts.google.com/gsi/client' });
  script.onload = () => {
    window.google.accounts.id.initialize({ client_id: googleClientId, callback: async ({ credential }) => {
      try { setSession(await api('/auth/google', { method: 'POST', auth: false, body: { credential } })); done(); } catch (er) { formErrors(er, form); }
    } });
    window.google.accounts.id.renderButton(slot, { theme: 'outline', size: 'large', width: 280 });
  };
  document.head.append(script);
}
