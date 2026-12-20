// AI Planner page: describe your game in your own words (English, Hindi, Hinglish, or by voice) and get the best live slot,
// or plan a whole week. Everything shown comes from the server's real venue and slot data; text is added with textContent via h().
import { h, api, go, rupees, state, istToday, toast, errorBox } from './core.js';
import { getLang } from './i18n.js';

const EXAMPLES = ['Football tonight under ₹1500 for 10 players', 'Badminton in Mansarovar tomorrow 7pm', 'कल शाम क्रिकेट', 'Cheapest indoor court this weekend'];
const WINDOWS = [['', 'Any time'], ['6-12', 'Morning'], ['12-17', 'Afternoon'], ['17-21', 'Evening'], ['20-24', 'Night']];
const bookHref = (c, hour) => `/book/${c.id}?date=${encodeURIComponent(c.date || '')}&hour=${hour ?? c.hour}`;

export function slotCard(c, extra) {
  return h('article', { class: 'aip-card' },
    h('header', null, h('b', null, c.name), h('span', null, `${c.area}${c.outdoor === false ? ' · Indoor' : c.outdoor ? ' · Outdoor' : ''}`)),
    extra,
    c.reasons?.length ? h('p', { class: 'aip-why' }, c.reasons.join(' · ')) : null,
    c.perPersonRupees ? h('p', { class: 'aip-why' }, `About ${rupees(c.perPersonRupees * 100)} per person`) : null,
    h('div', { class: 'ai-slots' }, (c.slots?.length ? c.slots : [{ hour: c.hour, label: c.hourLabel, priceRupees: c.priceRupees }]).map((s) =>
      h('a', { class: 'ai-slot' + (s.hour === c.hour ? ' best' : ''), href: bookHref(c, s.hour) }, `${s.label} · ${rupees(s.priceRupees * 100)}`))));
}

function voiceButton(input, onFinal) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return null;
  let rec = null;
  const btn = h('button', { class: 'ai-mic', type: 'button', 'aria-label': 'Speak your request', 'aria-pressed': 'false' }, 'Voice');
  const stop = () => { rec = null; btn.setAttribute('aria-pressed', 'false'); btn.classList.remove('on'); };
  btn.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = getLang() === 'hi' ? 'hi-IN' : 'en-IN'; rec.interimResults = true;
    btn.setAttribute('aria-pressed', 'true'); btn.classList.add('on');
    rec.onresult = (e) => { const t = [...e.results].map((r) => r[0].transcript).join(' '); input.value = t; if (e.results[e.results.length - 1].isFinal) { rec.stop(); onFinal(t); } };
    rec.onend = stop; rec.onerror = stop;
    try { rec.start(); } catch { stop(); }
  });
  return btn;
}

export async function assistantPage(main, _params, query) {
  const convo = [];
  let tab = query.get('tab') === 'week' ? 'week' : 'game';
  const root = h('div', { class: 'aip stack' });
  main.replaceChildren(root);

  // ---------- tab 1: plan a game ----------
  const thread = h('div', { class: 'aip-thread', role: 'log', 'aria-live': 'polite', 'aria-label': 'Planner results' });
  const input = h('input', { class: 'aip-input', type: 'text', maxlength: '600', autocomplete: 'off', 'aria-label': 'Describe the game you want', placeholder: 'e.g. badminton in Mansarovar tomorrow 7pm under ₹800' });
  const go1 = h('button', { class: 'btn', type: 'submit' }, 'Plan it');
  const chips = h('div', { class: 'ai-chips aip-chips' });
  const setChips = (list) => { chips.replaceChildren(...list.map((c) => h('button', { class: 'ai-chip', type: 'button', onclick: () => ask(c) }, c))); chips.hidden = !list.length; };
  let busy = false;
  async function ask(text) {
    text = String(text || '').trim().slice(0, 600);
    if (!text || busy) return;
    busy = true; go1.disabled = true; input.value = ''; setChips([]);
    thread.append(h('div', { class: 'aip-q' }, text)); convo.push({ role: 'user', content: text });
    const wait = h('div', { class: 'aip-a ai-wait', 'aria-label': 'Thinking' }, h('span', { class: 'ai-dots' }, h('i'), h('i'), h('i')), h('small', null, 'Checking live slots and the weather'));
    thread.append(wait); wait.scrollIntoView({ block: 'nearest' });
    try {
      const out = await api('/ai/chat', { method: 'POST', body: { messages: convo.slice(-10) } });
      convo.push({ role: 'assistant', content: out.reply });
      wait.replaceWith(h('div', { class: 'aip-a' }, h('p', null, out.reply),
        out.cards?.length ? h('div', { class: 'aip-cards' }, out.cards.map((c) => slotCard(c))) : null,
        out.links?.length ? h('div', { class: 'ai-links' }, out.links.map((l) => h('a', { href: l.href }, l.label))) : null));
      setChips(out.followUps || []);
    } catch (e) { convo.pop(); wait.replaceWith(h('div', { class: 'aip-a' }, h('p', null, e.message || 'Something went wrong. Please try again.'))); setChips(EXAMPLES.slice(0, 3)); }
    busy = false; go1.disabled = false; input.focus();
  }
  const gameForm = h('form', { class: 'aip-form', onsubmit: (e) => { e.preventDefault(); ask(input.value); } }, input, voiceButton(input, ask), go1);
  const gamePanel = h('section', { id: 'aip-game', role: 'tabpanel', 'aria-labelledby': 'aip-t-game', class: 'stack' }, gameForm, chips, thread);

  // ---------- tab 2: plan my week ----------
  const sportSel = h('select', { name: 'sport', 'aria-label': 'Sport' }, h('option', { value: '' }, state.user ? 'My favourite sport' : 'Any sport'), (state.sports || []).map((s) => h('option', { value: s.slug }, s.name)));
  const area = h('input', { name: 'place', placeholder: 'Area, e.g. Mansarovar', 'aria-label': 'Area', value: state.user?.area || '' });
  const budget = h('input', { name: 'budget', type: 'number', min: '100', max: '100000', step: '50', inputmode: 'numeric', placeholder: 'Max price per hour (Rs)', 'aria-label': 'Maximum price per hour in rupees' });
  const people = h('input', { name: 'players', type: 'number', min: '1', max: '30', inputmode: 'numeric', placeholder: 'How many people', 'aria-label': 'How many people share the cost' });
  const win = h('select', { name: 'window', 'aria-label': 'Time of day' }, WINDOWS.map(([v, l]) => h('option', { value: v }, l)));
  const sess = h('select', { name: 'sessions', 'aria-label': 'How many days to play' }, [1, 2, 3, 4, 5].map((n) => h('option', { value: n, selected: n === 3 }, `${n} day${n > 1 ? 's' : ''} this week`)));
  const weekOut = h('div', { class: 'aip-week', 'aria-live': 'polite' });
  const weekBtn = h('button', { class: 'btn', type: 'submit' }, 'Plan my week');
  async function planWeek() {
    const body = { sessions: +sess.value };
    if (sportSel.value) body.sport = sportSel.value;
    if (area.value.trim()) body.place = area.value.trim();
    if (+budget.value) body.budgetRupees = Math.round(+budget.value);
    if (+people.value) body.players = Math.round(+people.value);
    if (win.value) { const [a, b] = win.value.split('-').map(Number); body.from = a; body.to = b; }
    weekBtn.disabled = true; weekOut.replaceChildren(h('div', { class: 'skeleton', 'aria-label': 'Planning your week' }), h('div', { class: 'skeleton' }));
    try { renderWeek(await api('/ai/plan-week', { method: 'POST', body })); }
    catch (e) { weekOut.replaceChildren(errorBox(e)); }
    weekBtn.disabled = false;
  }
  function renderWeek(w) {
    const lead = h('div', { class: 'aip-summary', role: 'status' }, h('b', null, 'Your plan'), h('p', null, w.summary),
      w.guessedSport ? h('small', null, `Using your favourite sport: ${w.guessedSport.replace('-', ' ')}`) : null);
    weekOut.replaceChildren(lead, h('div', { class: 'aip-days' }, w.days.map((d) => {
      const on = w.suggested.includes(d.date), cheap = d.date === w.cheapestDate;
      return h('div', { class: 'aip-day' + (on ? ' pick' : '') + (!d.best ? ' none' : '') },
        h('header', null, h('b', null, d.label), on ? h('span', { class: 'aip-tag' }, 'Play') : null, cheap ? h('span', { class: 'aip-tag alt' }, 'Cheapest') : null),
        d.best ? slotCard(d.best) : h('p', { class: 'aip-why' }, d.note || 'Nothing free in your window.'),
        d.weather ? h('small', { class: 'aip-wx' }, d.weather) : null);
    })));
  }
  const weekForm = h('form', { class: 'aip-wform', onsubmit: (e) => { e.preventDefault(); planWeek(); } }, sportSel, area, win, budget, people, sess, weekBtn);
  const weekPanel = h('section', { id: 'aip-week', role: 'tabpanel', 'aria-labelledby': 'aip-t-week', class: 'stack' },
    h('p', { class: 'muted' }, 'I check every free slot for the next 7 days, push rainy outdoor days down, and pick the cheapest days for you.'), weekForm, weekOut);

  // ---------- shell ----------
  const tabBtn = (id, label) => h('button', { id: 'aip-t-' + id, class: 'aip-tab', type: 'button', role: 'tab', 'aria-selected': 'false', 'aria-controls': 'aip-' + id, onclick: () => show(id) }, label);
  const tGame = tabBtn('game', 'Plan a game'), tWeek = tabBtn('week', 'Plan my week');
  function show(id) {
    tab = id;
    [[tGame, gamePanel, 'game'], [tWeek, weekPanel, 'week']].forEach(([b, p, k]) => { const on = k === id; b.setAttribute('aria-selected', String(on)); b.classList.toggle('on', on); p.hidden = !on; });
    const u = new URL(location.href); if (id === 'week') u.searchParams.set('tab', 'week'); else u.searchParams.delete('tab'); window.history.replaceState(null, '', u.pathname + u.search);
  }
  root.append(
    h('header', { class: 'aip-hero' }, h('p', { class: 'hero-eyebrow' }, 'FieldIn AI Planner'), h('h1', null, 'Say what you want to play. I will find the best slot.'),
      h('p', { class: 'muted' }, 'Live free hours, real prices, weather, and the cost split per person. English, Hindi and Hinglish work, and so does your voice. I only suggest: you confirm and pay on the venue page.')),
    h('div', { class: 'aip-tabs', role: 'tablist', 'aria-label': 'Planner mode' }, tGame, tWeek), gamePanel, weekPanel);
  setChips(EXAMPLES);
  show(tab);
  const q = (query.get('q') || '').trim();
  if (q && tab === 'game') ask(q); else input.focus({ preventScroll: true });
}
