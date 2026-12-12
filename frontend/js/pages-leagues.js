// Seasonal leagues: browse, host, register a team, see the points table and fixtures; the organiser starts the league and enters scores.
import { go, here, h, api, state, toast, spinner, empty, errorBox, field, istToday } from './core.js';

const needLogin = () => { sessionStorage.setItem('fieldin_after', here()); toast('Please log in first'); go('/login'); };
const STATUS = { OPEN: 'Open for teams', ACTIVE: 'In progress', FINISHED: 'Finished', CANCELLED: 'Cancelled' };

function card(l) {
  return h('a', { class: 'card stack', href: '/league/' + l.id, style: 'text-decoration:none;color:inherit' },
    h('div', { class: 'row spread' }, h('span', { class: 'pill navy' }, l.sport.name), h('span', { class: 'pill' }, STATUS[l.status])),
    h('h3', null, l.name), h('p', { class: 'muted', style: 'margin:0' }, `Starts ${l.startsOn} · ${l.area}, ${l.city}`),
    h('p', { class: 'small', style: 'margin:0' }, h('b', null, `${l.teamsRegistered}/${l.maxTeams} teams`), l.status === 'OPEN' && l.slotsLeft ? ` · ${l.slotsLeft} left` : ''));
}

function hostForm(onDone) {
  const name = h('input', { name: 'name', maxlength: 100, placeholder: 'e.g. Mansarovar Winter League' });
  const sport = h('select', { name: 'sport' }, state.sports.map((s) => h('option', { value: s.slug }, s.name)));
  const city = h('input', { name: 'city', value: state.user?.city || 'Jaipur' }); const area = h('input', { name: 'area', value: state.user?.area || '', placeholder: 'e.g. Mansarovar' });
  const date = h('input', { type: 'date', name: 'startsOn', value: istToday(), min: istToday() }); const teams = h('input', { type: 'number', name: 'maxTeams', min: 2, max: 32, value: 8 });
  const msg = h('p', { class: 'alert err', style: 'display:none', role: 'alert' });
  return h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); msg.style.display = 'none';
    try { const { league } = await api('/leagues', { method: 'POST', body: { name: name.value.trim(), sport: sport.value, city: city.value.trim(), area: area.value.trim(), startsOn: date.value, maxTeams: Number(teams.value) } }); toast('League published'); onDone(league); }
    catch (er) { msg.textContent = er.message; msg.style.display = 'block'; }
  } }, h('h3', null, 'Host a league'), h('p', { class: 'small muted' }, 'Every team plays every other team once. A win is 3 points, a draw 1.'),
  field('League name', name), h('div', { class: 'grid g2' }, field('Sport', sport), field('Area', area)), h('div', { class: 'grid g2' }, field('Start date', date), field('Number of teams', teams)),
  msg, h('button', { class: 'btn', type: 'submit' }, 'Publish league'));
}

export async function leagues(main, _p, query) {
  let sportSlug = query.get('sport') || ''; const listBox = h('div', { class: 'grid g2' }, spinner(), spinner()); const hostBox = h('div');
  const sportSel = h('select', { 'aria-label': 'Filter by sport', onchange: () => { sportSlug = sportSel.value; load(); } }, h('option', { value: '' }, 'All sports'), state.sports.map((s) => h('option', { value: s.slug, selected: s.slug === sportSlug }, s.name)));
  async function load() {
    listBox.replaceChildren(spinner());
    try { const { leagues: list } = await api('/leagues' + (sportSlug ? '?sport=' + encodeURIComponent(sportSlug) : ''), { auth: !!state.user });
      listBox.replaceChildren(...(list.length ? list.map(card) : [empty('No leagues yet', 'Host the first one in your area.', h('button', { class: 'btn sm', onclick: showHost }, 'Host a league'))])); }
    catch (e) { listBox.replaceChildren(errorBox(e)); }
  }
  function showHost() { if (!state.user) return needLogin(); hostBox.replaceChildren(hostForm((l) => go('/league/' + l.id))); hostBox.scrollIntoView({ behavior: 'smooth' }); }
  main.replaceChildren(h('div', { class: 'page-head row spread' }, h('div', null, h('h1', null, 'Leagues in Jaipur'), h('p', null, 'Play a full season: fixtures, results and a live points table.')), h('button', { class: 'btn', onclick: showHost }, 'Host a league')),
    hostBox, h('div', { class: 'row', style: 'margin:12px 0' }, sportSel), listBox);
  load();
}

export async function leagueDetail(main, p) {
  main.replaceChildren(spinner());
  const call = async (path, method, body, ok) => { try { await api(`/leagues/${p.id}${path}`, { method, body: body ?? (method === 'POST' ? {} : undefined) }); if (ok) toast(ok); load(); } catch (er) { toast(er.message, true); } };
  async function load() {
    try {
      const { league: l } = await api('/leagues/' + p.id, { auth: !!state.user });
      const teamInput = h('input', { placeholder: 'Your team name', maxlength: 60, 'aria-label': 'Team name' });
      const act = [];
      if (l.status === 'OPEN') {
        if (l.myTeam) act.push(h('span', { class: 'pill green' }, `Registered as ${l.myTeam}`), h('button', { class: 'btn outline sm', onclick: () => call('/register', 'DELETE', undefined, 'Team withdrawn') }, 'Withdraw'));
        else if (!l.slotsLeft) act.push(h('button', { class: 'btn sm', disabled: true }, 'Full'));
        else act.push(teamInput, h('button', { class: 'btn sm', onclick: () => { if (!state.user) return needLogin(); const n = teamInput.value.trim(); if (n.length < 2) return toast('Enter a team name (at least 2 letters)', true); call('/register', 'POST', { teamName: n }, `${n} is registered!`); } }, 'Register your team'));
        if (l.isOrganizer) act.push(h('button', { class: 'btn sm', onclick: () => confirm('Make the fixtures now? Nobody can join or withdraw after this.') && call('/start', 'POST', undefined, 'League started') }, 'Start league'));
      }
      if (l.isOrganizer && ['OPEN', 'ACTIVE'].includes(l.status)) act.push(h('button', { class: 'btn danger sm', onclick: () => confirm('Cancel this league?') && call('/cancel', 'POST', undefined, 'League cancelled') }, 'Cancel league'));
      const table = h('div', { style: 'overflow-x:auto' }, h('table', { class: 'table' }, h('thead', null, h('tr', null, ['#', 'Team', 'P', 'W', 'D', 'L', 'GD', 'Pts'].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', null, l.table.map((r, i) => h('tr', null, h('td', null, i + 1), h('td', null, r.teamName), h('td', null, r.played), h('td', null, r.won), h('td', null, r.drawn), h('td', null, r.lost), h('td', null, r.gd), h('td', null, h('b', null, r.points)))))));
      const rounds = [...new Set(l.matches.map((m) => m.round))];
      const fixtures = rounds.map((rd) => h('div', { class: 'card stack' }, h('h3', null, `Round ${rd}`), l.matches.filter((m) => m.round === rd).map((m) => {
        const hs = h('input', { type: 'number', min: 0, max: 99, value: m.homeScore ?? '', 'aria-label': `${m.home} score`, style: 'width:64px' }); const as = h('input', { type: 'number', min: 0, max: 99, value: m.awayScore ?? '', 'aria-label': `${m.away} score`, style: 'width:64px' });
        return h('div', { class: 'row spread', style: 'gap:8px;flex-wrap:wrap' }, h('span', null, `${m.home} vs ${m.away}`),
          l.isOrganizer && l.status === 'ACTIVE' ? h('span', { class: 'row', style: 'gap:6px' }, hs, as, h('button', { class: 'btn sm', onclick: () => { if (hs.value === '' || as.value === '') return toast('Enter both scores', true); call(`/matches/${m.id}/result`, 'POST', { homeScore: Number(hs.value), awayScore: Number(as.value) }, 'Result saved'); } }, 'Save'))
            : h('b', null, m.played ? `${m.homeScore} - ${m.awayScore}` : 'To play'));
      })));
      main.replaceChildren(h('a', { href: '/leagues', class: 'small' }, '← All leagues'),
        h('div', { class: 'card stack', style: 'margin-top:10px' }, h('div', { class: 'row spread' }, h('span', { class: 'pill navy' }, l.sport.name), h('span', { class: 'pill' }, STATUS[l.status])),
          h('h1', null, l.name), h('p', { class: 'muted', style: 'margin:0' }, `Starts ${l.startsOn} · ${l.area}, ${l.city} · hosted by ${l.organizerName}`),
          l.description && h('p', null, l.description), h('p', { class: 'small' }, `${l.teamsRegistered}/${l.maxTeams} teams · 3 points for a win, 1 for a draw`), h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, act)),
        h('h2', { style: 'margin-top:18px' }, 'Table'), l.teams.length ? table : h('p', { class: 'muted' }, 'No teams yet.'),
        fixtures.length ? [h('h2', { style: 'margin-top:18px' }, 'Fixtures'), h('div', { class: 'stack' }, fixtures)] : null);
    } catch (e) { main.replaceChildren(errorBox(e)); }
  }
  load();
}
