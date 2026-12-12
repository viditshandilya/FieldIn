// FieldIn 3D layer (v25). No libraries. Runs on the app AND on every static page.
// What it adds: a spinning sport ball on every page (hero, page header, or corner), mouse / phone-tilt / scroll depth,
// 3D reveal of cards as they scroll in, and card tilt for mouse users.
// Safety: it measures the phone first. Weak phone, 2G/3G, Data Saver or "reduce motion" => lighter or no effects, never a slower site.
const mq = (q) => matchMedia(q).matches;
const conn = navigator.connection || {};
const net = conn.effectiveType || '';
const tier = (() => {
  if (mq('(prefers-reduced-motion: reduce)') || conn.saveData || /(^|-)2g$/.test(net)) return 'off';
  const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 3);
  return weak || net === '3g' ? 'lite' : 'full';
})();
document.documentElement.dataset.fx = tier;
export const fxTier = tier;

if (tier !== 'off') {
  const SPORTS = {
    cricket: { ball: '#B91C1C', seam: '#F8FAFC' }, football: { ball: '#F8FAFC', seam: '#0B1424' }, badminton: { ball: '#F1F5F9', seam: '#7C3AED' },
    basketball: { ball: '#EA580C', seam: '#1C0A00' }, tennis: { ball: '#BEF264', seam: '#FFFFFF' }, volleyball: { ball: '#FCD34D', seam: '#1D4ED8' },
    'table-tennis': { ball: '#FB923C', seam: '#FFFFFF' },
  };
  const CHIPS = [['20%', 'off at off-peak hours'], ['25%', 'off flash slots'], ['5%', 'off with Sudoku'], ['0 paise', 'lost in split-pay']];
  const css = `
.fx-scene{position:absolute;z-index:1;pointer-events:none;perspective:900px;width:var(--s,200px);height:var(--s,200px);right:var(--r,6%);top:var(--t,24px);--ball:#F8FAFC;--seam:#0B1424}
.fx-in{position:absolute;inset:0;transform-style:preserve-3d;transform:rotateY(calc(var(--px,0)*22deg)) rotateX(calc(var(--py,0)*-16deg));transition:transform .25s ease-out}
.fx-float{position:absolute;inset:0;transform-style:preserve-3d;animation:fxbob 4s ease-in-out infinite}
.fx-core{position:absolute;inset:0;border-radius:50%;background:var(--ball)}
.fx-orbit{position:absolute;inset:0;transform-style:preserve-3d;animation:fxspin 11s linear infinite}
.fx-ring{position:absolute;inset:0;border-radius:50%;border:max(2px,calc(var(--s,200px)*.018)) solid var(--seam);transform:rotateY(calc(var(--i)*30deg));opacity:.9}
.fx-gloss{position:absolute;inset:0;border-radius:50%;transform:translateZ(calc(var(--s,200px)*.5 + 2px));
 background:radial-gradient(circle at 30% 26%,rgba(255,255,255,.6),transparent 34%),radial-gradient(circle at 72% 78%,transparent 42%,rgba(0,0,0,.5) 100%)}
.fx-shadow{position:absolute;left:12%;right:12%;bottom:-14%;height:14%;border-radius:50%;background:rgba(0,0,0,.5);filter:blur(7px);animation:fxshadow 4s ease-in-out infinite}
.fx-chip{position:absolute;padding:8px 12px;border-radius:14px;font-weight:700;font-size:.8rem;line-height:1.2;color:#fff;white-space:nowrap;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.28);
 -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:0 14px 30px -10px rgba(0,0,0,.5);transform:translateZ(90px)}
.fx-chip b{color:#52E979;font-size:1rem;margin-right:4px}.fx-chip.a{left:-34%;top:12%}.fx-chip.b{right:-30%;top:58%}
.fx-host>.fx-scene.fx-corner{position:relative;right:auto;top:auto;display:block;margin:6px 12px 0 auto;--s:64px}
.fx-big{--s:230px;--r:7%;--t:34px}.fx-mid{--s:170px;--r:5%;--t:22px}.fx-small{--s:92px;--r:18px;--t:14px}.fx-corner{--s:84px;--r:14px;--t:10px}
@keyframes fxspin{from{transform:rotateX(-16deg) rotateY(0)}to{transform:rotateX(-16deg) rotateY(360deg)}}
@keyframes fxbob{0%,100%{translate:0 0}50%{translate:0 -10px}}
@keyframes fxshadow{0%,100%{transform:scale(1);opacity:.55}50%{transform:scale(.82);opacity:.3}}
html[data-fx=lite] .fx-orbit,html[data-fx=lite] .fx-float,html[data-fx=lite] .fx-shadow{animation:none}html[data-fx=lite] .fx-chip{display:none}
.hero,.l-hero,.page-head.fx-host,main.fx-host{position:relative}.l-hero{overflow:hidden}.fx-host-head{padding-right:110px}
@media(max-width:1000px){.fx-big{--s:150px;--r:10px;--t:10px}.fx-mid{--s:120px;--r:10px;--t:10px}.fx-chip{display:none}}
@media(max-width:560px){.fx-host>.fx-scene.fx-corner{--s:52px;margin:4px 10px 0 auto}.fx-big,.fx-mid{--s:64px;--r:12px;--t:12px}.hero>.fx-scene~.hero-eyebrow,.l-hero>.fx-scene~.l-w .l-eye{padding-right:76px}.fx-small,.fx-corner{--s:60px;--r:10px;--t:8px}.fx-scene{opacity:.92}}
html[data-fx=full] .fx-pre{opacity:0;transform:perspective(900px) rotateX(14deg) translateY(28px)}
html[data-fx=full] .fx-done{transition:opacity .6s ease,transform .7s cubic-bezier(.2,.7,.2,1)}
@media print{.fx-scene{display:none}.fx-pre{opacity:1!important;transform:none!important}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.append(st);

  const el = (tag, cls, style) => { const e = document.createElement(tag); if (cls) e.className = cls; if (style) e.style.cssText = style; return e; };
  const sportNow = () => {
    const hay = (location.pathname + ' ' + decodeURIComponent(location.search)).toLowerCase();
    return Object.keys(SPORTS).sort((a, b) => b.length - a.length).find((s) => hay.includes(s)) || 'football';
  };
  function buildScene(size, withChips) {
    const sp = SPORTS[sportNow()];
    const root = el('div', 'fx-scene ' + size); root.setAttribute('aria-hidden', 'true'); root.style.setProperty('--ball', sp.ball); root.style.setProperty('--seam', sp.seam);
    const inn = el('div', 'fx-in'), fl = el('div', 'fx-float'), orbit = el('div', 'fx-orbit');
    fl.append(el('div', 'fx-core'));
    for (let i = 0; i < 6; i++) orbit.append(el('i', 'fx-ring', `--i:${i}`));
    fl.append(orbit, el('div', 'fx-gloss'));
    inn.append(fl, el('div', 'fx-shadow'));
    if (withChips) { const [a, b] = [CHIPS[Math.floor(Math.random() * 2)], CHIPS[2 + Math.floor(Math.random() * 2)]];
      [['a', a], ['b', b]].forEach(([k, [n, t]]) => { const c = el('div', 'fx-chip ' + k); const bb = el('b'); bb.textContent = n; c.append(bb, t); inn.append(c); }); }
    root.append(inn); return root;
  }
  // one scene per page: hero > static hero > page header > corner of the main area
  function mount() {
    const main = document.getElementById('main'); if (!main) return;
    const hero = main.querySelector('.hero, .l-hero');
    const head = main.querySelector('.page-head');
    const host = hero || head || main;
    if (host.querySelector(':scope > .fx-scene') || (host === main && main.querySelector(':scope > .fx-scene'))) return;
    const size = hero ? (hero.classList.contains('l-hero') ? 'fx-mid' : 'fx-big') : head ? 'fx-small' : 'fx-corner';
    if (!hero) host.classList.add('fx-host');
    if (head && !hero) head.classList.add('fx-host-head');
    host.prepend(buildScene(size, !!hero && tier === 'full'));
    reveal(main);
  }
  // cards fly in from depth as they scroll into view
  let io;
  function reveal(root) {
    if (tier !== 'full' || !('IntersectionObserver' in window)) return;
    io = io || new IntersectionObserver((entries) => {
      let n = 0;
      entries.forEach((en) => { if (!en.isIntersecting) return; const t = en.target; io.unobserve(t);
        setTimeout(() => { t.classList.add('fx-done'); t.classList.remove('fx-pre'); setTimeout(() => t.classList.remove('fx-done'), 900); }, Math.min(n++, 5) * 70); });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    root.querySelectorAll('.l-card, .card, .band, .venue-card, .stats-strip .stat, .promo-banner, .l-sec details').forEach((t) => {
      if (t.dataset.fx) return; t.dataset.fx = '1';
      if (t.getBoundingClientRect().top < innerHeight * 0.95) return; // already on screen: never hide anything the person can already see
      t.classList.add('fx-pre'); io.observe(t);
    });
  }
  // keep the scene alive when the app swaps pages
  let raf = 0; const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(mount); };
  const boot = () => { mount(); const m = document.getElementById('main'); if (m) new MutationObserver(again).observe(m, { childList: true }); addEventListener('fieldin:route', again); };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();

  if (tier === 'full') {
    const fine = mq('(pointer: fine)');
    const root = document.documentElement; let r2 = 0;
    const setP = (x, y) => { cancelAnimationFrame(r2); r2 = requestAnimationFrame(() => { root.style.setProperty('--px', x.toFixed(3)); root.style.setProperty('--py', y.toFixed(3)); }); };
    if (fine) addEventListener('pointermove', (e) => setP(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });
    // Android phones: tilt the phone to look around the ball (iOS needs a permission prompt, so it uses scroll instead)
    const canTilt = 'DeviceOrientationEvent' in window && typeof DeviceOrientationEvent.requestPermission !== 'function';
    if (!fine && canTilt) addEventListener('deviceorientation', (e) => { if (e.gamma == null) return; setP(Math.max(-0.5, Math.min(0.5, e.gamma / 60)), Math.max(-0.5, Math.min(0.5, (e.beta - 50) / 90))); }, { passive: true });
    else if (!fine) addEventListener('scroll', () => setP(0, Math.min(0.5, scrollY / 900)), { passive: true });
    // card tilt (mouse only)
    const SEL = '.venue-card, main .grid > .card, .stats-strip .stat, .l-card';
    if (fine) {
      let raf3 = 0;
      document.addEventListener('pointermove', (e) => { const c = e.target.closest?.(SEL); if (!c) return; cancelAnimationFrame(raf3); raf3 = requestAnimationFrame(() => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; c.style.transform = `perspective(900px) rotateY(${(x * 8).toFixed(2)}deg) rotateX(${(-y * 8).toFixed(2)}deg) translateY(-4px)`; }); }, { passive: true });
      document.addEventListener('pointerout', (e) => { const c = e.target.closest?.(SEL); if (c && !c.contains(e.relatedTarget)) c.style.transform = ''; }, { passive: true });
    }
  }
}
