// FieldIn Assistant: finds the best free slot, checks weather, splits the cost, speaks your language (English, Hindi, Hinglish).
// Loaded lazily when the page is idle. Text is always added with textContent (via h), so nothing the model says can inject markup.
import { h, api, go, rupees, state } from './core.js';
import { getLang } from './i18n.js';

const KEY = 'fieldin_ai_chat';
const STARTERS = {
  default: ['Football tonight', 'Badminton this weekend', 'Cheapest turf under ₹800', 'Games that need players'],
  '/venues': ['Best slot today evening', 'Indoor courts for tomorrow', 'Cheapest option this weekend'],
  '/players': ['Games that need players', 'I need 2 more players for football'],
  '/play': ['How does Crack the Grid save money?', 'What discounts are there?'],
  '/rewards': ['What discounts are there?', 'How do coins work?'],
};
let open = false, busy = false; let history = [];
try { history = JSON.parse(sessionStorage.getItem(KEY) || '[]').slice(-10); } catch { history = []; }
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(history.slice(-10))); } catch { /* storage blocked */ } };

export function mountAssistant() {
  if (document.getElementById('ai-fab')) return;
  const log = h('div', { class: 'ai-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Assistant conversation' });
  const input = h('input', { class: 'ai-input', type: 'text', maxlength: '600', placeholder: 'Ask: badminton in Mansarovar tomorrow 7pm', 'aria-label': 'Ask the assistant', autocomplete: 'off' });
  const send = h('button', { class: 'btn sm ai-send', type: 'submit' }, 'Send');
  const chips = h('div', { class: 'ai-chips' });
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = SR ? h('button', { class: 'ai-mic', type: 'button', 'aria-label': 'Speak your question', 'aria-pressed': 'false', onclick: listen }, 'Voice') : null;
  const panel = h('section', { class: 'ai-panel', id: 'ai-panel', role: 'dialog', 'aria-label': 'FieldIn Assistant', hidden: true },
    h('header', { class: 'ai-head' }, h('div', null, h('b', null, 'FieldIn Assistant'), h('small', null, 'Plans your game from live slots')),
      h('div', { class: 'ai-tools' }, h('button', { class: 'ai-x', type: 'button', 'aria-label': 'Start a new chat', onclick: reset }, 'New'), h('button', { class: 'ai-x', type: 'button', 'aria-label': 'Close assistant', onclick: () => toggle(false) }, '×'))),
    log, chips,
    h('form', { class: 'ai-form', onsubmit: (e) => { e.preventDefault(); ask(input.value); } }, mic, input, send),
    h('p', { class: 'ai-note' }, 'Suggestions only. You confirm and pay on the venue page. ', h('a', { href: '/assistant', onclick: () => toggle(false) }, 'Open the full planner')));
  const fab = h('button', { class: 'ai-fab', id: 'ai-fab', type: 'button', 'aria-label': 'Ask the FieldIn Assistant', 'aria-expanded': 'false', 'aria-controls': 'ai-panel', onclick: () => toggle(!open) },
    h('span', { 'aria-hidden': 'true' }, 'AI'), h('b', null, 'Ask'));
  document.body.append(fab, panel);
  greet(); history.forEach((m) => paint(m.role, m.content, m.cards, m.links));

  function setChips(list) { chips.replaceChildren(...list.map((c) => h('button', { class: 'ai-chip', type: 'button', onclick: () => ask(c) }, c))); chips.hidden = !list.length; }
  function starters() { const p = location.pathname.replace(/(.)\/+$/, '$1') || '/'; return STARTERS[p] || STARTERS.default; }
  function greet() { log.append(h('div', { class: 'ai-msg assistant' }, h('p', null, 'Hi! Tell me the sport, area, time and budget. I check live slots and the weather, and find the best deal. Hindi and Hinglish work too.'))); setChips(history.length ? [] : starters()); }
  function reset() { history = []; save(); log.replaceChildren(); greet(); input.focus(); }

  function toggle(on) { open = on; panel.hidden = !on; fab.setAttribute('aria-expanded', String(on)); if (on) { setChips(history.length ? chips.dataset.last ? JSON.parse(chips.dataset.last) : [] : starters()); input.focus(); log.scrollTop = log.scrollHeight; } else fab.focus(); }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) toggle(false); });

  function slotLink(c, s) {
    const href = `/book/${c.id}?date=${encodeURIComponent(c.date || '')}&hour=${s.hour}`;
    return h('a', { class: 'ai-slot' + (s.hour === c.hour ? ' best' : ''), href, onclick: () => toggle(false) }, `${s.label} · ${rupees(s.priceRupees * 100)}`);
  }
  function card(c) {
    return h('div', { class: 'ai-card' },
      h('div', { class: 'ai-card-top' }, h('b', null, c.name), h('span', null, `${c.area}${c.outdoor === false ? ' · Indoor' : c.outdoor ? ' · Outdoor' : ''}`)),
      c.reasons?.length ? h('p', { class: 'ai-why' }, c.reasons.join(' · ')) : null,
      c.perPersonRupees ? h('p', { class: 'ai-why' }, `About ${rupees(c.perPersonRupees * 100)} per person`) : null,
      c.slots?.length ? h('div', { class: 'ai-slots' }, c.slots.map((s) => slotLink(c, s))) : h('a', { class: 'ai-slot best', href: '/book/' + c.id, onclick: () => toggle(false) }, `${rupees(c.priceRupees * 100)}/hr · See free hours`));
  }
  function paint(role, text, cards = [], links = []) {
    log.append(h('div', { class: 'ai-msg ' + role }, h('p', null, text),
      cards?.length ? h('div', { class: 'ai-cards' }, cards.map(card)) : null,
      links?.length ? h('div', { class: 'ai-links' }, links.map((l) => h('a', { href: l.href, onclick: () => toggle(false) }, l.label))) : null));
    log.scrollTop = log.scrollHeight;
  }

  async function ask(text) {
    text = String(text || '').trim().slice(0, 600);
    if (!text || busy) return;
    busy = true; send.disabled = true; input.value = ''; setChips([]);
    paint('user', text); history.push({ role: 'user', content: text }); save();
    const wait = h('div', { class: 'ai-msg assistant ai-wait', 'aria-label': 'Thinking' }, h('span', { class: 'ai-dots' }, h('i'), h('i'), h('i'))); log.append(wait); log.scrollTop = log.scrollHeight;
    try {
      const out = await api('/ai/chat', { method: 'POST', body: { messages: history.slice(-10).map(({ role, content }) => ({ role, content })) } });
      wait.remove(); paint('assistant', out.reply, out.cards, out.links);
      history.push({ role: 'assistant', content: out.reply, cards: out.cards, links: out.links }); save();
      chips.dataset.last = JSON.stringify(out.followUps || []); setChips(out.followUps || []);
    } catch (e) { wait.remove(); history.pop(); save(); paint('assistant', e.message || 'Something went wrong. Please try again.'); setChips(starters()); }
    busy = false; send.disabled = false; input.focus();
  }

  let rec = null;
  function listen() {
    if (!SR) return;
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = getLang() === 'hi' ? 'hi-IN' : 'en-IN'; rec.interimResults = true; rec.maxAlternatives = 1;
    mic.setAttribute('aria-pressed', 'true'); mic.classList.add('on');
    rec.onresult = (e) => { const t = [...e.results].map((r) => r[0].transcript).join(' '); input.value = t; if (e.results[e.results.length - 1].isFinal) { rec.stop(); ask(t); } };
    rec.onend = () => { rec = null; mic.setAttribute('aria-pressed', 'false'); mic.classList.remove('on'); };
    rec.onerror = () => { rec = null; mic.setAttribute('aria-pressed', 'false'); mic.classList.remove('on'); };
    try { rec.start(); } catch { rec = null; }
  }
}
