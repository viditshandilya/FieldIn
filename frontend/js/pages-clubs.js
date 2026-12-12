// Clubs and societies: browse, create, join and leave standing groups.
import { go, here, h, api, state, fmtDateTime, toast, spinner, empty, errorBox, field } from './core.js';

const needLogin = () => { sessionStorage.setItem('fieldin_after', here()); toast('Please log in first'); go('/login'); };
const kindLabel = (k) => (k === 'SOCIETY' ? 'Society' : 'Club');

function card(c) {
  return h('a', { class: 'card stack', href: '/club/' + c.id, style: 'text-decoration:none;color:inherit' },
    h('div', { class: 'row spread' }, h('span', { class: 'pill navy' }, kindLabel(c.kind)), c.sport && h('span', { class: 'pill' }, c.sport.name)),
    h('h3', null, c.name),
    h('p', { class: 'muted', style: 'margin:0' }, `${c.area}, ${c.city}`),
    c.description && h('p', { class: 'small muted', style: 'margin:0' }, c.description.length > 140 ? c.description.slice(0, 137) + '…' : c.description),
    h('p', { class: 'small', style: 'margin:0' }, h('b', null, `${c.members} member${c.members === 1 ? '' : 's'}`), c.isMember ? ' · You are in' : ''));
}

function createForm(onDone) {
  const kind = h('select', { name: 'kind' }, h('option', { value: 'CLUB' }, 'Club'), h('option', { value: 'SOCIETY' }, 'Society (housing society, college, office)'));
  const sport = h('select', { name: 'sport' }, h('option', { value: '' }, 'Any sport'), state.sports.map((s) => h('option', { value: s.slug }, s.name)));
  const name = h('input', { name: 'name', maxlength: 80, placeholder: 'e.g. Malviya Nagar Weekend Cricket' });
  const city = h('input', { name: 'city', value: state.user?.city || 'Jaipur' });
  const area = h('input', { name: 'area', value: state.user?.area || '', placeholder: 'e.g. Malviya Nagar' });
  const desc = h('textarea', { name: 'description', maxlength: 1000, rows: 3, placeholder: 'What do you play, when, and who can join?' });
  const msg = h('p', { class: 'alert err', style: 'display:none', role: 'alert' });
  return h('form', { class: 'card stack', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); msg.style.display = 'none';
    try {
      const { club } = await api('/clubs', { method: 'POST', body: { kind: kind.value, name: name.value.trim(), sport: sport.value || undefined, city: city.value.trim(), area: area.value.trim(), description: desc.value.trim() || undefined } });
      toast('Club created'); onDone(club);
    } catch (er) { msg.textContent = er.message; msg.style.display = 'block'; }
  } }, h('h3', null, 'Start a club or society'),
  field('Name', name), h('div', { class: 'grid g2' }, field('Type', kind), field('Sport', sport)), h('div', { class: 'grid g2' }, field('Area', area), field('City', city)),
  field('About', desc), msg, h('button', { class: 'btn', type: 'submit' }, 'Create'));
}

export async function clubs(main, _p, query) {
  let sportSlug = query.get('sport') || '', kindSel = query.get('kind') || '', text = query.get('q') || '';
  const listBox = h('div', { class: 'grid g2' }, spinner(), spinner()); const formBox = h('div');
  const sportEl = h('select', { 'aria-label': 'Filter by sport', onchange: () => { sportSlug = sportEl.value; load(); } }, h('option', { value: '' }, 'All sports'), state.sports.map((s) => h('option', { value: s.slug, selected: s.slug === sportSlug }, s.name)));
  const kindEl = h('select', { 'aria-label': 'Club or society', onchange: () => { kindSel = kindEl.value; load(); } }, h('option', { value: '' }, 'Clubs and societies'), h('option', { value: 'CLUB', selected: kindSel === 'CLUB' }, 'Clubs'), h('option', { value: 'SOCIETY', selected: kindSel === 'SOCIETY' }, 'Societies'));
  const qEl = h('input', { type: 'search', placeholder: 'Search by name or area', value: text, 'aria-label': 'Search clubs', onchange: () => { text = qEl.value.trim(); load(); } });
  async function load() {
    listBox.replaceChildren(spinner());
    const p = new URLSearchParams(); if (sportSlug) p.set('sport', sportSlug); if (kindSel) p.set('kind', kindSel); if (text) p.set('q', text);
    try {
      const { clubs: list } = await api('/clubs' + (p.toString() ? '?' + p : ''), { auth: !!state.user });
      listBox.replaceChildren(...(list.length ? list.map(card) : [empty('No clubs found', 'Start the first one in your area.', h('button', { class: 'btn sm', onclick: showForm }, 'Start a club'))]));
    } catch (e) { listBox.replaceChildren(errorBox(e)); }
  }
  function showForm() { if (!state.user) return needLogin(); formBox.replaceChildren(createForm((c) => go('/club/' + c.id))); formBox.scrollIntoView({ behavior: 'smooth' }); }
  main.replaceChildren(h('div', { class: 'page-head row spread' }, h('div', null, h('h1', null, 'Clubs and societies in Jaipur'), h('p', null, 'Join a regular group for your sport, or start one for your colony, college or office.')), h('button', { class: 'btn', onclick: showForm }, 'Start a club')),
    formBox, h('div', { class: 'row', style: 'margin:12px 0;gap:8px;flex-wrap:wrap' }, qEl, sportEl, kindEl), listBox);
  load();
}

export async function clubDetail(main, p) {
  main.replaceChildren(spinner());
  async function load() {
    try {
      const { club: c } = await api('/clubs/' + p.id, { auth: !!state.user });
      const act = [];
      if (c.isOwner) act.push(h('button', { class: 'btn danger sm', onclick: async () => { if (!confirm('Close this club? Members will no longer see it.')) return; try { await api(`/clubs/${c.id}/close`, { method: 'POST', body: {} }); toast('Club closed'); go('/clubs'); } catch (er) { toast(er.message, true); } } }, 'Close club'));
      else if (c.isMember) act.push(h('button', { class: 'btn outline sm', onclick: async () => { try { await api(`/clubs/${c.id}/join`, { method: 'DELETE' }); toast('You left the club'); load(); } catch (er) { toast(er.message, true); } } }, 'Leave'));
      else act.push(h('button', { class: 'btn sm', onclick: async () => { if (!state.user) return needLogin(); try { await api(`/clubs/${c.id}/join`, { method: 'POST', body: {} }); toast('Welcome to the club!'); load(); } catch (er) { toast(er.message, true); } } }, 'Join'));
      if (c.sport) act.push(h('a', { class: 'btn ghost sm', href: '/venues?sport=' + c.sport.slug }, `Book a ${c.sport.name} venue`));
      main.replaceChildren(h('a', { href: '/clubs', class: 'small' }, '← All clubs'),
        h('div', { class: 'card stack', style: 'margin-top:10px' },
          h('div', { class: 'row spread' }, h('span', { class: 'pill navy' }, kindLabel(c.kind)), c.sport && h('span', { class: 'pill' }, c.sport.name)),
          h('h1', null, c.name), h('p', { class: 'muted', style: 'margin:0' }, `${c.area}, ${c.city} · started by ${c.ownerName} · ${fmtDateTime(c.createdAt)}`),
          c.description && h('p', null, c.description), h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, act)),
        h('h2', { style: 'margin-top:18px' }, `${c.members} member${c.members === 1 ? '' : 's'}`),
        h('ul', { class: 'stack small' }, c.memberList.map((m) => h('li', null, m.name, m.role === 'OWNER' ? ' (owner)' : ''))));
    } catch (e) { main.replaceChildren(errorBox(e)); }
  }
  load();
}
