// Open pickup games, skill ratings, weather chips, Live Cam and turf quality.
import { icon } from './icons.js';
import { go, here, h, api, state, toast, spinner, empty, errorBox, field, fmtDateTime, cap } from './core.js';

const needLogin = () => { sessionStorage.setItem('fieldin_after', here()); toast('Please log in first'); go('/login'); };
const sportName = (s) => cap((s || '').replace('-', ' '));

// ---------- weather ----------
const weatherCache = new Map();
export const loadWeather = (key, qs) => { if (!weatherCache.has(key)) weatherCache.set(key, api('/weather?' + qs, { auth: false }).catch(() => ({ available: false }))); return weatherCache.get(key); };
const PLAY_LABEL = { good: 'Good to play', wet: 'Damp surface', rain: 'Rain likely' };
const PLAY_CLASS = { good: 'green', wet: 'amber', rain: 'red' };

/** A small chip that fills itself in. Indoor venues show nothing, and nothing is shown if the weather service is down. */
export function weatherChip(v) {
  const chip = h('span', { class: 'pill', hidden: true });
  if (v.isOutdoor === false) return chip;
  const qs = v.lat != null && v.lng != null ? `lat=${v.lat}&lng=${v.lng}` : 'city=' + encodeURIComponent(v.city || 'Jaipur');
  loadWeather(qs, qs).then((w) => {
    if (!w.available) return;
    chip.hidden = false; chip.className = 'pill ' + PLAY_CLASS[w.playability];
    chip.textContent = `${w.tempC}°C · ${PLAY_LABEL[w.playability]}`;
    chip.title = `${w.condition}. ${w.rainChancePct}% chance of rain soon.`;
  });
  return chip;
}

export const liveBadge = () => h('span', { class: 'live-badge', 'aria-label': 'Live camera available' }, h('i', { 'aria-hidden': 'true' }), 'LIVE CAM');
export const turfStars = (n) => h('span', { class: 'pill with-ico', title: `Turf quality ${n} out of 5, rated by the owner`, 'aria-label': `Turf quality ${n} out of 5` }, icon('sprout'), Array.from({ length: 5 }, (_, i) => icon('star', { filled: i < n })));

/** Venue page block: weather, turf quality, indoor/outdoor and the Live Cam button. */
export function venueLiveBlock(v) {
  const wBox = h('div', { class: 'row' });
  const rows = [wBox];
  const w = weatherChip(v); if (v.isOutdoor !== false) wBox.append(w);
  wBox.append(h('span', { class: 'pill' }, v.isOutdoor === false ? 'Indoor' : 'Outdoor'));
  if (v.turfQuality) wBox.append(turfStars(v.turfQuality));
  if (v.liveCam) {
    rows.push(h('button', { class: 'btn outline sm', type: 'button', onclick: async (e) => {
      if (!state.user) return needLogin();
      e.target.disabled = true;
      try { const { url } = await api(`/venues/${v.id}/live-cam`); window.open(url, '_blank', 'noopener,noreferrer'); }
      catch (er) { toast(er.message, true); } finally { e.target.disabled = false; }
    } }, liveBadge(), h('span', { cls: 'u-391ef1' }, 'Watch live now')));
  }
  return h('div', { class: 'stack', cls: 'u-56f435' }, rows);
}

// ---------- owner settings ----------
export function liveSettings(v) {
  const cam = h('input', { type: 'url', placeholder: 'https://… link to your camera or YouTube live', maxlength: 500 });
  const outdoor = h('select', null, h('option', { value: 'yes', selected: v.isOutdoor !== false }, 'Outdoor (open sky)'), h('option', { value: 'no', selected: v.isOutdoor === false }, 'Indoor (covered)'));
  const quality = h('select', null, h('option', { value: '' }, 'Not rated'), [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: v.turfQuality === n }, `${n} of 5`)));
  const lat = h('input', { type: 'number', step: 'any', placeholder: 'e.g. 26.9124', value: v.lat ?? '' }), lng = h('input', { type: 'number', step: 'any', placeholder: 'e.g. 75.7873', value: v.lng ?? '' });
  const msg = h('p', { class: 'small muted', 'aria-live': 'polite' }, v.liveCam ? 'A live camera link is saved. Leave the box empty to keep it, or type a new link.' : 'No live camera yet.');
  const save = async (extra = {}) => {
    const body = { isOutdoor: outdoor.value === 'yes', turfQuality: quality.value ? Number(quality.value) : null, ...extra };
    if (cam.value.trim()) body.liveCamUrl = cam.value.trim();
    if (lat.value !== '' && lng.value !== '') { body.lat = Number(lat.value); body.lng = Number(lng.value); }
    try { await api(`/owner/venues/${v.id}/live`, { method: 'PUT', body }); toast('Saved'); if (body.liveCamUrl !== undefined) { v.liveCam = !!body.liveCamUrl; msg.textContent = v.liveCam ? 'A live camera link is saved.' : 'Live camera is off.'; cam.value = ''; } }
    catch (e) { toast(e.message, true); }
  };
  const box = h('details', { class: 'manage' }, h('summary', null, 'Live Cam, turf quality and weather'),
    h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, 'A live camera link lets players check the crowd before they book. Only logged-in players see the link. Weather shows on outdoor venues.'),
      h('div', { class: 'form-grid' }, field('Ground type', outdoor), field('Turf quality (your honest rating)', quality)),
      field('Live camera link (https)', cam),
      h('div', { class: 'form-grid' }, field('Latitude (optional)', lat), field('Longitude (optional)', lng)),
      msg,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => save() }, 'Save'),
        h('button', { class: 'btn outline', type: 'button', onclick: () => save({ liveCamUrl: null }) }, 'Turn live camera off'))));
  return box;
}

// ---------- ratings ----------
export async function ratingsBlock(userId) {
  const box = h('div', { class: 'card stack' }, h('h3', null, 'Skill rating'));
  try {
    const { ratings } = await api(`/players/${userId}/ratings`, { auth: false });
    if (!ratings.length) box.append(h('p', { class: 'muted' }, 'No rated games yet. Play an open game and your rating starts at 1000.'));
    else box.append(h('div', { class: 'row' }, ratings.map((r) => h('div', { class: 'rating-tile' },
      h('b', null, String(r.rating)), h('span', { class: 'small' }, sportName(r.sport.slug)), h('span', { class: 'small muted' }, r.provisional ? `${r.games} games · still settling` : `${r.games} games`)))));
  } catch (e) { box.append(errorBox(e)); }
  return box;
}

// ---------- open pickup games ----------
function mapView(games) {
  const pts = games.filter((g) => g.lat != null && g.lng != null);
  if (!pts.length) return null;
  const lats = pts.map((g) => g.lat), lngs = pts.map((g) => g.lng);
  const minLa = Math.min(...lats), maxLa = Math.max(...lats), minLn = Math.min(...lngs), maxLn = Math.max(...lngs);
  const sx = (n) => 30 + (maxLn === minLn ? 0.5 : (n - minLn) / (maxLn - minLn)) * 340, sy = (n) => 170 - (maxLa === minLa ? 0.5 : (n - minLa) / (maxLa - minLa)) * 140;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 400 200'); svg.setAttribute('class', 'pickup-map'); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Map of ${pts.length} open games. Each dot is a game.`);
  for (const g of pts) {
    const a = document.createElementNS(NS, 'a'); a.setAttribute('href', '/pickup/' + g.id);
    const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', sx(g.lng)); c.setAttribute('cy', sy(g.lat)); c.setAttribute('r', 9);
    const t = document.createElementNS(NS, 'title'); t.textContent = `${g.title} · ${g.placeName}`;
    c.append(t); a.append(c); svg.append(a);
  }
  return svg;
}

function gameCard(g) {
  const full = g.spotsLeft === 0;
  return h('article', { class: 'card stack' },
    h('div', { class: 'row spread' }, h('span', { class: 'pill navy' }, g.sport.name), g.womenOnly && h('span', { class: 'pill' }, 'Women-only'), h('span', { class: 'pill ' + (full ? 'red' : 'green') }, full ? 'Full' : `${g.spotsLeft} spot${g.spotsLeft === 1 ? '' : 's'} left`)),
    h('h3', { cls: 'u-116966' }, g.title),
    h('div', { class: 'muted small' }, `${g.placeName}, ${g.area}, ${g.city}`),
    h('div', { class: 'row small' }, h('span', { class: 'with-ico' }, icon('clock'), fmtDateTime(g.startsAt)), h('span', { class: 'with-ico' }, icon('users'), `${g.players}/${g.maxPlayers}`), h('span', null, `Avg rating ${g.avgRating}`)),
    h('a', { class: 'btn sm', href: '/pickup/' + g.id }, g.joined ? 'Open game' : full ? 'See game' : 'View and join'));
}

export async function pickup(main, _p, query) {
  const sport = h('select', { 'aria-label': 'Sport' }, h('option', { value: '' }, 'Any sport'), state.sports.map((s) => h('option', { value: s.slug, selected: query?.sport === s.slug }, s.name)));
  const city = h('input', { value: query?.city || state.user?.city || 'Jaipur', placeholder: 'City', 'aria-label': 'City' });
  const list = h('div', { class: 'grid g2' }, spinner()), mapBox = h('div');
  const load = async () => {
    list.replaceChildren(spinner());
    try {
      const qs = new URLSearchParams(); if (sport.value) qs.set('sport', sport.value); if (city.value.trim()) qs.set('city', city.value.trim());
      const { games } = await api('/pickup?' + qs, { auth: !!state.access });
      const m = mapView(games); mapBox.replaceChildren(...(m ? [h('div', { class: 'card stack' }, h('h3', { cls: 'u-116966' }, 'Games on the map'), m, h('p', { class: 'small muted' }, 'Tap a dot to open that game. Positions are relative to each other.'))] : []));
      list.replaceChildren(...(games.length ? games.map(gameCard) : [empty('No open games right now', 'Be the first: post a walk-in game at your nearest ground or park.', h('button', { class: 'btn sm', onclick: () => form.scrollIntoView({ behavior: 'smooth' }) }, 'Post a game'))]));
    } catch (e) { list.replaceChildren(errorBox(e)); }
  };
  sport.addEventListener('change', load); city.addEventListener('change', load);

  const f = { sport: h('select', { name: 'sport' }, state.sports.map((s) => h('option', { value: s.slug }, s.name))), title: h('input', { maxlength: 80, placeholder: 'e.g. Sunday morning football' }),
    place: h('input', { maxlength: 120, placeholder: 'e.g. Central Park, near Gate 2' }), area: h('input', { maxlength: 80, value: state.user?.area || '' }), city: h('input', { maxlength: 80, value: state.user?.city || 'Jaipur' }),
    when: h('input', { type: 'datetime-local' }), size: h('input', { type: 'number', min: 2, max: 30, value: 10 }), notes: h('textarea', { rows: 2, maxlength: 300, placeholder: 'Bring water. Meet near the main gate.' }), women: h('input', { type: 'checkbox' }) };
  const form = h('form', { class: 'card stack', onsubmit: async (e) => {
    e.preventDefault(); if (!state.user) return needLogin();
    if (!f.when.value) return toast('Choose the date and time', true);
    const btn = e.submitter; if (btn) btn.disabled = true;
    try {
      const { game } = await api('/pickup', { method: 'POST', body: { sport: f.sport.value, title: f.title.value.trim(), placeName: f.place.value.trim(), city: f.city.value.trim(), area: f.area.value.trim(), startsAt: new Date(f.when.value + ':00+05:30').toISOString(), maxPlayers: Number(f.size.value), womenOnly: f.women.checked, notes: f.notes.value.trim() || undefined } });
      toast('Game posted'); go('/pickup/' + game.id);
    } catch (er) { toast(er.message, true); if (btn) btn.disabled = false; }
  } }, h('h3', null, 'Post a game'), h('p', { class: 'muted small' }, 'For open walk-in games at public grounds and parks. Anyone nearby can join. Times are India time.'),
    h('div', { class: 'form-grid' }, field('Sport', f.sport), field('Game title', f.title), field('Place', f.place), field('Area', f.area), field('City', f.city), field('Date and time', f.when), field('Players needed in total', f.size)),
    h('label', { class: 'row small' }, f.women, ' Women-only game (only players who set Gender to Female on their profile can join; this is self-declared, not verified)'),
    field('Notes (optional)', f.notes), h('button', { class: 'btn', type: 'submit' }, 'Post game'));

  main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, 'Open games near you'), h('p', null, 'Walk-in games at public grounds and parks. Join one, or post your own.')),
    h('div', { class: 'card' }, h('div', { class: 'form-grid' }, field('Sport', sport), field('City', city))), mapBox, list, form);
  load();
}

export async function pickupDetail(main, { id }) {
  main.replaceChildren(spinner());
  const render = async () => {
    let g; try { g = (await api('/pickup/' + id, { auth: !!state.access })).game; } catch (e) { return main.replaceChildren(errorBox(e)); }
    const act = async (path, opts, okMsg) => { try { await api(`/pickup/${id}${path}`, opts); if (okMsg) toast(okMsg); render(); } catch (e) { toast(e.message, true); } };
    const open = g.status === 'OPEN', started = new Date(g.startsAt) <= new Date();
    const teams = ['A', 'B'].map((t) => ({ t, p: g.roster.filter((x) => x.team === t) }));
    const hasTeams = g.roster.length > 0 && g.roster.every((x) => x.team);
    const buttons = [];
    if (open && !g.joined) buttons.push(h('button', { class: 'btn', disabled: g.spotsLeft === 0, onclick: () => { if (!state.user) return needLogin(); act('/join', { method: 'POST' }, 'You are in!'); } }, g.spotsLeft === 0 ? 'Game is full' : 'Join this game'));
    if (open && g.joined && !g.isHost) buttons.push(h('button', { class: 'btn outline', onclick: () => act('/join', { method: 'DELETE' }, 'You left the game') }, 'Leave game'));
    if (open && g.isHost) {
      buttons.push(h('button', { class: 'btn', disabled: g.players < 2, onclick: () => act('/balance', { method: 'POST', body: {} }, 'Teams made by skill rating') }, hasTeams ? 'Balance teams again' : 'Balance teams'));
      buttons.push(h('button', { class: 'btn danger sm', onclick: () => { if (confirm('Cancel this game? Players will be told.')) act('/cancel', { method: 'POST', body: {} }, 'Game cancelled'); } }, 'Cancel game'));
    }
    const result = open && g.isHost && started && hasTeams && g.players >= 4 && h('div', { class: 'card stack' }, h('h3', null, 'Who won?'), h('p', { class: 'muted small' }, 'This updates everyone\'s skill rating. You can only do it once.'),
      h('div', { class: 'row' }, [['A', 'Team A won'], ['B', 'Team B won'], ['D', 'Draw']].map(([r, l]) => h('button', { class: 'btn outline sm', onclick: () => { if (confirm('Save this result? It cannot be changed.')) act('/result', { method: 'POST', body: { result: r } }, 'Ratings updated'); } }, l))));
    const player = (p) => h('li', null, h('a', { href: '/player/' + p.userId }, p.name), h('span', { class: 'small muted' }, ` · rating ${p.rating}`));
    main.replaceChildren(h('a', { href: '/pickup', class: 'small back' }, icon('arrow-left'), 'All open games'),
      h('div', { class: 'card stack', cls: 'u-56f435' },
        h('div', { class: 'row spread' }, h('span', { class: 'pill navy' }, g.sport.name), g.womenOnly && h('span', { class: 'pill' }, 'Women-only'), h('span', { class: 'pill ' + (g.status === 'OPEN' ? 'green' : g.status === 'DONE' ? 'navy' : 'red') }, g.status === 'OPEN' ? 'Open' : g.status === 'DONE' ? 'Finished' : 'Cancelled')),
        h('h2', { cls: 'u-116966' }, g.title), h('p', { class: 'muted' }, `${g.placeName}, ${g.area}, ${g.city}`),
        h('div', { class: 'row' }, h('span', { class: 'with-ico' }, icon('clock'), fmtDateTime(g.startsAt)), h('span', { class: 'with-ico' }, icon('users'), `${g.players}/${g.maxPlayers}`), h('span', null, `Hosted by ${g.hostName}`)),
        g.lat != null && h('a', { class: 'small', target: '_blank', rel: 'noopener', href: `https://www.openstreetmap.org/?mlat=${g.lat}&mlon=${g.lng}#map=17/${g.lat}/${g.lng}` }, 'Open in map'),
        g.notes && h('p', null, g.notes),
        g.status === 'DONE' && h('div', { class: 'alert info' }, g.result === 'D' ? 'Result: draw.' : `Result: Team ${g.result} won.`),
        h('div', { class: 'row' }, buttons)),
      result,
      h('div', { class: 'card stack' }, h('h3', null, 'Players'),
        hasTeams ? h('div', { class: 'grid g2' }, teams.map(({ t, p }) => h('div', null, h('b', null, `Team ${t}`), h('span', { class: 'small muted' }, ` · total ${p.reduce((s, x) => s + x.rating, 0)}`), h('ul', null, p.map(player)))))
          : h('ul', null, g.roster.map(player)),
        !hasTeams && open && h('p', { class: 'small muted' }, g.isHost ? 'Tap "Balance teams" when everyone has arrived.' : 'The host splits players into fair teams by skill rating.')));
  };
  render();
}
