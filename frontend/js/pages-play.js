// "Crack the Grid": a Sudoku ladder. Every level you clear is 1% off every booking you make, up to 5%.
import { go, here, h, api, state, toast, spinner, errorBox, confetti } from './core.js';

const MAX = 5;
const peers = (i) => { const r = Math.floor(i / 9), c = i % 9, out = new Set(); for (let k = 0; k < 9; k++) { out.add(r * 9 + k); out.add(k * 9 + c); } const br = r - (r % 3), bc = c - (c % 3); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) out.add((br + a) * 9 + bc + b); out.delete(i); return out; };
const PEERS = Array.from({ length: 81 }, (_, i) => peers(i));
export const ladder = (cleared) => h('div', { class: 'ladder', role: 'img', 'aria-label': `${cleared} of ${MAX} levels cleared, ${cleared}% off` },
  Array.from({ length: MAX }, (_, i) => h('span', { class: i < cleared ? 'on' : i === cleared ? 'next' : '' }, `L${i + 1} · ${i + 1}%`)));

export async function play(main) {
  if (!state.user) {
    main.replaceChildren(
      h('div', { class: 'page-head' }, h('h1', null, 'Crack the Grid'), h('p', null, 'Solve a Sudoku, take 1% off every booking. Clear 5 levels for a 5% welcome discount.')),
      h('div', { class: 'card stack center' }, h('p', null, 'Log in to save your levels and your discount.'), h('div', { class: 'row', style: 'justify-content:center' }, h('a', { class: 'btn', href: '/login' }, 'Log in'), h('a', { class: 'btn outline', href: '/register' }, 'Create account'))),
      h('div', { class: 'card stack' }, h('h3', null, 'The ladder'), ladder(0)));
    sessionStorage.setItem('fieldin_after', '/play'); return;
  }
  main.replaceChildren(spinner());
  let st; try { st = await api('/puzzle/status'); } catch (e) { return main.replaceChildren(errorBox(e)); }
  state.puzzle = st;
  const head = h('div', { class: 'page-head' }, h('h1', null, 'Crack the Grid'), h('p', null, 'Every Sudoku level you clear takes 1% off every booking you make. Your discount stays until you book, and keeps growing as you climb.'));
  const banner = h('div', { class: 'card stack play-status' },
    h('div', { class: 'row spread' }, h('div', null, h('div', { class: 'big-pct' }, st.discountPct + '% off'), h('span', { class: 'muted small' }, 'on every booking right now')), h('a', { class: 'btn sm', href: '/venues' }, 'Book a venue')),
    ladder(st.cleared));
  const area = h('div');
  main.replaceChildren(head, banner, area);
  streakCard().then((c) => { if (c) banner.after(c); });
  if (st.allCleared) return area.replaceChildren(h('div', { class: 'card center stack' }, h('h3', null, 'All 5 levels cleared'), h('p', { class: 'muted' }, 'Your 5% discount is locked in on every booking.')));
  if (st.dailyLimitReached) return area.replaceChildren(h('div', { class: 'card center stack' }, h('h3', null, `${st.dailyLimit} levels cleared today`), h('p', { class: 'muted' }, 'New levels unlock every day at midnight IST. Your discount is already working on your next booking.')));
  area.append(h('div', { class: 'card center stack' }, h('h3', null, `Level ${st.nextLevel} is ready`), h('p', { class: 'muted' }, `Clear it for ${st.nextLevel}% off. ${st.solvedToday} of ${st.dailyLimit} levels played today.`), h('button', { class: 'btn', onclick: (e) => { e.target.disabled = true; startLevel(area, banner); } }, `Start level ${st.nextLevel}`)));
}

async function startLevel(area, banner) {
  area.replaceChildren(spinner());
  let p; try { p = await api('/puzzle/start', { method: 'POST', body: {} }); } catch (e) { return area.replaceChildren(errorBox(e)); }
  const key = 'fieldin_grid_' + p.attemptId;
  let saved = null; try { saved = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
  const cells = p.grid.map((v, i) => (v ? v : saved && saved[i] ? saved[i] : 0));
  const given = p.grid.map((v) => v !== 0);
  let sel = p.grid.findIndex((v) => v === 0), done = false;
  const t0 = Date.now(); let tick;
  const timer = h('span', { class: 'pill', 'aria-live': 'off' }, '0:00');
  tick = setInterval(() => { if (!document.body.contains(timer)) return clearInterval(tick); const s = Math.floor((Date.now() - t0) / 1000); timer.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, 1000);
  const btns = cells.map((_, i) => h('button', { type: 'button', class: 'cell', 'data-i': i, onclick: () => { sel = i; paint(); } }));
  const board = h('div', { class: 'sudoku', role: 'grid', 'aria-label': `Sudoku level ${p.level}` }, btns);
  const submit = h('button', { class: 'btn', disabled: true, onclick: async (e) => {
    e.target.disabled = true;
    try {
      const r = await api('/puzzle/submit', { method: 'POST', body: { attemptId: p.attemptId, grid: cells } });
      if (!r.correct) { toast(r.message, true); e.target.disabled = false; return; }
      done = true; clearInterval(tick); localStorage.removeItem(key); confetti(); state.puzzle = r; toast(r.message);
      area.replaceChildren(h('div', { class: 'card center stack' }, h('h3', null, `Level ${p.level} cleared`), h('div', { class: 'big-pct' }, r.discountPct + '% off'), h('p', { class: 'muted' }, 'Applied to every booking you make from now on.'),
        h('div', { class: 'row', style: 'justify-content:center' }, r.nextLevel && !r.dailyLimitReached && h('button', { class: 'btn', onclick: () => play(document.getElementById('main')).then(() => document.querySelector('.play-status ~ div .btn')?.click()) }, `Play level ${r.nextLevel}`), h('a', { class: 'btn outline', href: '/venues' }, 'Book a venue'))));
      banner.querySelector('.big-pct').textContent = r.discountPct + '% off'; banner.querySelector('.ladder').replaceWith(ladder(r.cleared));
    } catch (er) { toast(er.message, true); e.target.disabled = false; }
  } }, 'Submit solution');
  const conflicts = () => { const bad = new Set(); cells.forEach((v, i) => { if (v) for (const j of PEERS[i]) if (cells[j] === v) { bad.add(i); bad.add(j); } }); return bad; };
  function paint() {
    const bad = conflicts();
    btns.forEach((b, i) => {
      b.textContent = cells[i] || ''; b.disabled = false;
      b.className = 'cell' + (i % 9 % 3 === 2 && i % 9 < 8 ? ' r3' : '') + (Math.floor(i / 9) % 3 === 2 && i < 72 ? ' b3' : '') + (given[i] ? ' given' : '') + (i === sel ? ' sel' : '') + (sel >= 0 && i !== sel && PEERS[sel].has(i) ? ' peer' : '') + (sel >= 0 && cells[sel] && cells[i] === cells[sel] && i !== sel ? ' same' : '') + (bad.has(i) && !given[i] ? ' bad' : '');
      b.setAttribute('aria-label', `Row ${Math.floor(i / 9) + 1}, column ${(i % 9) + 1}, ${cells[i] ? cells[i] + (given[i] ? ', given' : '') : 'empty'}`);
    });
    submit.disabled = done || cells.some((v) => !v) || bad.size > 0;
    if (!done) localStorage.setItem(key, JSON.stringify(cells.map((v, i) => (given[i] ? 0 : v))));
  }
  const put = (n) => { if (sel < 0 || given[sel] || done) return; cells[sel] = n; paint(); };
  const pad = h('div', { class: 'numpad' }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => h('button', { type: 'button', class: 'btn ghost', onclick: () => put(n) }, n)), h('button', { type: 'button', class: 'btn ghost', 'aria-label': 'Erase', onclick: () => put(0) }, '⌫'));
  const onKey = (e) => {
    if (!document.body.contains(board)) return document.removeEventListener('keydown', onKey);
    if (/^[1-9]$/.test(e.key)) put(+e.key); else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') put(0);
    else if (e.key.startsWith('Arrow') && sel >= 0) { e.preventDefault(); const d = { ArrowUp: -9, ArrowDown: 9, ArrowLeft: -1, ArrowRight: 1 }[e.key]; const n = sel + d; if (n >= 0 && n < 81 && !(Math.abs(d) === 1 && Math.floor(n / 9) !== Math.floor(sel / 9))) { sel = n; paint(); btns[sel].focus(); } }
  };
  document.addEventListener('keydown', onKey);
  area.replaceChildren(h('div', { class: 'card stack play-card' },
    h('div', { class: 'row spread' }, h('div', null, h('b', null, `Level ${p.level}`), h('span', { class: 'muted small' }, ` · clear it for ${p.nextDiscountPct}% off`)), timer),
    board, pad, h('div', { class: 'row spread' }, submit, h('span', { class: 'small muted' }, 'Red numbers repeat in a row, column or box.')),
    h('p', { class: 'small muted', style: 'margin:0' }, `Puzzles solved faster than about ${Math.ceil(p.minSeconds / 60) > 1 ? Math.ceil(p.minSeconds / 60) + ' minutes' : p.minSeconds + ' seconds'} are rejected to keep the game fair.`)));
  paint();
}


/** Daily check-in streak (cheap coins) and weekly play streak (needs a real game). */
async function streakCard() {
  let s; try { s = await api('/streak'); } catch { return null; }
  const card = h('div', { class: 'card stack' });
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const paint = (s) => card.replaceChildren(
    h('h3', null, 'Your streaks'),
    h('div', { class: 'row spread' },
      h('div', null, h('b', null, plural(s.daily.count, 'day')), h('div', { class: 'muted small' }, s.daily.next ? `Check in every day. ${s.daily.next.at} days in a row gives ${s.daily.next.coins} coins.` : 'Daily streak: keep it going.')),
      h('button', { class: 'btn sm', disabled: s.daily.checkedInToday, onclick: async (e) => {
        e.target.disabled = true;
        try { const r = await api('/streak/checkin', { method: 'POST', body: {} }); if (r.bonus) { confetti(); toast(`+${r.bonus} coins for your ${r.count}-day streak`); } paint(r); }
        catch (er) { toast(er.message, true); e.target.disabled = false; }
      } }, s.daily.checkedInToday ? 'Checked in today' : 'Check in')),
    h('div', null, h('b', null, plural(s.weekly.count, 'week')), h('div', { class: 'muted small' }, s.weekly.next ? `Play at least one game every week. ${s.weekly.next.at} weeks in a row gives ${s.weekly.next.coins} coins.` : 'Weekly play streak: keep it going.')));
  paint(s);
  return card;
}
