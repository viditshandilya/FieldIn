// FieldIn UI motion layer (v27). Vanilla JS + a tree-shaken anime.js (self-hosted, CSP-safe).
// Everything is progressive: tier 'off' (reduce-motion, Data Saver, 2G) => nothing runs and nothing is hidden.
// Only transform/opacity are animated. Anime.js is loaded lazily, only when something needs it.
import { fxTier } from './fx3d.js';

const root = document.documentElement;
if (fxTier !== 'off') {
  root.dataset.ui = fxTier;
  let animePromise;
  const anime = () => (animePromise ||= import('./vendor/anime-lite.js').catch(() => null));
  const canHover = matchMedia('(hover:hover) and (pointer:fine)').matches;
  const seen = new WeakSet();
  const once = (el) => (seen.has(el) ? false : (seen.add(el), true));

  // 1. Spotlight: a soft logo-coloured glow that follows the cursor on cards (mouse users only, no JS per card).
  if (canHover) {
    const SEL = '.card,.l-card,.stat,.steps li,.sport-tile';
    let raf = 0;
    addEventListener('pointermove', (e) => {
      const el = e.target.closest?.(SEL);
      if (!el) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect(), z = parseFloat(getComputedStyle(root).zoom) || 1;
        el.style.setProperty('--mx', (e.clientX - r.left) / z + 'px');
        el.style.setProperty('--my', (e.clientY - r.top) / z + 'px');
        el.classList.add('fx-spot');
      });
    }, { passive: true });
  }

  // Scroll progress bar in the logo gradient (transform only).
  const bar = document.createElement('div'); bar.className = 'fx-progress'; bar.setAttribute('aria-hidden', 'true');
  document.documentElement.append(bar);
  let pt = 0;
  addEventListener('scroll', () => { if (pt) return; pt = requestAnimationFrame(() => { pt = 0; const m = root.scrollHeight - innerHeight; bar.style.transform = `scaleX(${m > 0 ? Math.min(1, scrollY / m) : 0})`; }); }, { passive: true });

  // 2. Count-up for stat numbers when they scroll into view ("12", "7", "10 min"). Final text is always restored.
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      io.unobserve(en.target);
      const el = en.target;
      if (el.dataset.fxCount) countUp(el);
      else if (el.dataset.fxIn) reveal(el);
    }
  }, { threshold: 0.35 });

  async function countUp(el) {
    const m = /^(\D*)(\d+)(.*)$/.exec(el.textContent.trim());
    if (!m || +m[2] < 2) return;
    const [, pre, num, post] = m, end = +num, o = { v: 0 };
    const final = el.textContent; el.textContent = pre + '0' + post;
    const lib = await anime(); if (!lib) { el.textContent = final; return; }
    el.setAttribute('aria-label', el.textContent.trim());
    lib.animate(o, { v: end, duration: 1100, ease: 'outExpo', onUpdate: () => { el.textContent = pre + Math.round(o.v) + post; }, onComplete: () => { el.textContent = pre + num + post; } });
  }

  // 3. Steps ("Book in four steps"): badges pop in one after another and a line fills between them.
  async function reveal(el) {
    const lib = await anime(); if (!lib) { el.classList.add('fx-revealed'); return; }
    el.classList.add('fx-revealed');
    const kids = [...el.children];
    kids.forEach((k) => { k.style.opacity = '0'; });
    lib.animate(kids, { opacity: [0, 1], translateY: [22, 0], duration: 650, delay: lib.stagger(110), ease: 'outCubic', onComplete: () => kids.forEach((k) => { k.style.opacity = ''; k.style.transform = ''; }) });
  }

  // 4. Hero headline: words rise in (English only, so translated text is never split mid-phrase).
  async function heroWords(h1) {
    if (!/^en/i.test(root.lang || 'en') || h1.dataset.fxSplit) return;
    h1.dataset.fxSplit = '1';
    const spans = [];
    const walk = (node) => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 3 && n.textContent.trim()) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((w) => {
            if (!w || /^\s+$/.test(w)) { frag.append(w); return; }
            const s = document.createElement('span'); s.className = 'fx-w'; s.textContent = w; spans.push(s); frag.append(s);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      }
    };
    walk(h1);
    setTimeout(() => spans.forEach((s) => s.classList.add('fx-w-done')), 3500); // failsafe: words are never left hidden
    const lib = await anime();
    if (!lib || !spans.length) { spans.forEach((s) => s.classList.add('fx-w-done')); return; }
    lib.animate(spans, { translateY: ['0.3em', 0], duration: 650, delay: lib.stagger(70), ease: 'outCubic', onComplete: () => spans.forEach((s) => s.classList.add('fx-w-done')) });
  }

  // 5. Slots: a quick stagger when a slot grid is rendered.
  async function slots(box) {
    const btns = [...box.children]; if (btns.length < 2) return;
    const lib = await anime(); if (!lib) return;
    lib.animate(btns, { opacity: [0, 1], scale: [0.92, 1], duration: 380, delay: lib.stagger(18, { start: 0 }), ease: 'outQuad' });
  }

  // Magnetic primary buttons (mouse only, tiny pull).
  if (canHover && fxTier === 'full') {
    addEventListener('pointermove', (e) => {
      const b = e.target.closest?.('.hero .btn,.l-hero .btn,.promo-banner .btn');
      document.querySelectorAll('.fx-mag').forEach((x) => { if (x !== b) { x.style.transform = ''; x.classList.remove('fx-mag'); } });
      if (!b) return;
      const r = b.getBoundingClientRect();
      b.classList.add('fx-mag');
      b.style.transform = `translate(${((e.clientX - r.left) / r.width - .5) * 8}px,${((e.clientY - r.top) / r.height - .5) * 6}px)`;
    }, { passive: true });
  }

  const scan = (scope) => {
    scope.querySelectorAll?.('.stat b,.stat strong').forEach((el) => { if (once(el)) { el.dataset.fxCount = '1'; io.observe(el); } });
    scope.querySelectorAll?.('.steps').forEach((el) => { if (once(el)) { el.dataset.fxIn = '1'; io.observe(el); } });
    scope.querySelectorAll?.('.hero h1,.l-hero h1').forEach((el) => { if (once(el)) heroWords(el); });
    scope.querySelectorAll?.('.slots').forEach((el) => { if (once(el)) slots(el); });
    if (scope.matches?.('.slots') && once(scope)) slots(scope);
  };
  const start = () => {
    scan(document);
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
    }).observe(document.body, { childList: true, subtree: true });
  };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', start) : start();
}

// FAQ-style accordions: opening one closes the others in the same group (not the owner "manage" panels)
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!(d instanceof HTMLDetailsElement) || !d.open || d.classList.contains('manage')) return;
  const group = d.parentElement; if (!group) return;
  group.querySelectorAll(':scope > details[open]').forEach((o) => { if (o !== d && !o.classList.contains('manage')) o.open = false; });
}, true);
