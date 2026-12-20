// Owner "AI insights": a demand heat map and plain-language actions, computed on the server from 4 weeks of real bookings.
import { h, api, rupees, errorBox } from './core.js';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const lvl = (p) => (p <= 0 ? 0 : p <= 25 ? 1 : p <= 50 ? 2 : p <= 75 ? 3 : 4);
const hr = (n) => `${((n + 11) % 12) + 1}${n < 12 ? 'a' : 'p'}`;
const SIGN = { fill: 'Fill the gaps', price: 'Price', day: 'Quiet day', trend: 'Trend', good: 'Good news' };

export async function mountInsights(host, venue) {
  host.replaceChildren(h('h3', null, 'AI insights'), h('div', { class: 'skeleton', 'aria-label': 'Reading your bookings' }));
  let d;
  try { d = await api(`/ai/owner-insights/${venue.id}`); } catch (e) { host.replaceChildren(h('h3', null, 'AI insights'), errorBox(e)); return; }
  const brief = h('p', { class: 'ai-ins-brief', 'aria-live': 'polite' });
  const briefBtn = h('button', { class: 'btn outline sm', type: 'button', onclick: async () => {
    briefBtn.disabled = true; brief.textContent = 'Writing your briefing…';
    try { const r = await api(`/ai/owner-insights/${venue.id}?narrate=1`); brief.textContent = r.briefing || d.headline; } catch (e) { brief.textContent = e.message; }
    briefBtn.disabled = false;
  } }, 'Write my briefing');
  const table = h('table', { class: 'ai-heat' },
    h('caption', { class: 'sr-only' }, 'How full each hour was over the last 4 weeks, by weekday'),
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), d.hours.map((x) => h('th', { scope: 'col' }, hr(x))))),
    h('tbody', null, d.heat.map((row, dow) => h('tr', null, h('th', { scope: 'row' }, DAYS[dow]),
      row.map((p, k) => h('td', { class: 'lv' + lvl(p), title: `${DAYS[dow]} ${hr(d.hours[k])}: ${p}% full` }, p ? String(p) : ''))))));
  host.replaceChildren(
    h('div', { class: 'row spread' }, h('h3', null, 'AI insights'), briefBtn),
    h('p', { class: 'ai-ins-head' }, d.headline), brief,
    h('div', { class: 'ai-ins-stats' }, [['Booked hours', d.bookings], ['Average fill', d.occupancyPct + '%'], ['Revenue, 4 weeks', rupees(d.revenueRupees * 100)]].map(([l, n]) => h('div', null, h('strong', null, String(n)), h('span', { class: 'muted small' }, l)))),
    h('div', { class: 'ai-heat-wrap' }, table),
    h('p', { class: 'small muted' }, 'Darker means fuller. Numbers are the share of the last 4 weeks that hour was booked.'),
    h('ul', { class: 'ai-ins-list' }, d.suggestions.map((s) => h('li', { class: 'ai-ins-' + s.kind }, h('span', { class: 'aip-tag' }, SIGN[s.kind] || 'Tip'), h('b', null, s.title), h('p', null, s.detail),
      s.estGainRupees ? h('small', { class: 'muted' }, `Estimated extra: about ${rupees(s.estGainRupees * 100)} a month. This is an estimate, not a promise.`) : null))));
}
