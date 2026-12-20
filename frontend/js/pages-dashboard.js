// Venue owner dashboard: one day at a glance, hour by hour. Walk-in and phone bookings are saved as
// BLOCKED rows, so the database constraint that stops double booking covers online and offline alike.
import { go, here, h, api, state, rupees, fmtDateTime, hourLabel, istToday, toast, spinner, empty, errorBox, field, tr } from './core.js';

const OFF = 'Offline: ';
const walkIn = (b) => { if (!b.note?.startsWith(OFF)) return null; const [name, phone, amount] = b.note.slice(OFF.length).split(' | '); return { name, phone, amount: +amount || 0 }; };
const kind = (b) => b.status === 'BLOCKED' ? (walkIn(b) ? 'offline' : 'closed') : b.status === 'PENDING_PAYMENT' ? 'waiting' : 'online';
const LABEL = { free: 'Free', online: 'Online', offline: 'Offline', waiting: 'Awaiting payment', closed: 'Closed' };
const who = (b) => walkIn(b)?.name || (b.status === 'BLOCKED' ? 'Closed by you' : b.hostName);
const at = (date, hour) => Date.parse(date + 'T00:00:00+05:30') + hour * 3600e3;

export async function dashboard(main) {
  if (!state.user) { sessionStorage.setItem('fieldin_after', '/dashboard'); go('/login'); return; }
  const root = h('div', { class: 'dash stack' }, spinner());
  main.replaceChildren(root);
  let venues;
  try { venues = (await api('/owner/venues')).venues; } catch (e) { root.replaceChildren(errorBox(e)); return; }
  const live = venues.filter((v) => v.status === 'APPROVED');
  if (!live.length) { root.replaceChildren(empty(venues.length ? 'Waiting for approval' : 'List your venue first', venues.length ? 'Your dashboard opens as soon as an admin approves your venue.' : 'Add your ground and we will review it.', h('a', { class: 'btn', href: '/owner' }, 'My venues'))); return; }

  let venue = live[0], date = istToday(), list = [], picked = null, seen = null;
  const stats = h('div', { class: 'dash-stats' }), days = h('div', { class: 'dash-days' }), grid = h('div', { class: 'dash-grid' }), panel = h('div', { 'aria-live': 'polite' }), recent = h('div', { class: 'card stack' });
  const updated = h('span', { class: 'small muted' });

  const load = async () => {
    const id = venue.id;
    try {
      const { bookings } = await api(`/owner/venues/${id}/bookings`);
      if (id !== venue.id) return;
      if (seen && bookings.some((b) => !seen.has(b.id) && b.status !== 'BLOCKED')) toast('New online booking received');
      seen = new Set(bookings.map((b) => b.id)); list = bookings;
      updated.textContent = `${tr('Updated')} ${new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;
      paint();
    } catch (e) { updated.textContent = e.message; }
  };
  const onHour = (hour) => list.find((b) => Date.parse(b.startsAt) < at(date, hour + 1) && Date.parse(b.endsAt) > at(date, hour));
  const act = async (path, method, body, done) => { try { await api(path, { method, body }); toast(done); picked = null; panel.replaceChildren(); await load(); } catch (e) { toast(e.message, true); await load(); } };

  function openSlot(hour) {
    picked = hour; paint();
    const b = onHour(hour), close = () => { picked = null; panel.replaceChildren(); paint(); };
    const shut = h('button', { type: 'button', class: 'btn ghost sm', onclick: close }, 'Close');
    if (b) {
      const w = walkIn(b), phone = w?.phone || (b.status === 'BLOCKED' ? '' : b.hostMobile);
      panel.replaceChildren(h('div', { class: 'card stack' },
        h('h3', null, who(b)), h('p', null, `${fmtDateTime(b.startsAt)} – ${fmtDateTime(b.endsAt)}`),
        h('p', { class: 'muted' }, `${tr(LABEL[kind(b)])}${b.status === 'BLOCKED' ? (w?.amount ? ` · ₹${w.amount}` : '') : ` · ${rupees(b.totalPaise)}`}`),
        phone && h('a', { href: 'tel:' + phone }, phone),
        h('div', { class: 'row' },
          b.status === 'BLOCKED' && h('button', { class: 'btn danger sm', onclick: () => confirm(tr('Cancel this and make the time free again?')) && act(`/owner/blocks/${b.id}`, 'DELETE', undefined, 'Slot is free again') }, 'Free this slot'),
          b.status === 'PENDING_PAYMENT' && b.paymentOption === 'ADVANCE' && [
            h('button', { class: 'btn sm', onclick: () => confirm(`${tr('Confirm only if this amount has reached your UPI account:')} ${rupees(b.advancePaise)}`) && act(`/owner/bookings/${b.id}/advance/confirm`, 'POST', undefined, 'Booking confirmed') }, 'Money received'),
            h('button', { class: 'btn outline sm', onclick: () => confirm(tr('Release this slot because the money has not arrived?')) && act(`/owner/bookings/${b.id}/advance/reject`, 'POST', undefined, 'Slot released') }, 'Not received')],
          shut)));
    } else {
      const name = h('input', { maxlength: 40, required: true, placeholder: 'Customer name' }), phone = h('input', { type: 'tel', maxlength: 15, pattern: '[0-9+ ]{10,15}', placeholder: 'Optional' });
      const hours = h('input', { type: 'number', min: 1, max: Math.min(12, venue.closeHour - hour), value: 1, required: true });
      const amount = h('input', { type: 'number', min: 0, max: 999999, value: venue.pricePerHourPaise / 100 });
      hours.oninput = () => { amount.value = (venue.pricePerHourPaise / 100) * (+hours.value || 1); };
      panel.replaceChildren(h('form', { class: 'card stack', onsubmit: (e) => {
        e.preventDefault();
        const note = OFF + [name.value.replace(/\|/g, ' ').trim(), phone.value.trim(), +amount.value || 0].join(' | ');
        act(`/owner/venues/${venue.id}/blocks`, 'POST', { date, startHour: hour, hours: +hours.value, note }, 'Offline booking saved');
      } },
        h('h3', null, `${tr('Book offline')}: ${hourLabel(hour)}`),
        h('div', { class: 'form-grid' }, field('Customer name', name), field('Mobile', phone), field('Hours', hours), field('Amount (₹)', amount)),
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit' }, 'Save booking'),
          h('button', { type: 'button', class: 'btn outline', onclick: () => act(`/owner/venues/${venue.id}/blocks`, 'POST', { date, startHour: hour, hours: +hours.value }, 'Time closed') }, 'Close for maintenance'), shut)));
    }
    panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function paint() {
    const today = istToday();
    days.replaceChildren(...Array.from({ length: 7 }, (_, i) => { const d = istToday(i); return h('button', { class: 'chip', 'aria-pressed': String(d === date), onclick: () => pick(d) }, i === 0 ? 'Today' : new Date(d + 'T12:00:00+05:30').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })); }),
      h('input', { type: 'date', min: today, value: date, 'aria-label': 'Pick another date', onchange: (e) => e.target.value && pick(e.target.value) }));
    let free = 0, booked = 0;
    const slots = [];
    for (let hour = venue.openHour; hour < venue.closeHour; hour++) {
      const b = onHour(hour), k = b ? kind(b) : 'free', past = at(date, hour + 1) <= Date.now();
      if (!b && !past) free++; else if (b && k !== 'closed') booked++;
      slots.push(h('button', { class: `dash-slot ${k}${past ? ' past' : ''}`, 'aria-pressed': String(picked === hour), disabled: past && !b, onclick: () => openSlot(hour) },
        h('b', null, hourLabel(hour)), h('span', null, past && !b ? 'Past' : LABEL[k]), b && h('small', null, who(b))));
    }
    grid.replaceChildren(...slots);
    const mine = list.filter((b) => at(date, 0) <= Date.parse(b.startsAt) && Date.parse(b.startsAt) < at(date, 24));
    const online = mine.filter((b) => kind(b) === 'online').reduce((s, b) => s + b.totalPaise, 0), cash = mine.reduce((s, b) => s + (walkIn(b)?.amount || 0), 0);
    stats.replaceChildren(...[['Hours booked', booked], ['Hours free', free], ['Online bookings', rupees(online)], ['Offline bookings', rupees(cash * 100)]].map(([l, n]) => h('div', { class: 'card' }, h('strong', null, String(n)), h('span', { class: 'muted small' }, l))));
    const latest = list.filter((b) => kind(b) !== 'closed').sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 8);
    recent.replaceChildren(h('h3', null, 'Recent bookings'), h('ul', { class: 'list' }, latest.length ? latest.map((b) => h('li', { class: 'row spread' }, h('span', null, h('b', null, who(b)), ` · ${fmtDateTime(b.startsAt)}`), h('span', { class: 'dash-tag ' + kind(b) }, LABEL[kind(b)]))) : h('li', { class: 'muted' }, 'No bookings yet. Tap a free hour to add one.')));
  }
  function pick(d) { date = d; picked = null; panel.replaceChildren(); paint(); }

  const insights = h('section', { class: 'card ai-ins', 'aria-label': 'AI insights' });
  const loadInsights = () => import('./pages-insights.js').then((m) => m.mountInsights(insights, venue)).catch(() => insights.replaceChildren());
  root.replaceChildren(
    h('div', { class: 'dash-head' }, h('div', null, h('h1', null, venue.name), updated),
      h('div', { class: 'row' },
        live.length > 1 && h('select', { 'aria-label': 'Venue', onchange: (e) => { venue = live.find((v) => v.id === e.target.value); seen = null; list = []; root.querySelector('h1').textContent = venue.name; pick(date); load(); loadInsights(); } }, live.map((v) => h('option', { value: v.id }, v.name))),
        h('button', { class: 'btn outline sm', onclick: load }, 'Refresh'), h('a', { class: 'btn ghost sm', href: '/owner' }, 'Venue settings'))),
    stats, days,
    h('p', { class: 'small muted' }, 'Tap a free hour to add a phone or walk-in booking. Players can no longer book that time online.'),
    grid, panel, recent, insights);
  await load(); loadInsights();
  const timer = setInterval(() => { if (!root.isConnected) clearInterval(timer); else if (!document.hidden) load(); }, 20000);
}
