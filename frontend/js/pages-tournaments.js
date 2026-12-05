// Community tournaments: browse, register a team (capacity enforced on the server), find missing players, or host your own.
import { h, api, state, rupees, fmtDateTime, hourLabel, istToday, toast, spinner, empty, errorBox, field } from './core.js';

const go = (hash) => { location.hash = hash; };
const needLogin = () => { sessionStorage.setItem('fieldin_after', location.hash); toast('Please log in first'); go('/login'); };

function card(t, refresh) {
  const pct = Math.round((t.teamsRegistered / t.maxTeams) * 100);
  const left = t.slotsLeft === 0 ? 'Full' : `${t.slotsLeft} slot${t.slotsLeft === 1 ? '' : 's'} left!`;
  const teamInput = h('input', { placeholder: 'Your team name', maxlength: 60, 'aria-label': 'Team name' });
  const form = h('div', { class: 'row', style: 'display:none;gap:8px;margin-top:10px' }, teamInput,
    h('button', { class: 'btn sm', onclick: async (e) => {
      const name = teamInput.value.trim(); if (name.length < 2) return toast('Enter a team name (at least 2 letters)', true);
      e.target.disabled = true;
      try { await api(`/tournaments/${t.id}/register`, { method: 'POST', body: { teamName: name } }); toast(`${name} is registered!`); refresh(); }
      catch (er) { toast(er.message, true); e.target.disabled = false; }
    } }, 'Confirm'));
  const act = [];
  if (t.myTeam) {
    act.push(h('span', { class: 'pill green' }, `Registered as ${t.myTeam}`),
      h('button', { class: 'btn outline sm', onclick: async () => { try { await api(`/tournaments/${t.id}/register`, { method: 'DELETE' }); toast('Team withdrawn'); refresh(); } catch (er) { toast(er.message, true); } } }, 'Withdraw'));
  } else if (t.slotsLeft === 0) act.push(h('button', { class: 'btn sm', disabled: true }, 'Full'));
  else act.push(h('button', { class: 'btn sm', onclick: () => { if (!state.user) return needLogin(); form.style.display = 'flex'; teamInput.focus(); } }, 'Register your team'));
  act.push(h('a', { class: 'btn ghost sm', href: '#/players?sport=' + t.sport.slug }, 'Find missing players'));
  if (t.isOrganizer) act.push(h('button', { class: 'btn danger sm', onclick: async () => {
    if (!confirm('Cancel this tournament? Registered teams will be notified.')) return;
    try { await api(`/tournaments/${t.id}/cancel`, { method: 'POST', body: {} }); toast('Tournament cancelled'); refresh(); } catch (er) { toast(er.message, true); } } }, 'Cancel'));
  return h('article', { class: 'card stack' },
    h('div', { class: 'row spread' }, h('span', { class: 'pill navy' }, t.sport.name), h('span', { class: 'small muted' }, `Hosted by ${t.organizerName}`)),
    h('h3', null, t.name),
    h('p', { class: 'muted', style: 'margin:0' }, `${fmtDateTime(t.startsAt)} · ${t.area}, ${t.city}`),
    h('p', { class: 'small', style: 'margin:0' }, t.entryFeePaise ? `Entry fee ${rupees(t.entryFeePaise)} per team, paid to the organiser` : 'Free entry'),
    t.description && h('p', { class: 'small muted', style: 'margin:0' }, t.description),
    h('div', null,
      h('div', { class: 'row spread small' }, h('b', null, `${t.teamsRegistered}/${t.maxTeams} teams registered`), h('b', { style: t.slotsLeft ? 'color:var(--amber,#B45309)' : '' }, left)),
      h('div', { class: 'cap-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': t.maxTeams, 'aria-valuenow': t.teamsRegistered, 'aria-label': `${t.teamsRegistered} of ${t.maxTeams} teams registered` }, h('i', { style: `width:${pct}%` }))),
    h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, act), form);
}

function hostForm(onDone) {
  const sport = h('select', { name: 'sport' }, state.sports.map((s) => h('option', { value: s.slug }, s.name)));
  const name = h('input', { name: 'name', maxlength: 120, placeholder: 'e.g. Weekend Football Cup' });
  const city = h('input', { name: 'city', value: state.user?.city || 'Jaipur' });
  const area = h('input', { name: 'area', value: state.user?.area || '', placeholder: 'e.g. Malviya Nagar' });
  const date = h('input', { type: 'date', name: 'date', value: istToday(), min: istToday() });
  const hour = h('select', { name: 'hour' }, Array.from({ length: 24 }, (_, i) => h('option', { value: i, selected: i === 9 }, hourLabel(i))));
  const teams = h('input', { type: 'number', name: 'maxTeams', min: 2, max: 64, value: 8 });
  const fee = h('input', { type: 'number', name: 'fee', min: 0, max: 50000, value: 0 });
  const msg = h('p', { class: 'alert err', style: 'display:none', role: 'alert' });
  return h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); msg.style.display = 'none';
    try {
      await api('/tournaments', { method: 'POST', body: { sport: sport.value, name: name.value.trim(), city: city.value.trim(), area: area.value.trim(), date: date.value, hour: Number(hour.value), maxTeams: Number(teams.value), entryFeePaise: Math.round(Number(fee.value || 0) * 100) } });
      toast('Tournament published'); onDone();
    } catch (er) { msg.textContent = er.message; msg.style.display = 'block'; }
  } },
    h('h3', null, 'Host a tournament'),
    field('Tournament name', name), h('div', { class: 'grid g2' }, field('Sport', sport), field('Area', area)),
    h('div', { class: 'grid g2' }, field('Date', date), field('Start time', hour)),
    h('div', { class: 'grid g2' }, field('Number of teams', teams), field('Entry fee per team (₹, paid to you directly)', fee)),
    msg, h('button', { class: 'btn', type: 'submit' }, 'Publish tournament'));
}

export async function tournaments(main, _p, query) {
  let sportSlug = query.get('sport') || '';
  const listBox = h('div', { class: 'grid g2' }, spinner(), spinner());
  const hostBox = h('div');
  const sportSel = h('select', { 'aria-label': 'Filter by sport', onchange: () => { sportSlug = sportSel.value; load(); } },
    h('option', { value: '' }, 'All sports'), state.sports.map((s) => h('option', { value: s.slug, selected: s.slug === sportSlug }, s.name)));
  async function load() {
    listBox.replaceChildren(spinner());
    try {
      const { tournaments: list } = await api('/tournaments' + (sportSlug ? '?sport=' + encodeURIComponent(sportSlug) : ''), { auth: !!state.user });
      listBox.replaceChildren(...(list.length ? list.map((t) => card(t, load)) : [empty('No upcoming tournaments', 'Be the first to host one in your area.', h('button', { class: 'btn sm', onclick: showHost }, 'Host a tournament'))]));
    } catch (e) { listBox.replaceChildren(errorBox(e)); }
  }
  function showHost() { if (!state.user) return needLogin(); hostBox.replaceChildren(hostForm(() => { hostBox.replaceChildren(); load(); })); hostBox.scrollIntoView({ behavior: 'smooth' }); }
  main.replaceChildren(
    h('div', { class: 'page-head row spread' }, h('div', null, h('h1', null, 'Tournaments'), h('p', null, 'Register your team, find missing players, or host your own.')), h('button', { class: 'btn', onclick: showHost }, 'Host a tournament')),
    hostBox, h('div', { class: 'row', style: 'margin:12px 0' }, sportSel), listBox);
  load();
}
