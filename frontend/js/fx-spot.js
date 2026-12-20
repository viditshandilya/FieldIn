// v30: cursor spotlight on cards + 3D scroll-reveal. No libs. Off for reduce-motion / data-fx=off. Content is always visible if this file fails.
const fx = document.documentElement.dataset.fx || 'full';
const SPOT = '.card,.venue-card,.stat,.l-card,.sport-tile,.steps li,details,.panel,.promo-banner';
if (matchMedia('(hover:hover)').matches && fx !== 'off') {
  let raf = 0, ev = null;
  addEventListener('pointermove', (e) => { ev = e; if (!raf) raf = requestAnimationFrame(() => { raf = 0; const t = ev.target.closest && ev.target.closest(SPOT); if (!t) return; const r = t.getBoundingClientRect(); t.style.setProperty('--mx', (ev.clientX - r.left) + 'px'); t.style.setProperty('--my', (ev.clientY - r.top) + 'px'); }); }, { passive: true });
}
if (fx !== 'off' && !matchMedia('(prefers-reduced-motion:reduce)').matches && 'IntersectionObserver' in window) {
  const REV = 'main section, main .page-head, main .hero, main .stat, main .venue-card, main .sport-tile, main .steps li, main .promo-banner, main .card, main details, main .l-card';
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return; io.unobserve(e.target); const t = e.target; t.classList.add('rv-in');
    setTimeout(() => t.classList.remove('rv', 'rv-in'), 1300);
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  const scan = () => {
    const main = document.getElementById('main'); if (!main) return; let i = 0;
    main.querySelectorAll(REV).forEach((el) => {
      if (el.dataset.rv || el.closest('.rv') && el.closest('.rv') !== el) return; el.dataset.rv = '1';
      // Anything already on screen stays visible: hiding the first screen until this script runs delayed the page's main content.
      if (el.getBoundingClientRect().top < innerHeight * 0.92) return;
      el.style.setProperty('--rd', Math.min(i++ % 6, 5) * 0.06 + 's'); el.classList.add('rv'); io.observe(el);
    });
  };
  document.documentElement.classList.add('rv-on');
  let t = 0; const again = () => { clearTimeout(t); t = setTimeout(scan, 30); };
  const boot = () => { scan(); const m = document.getElementById('main'); if (m) new MutationObserver(again).observe(m, { childList: true, subtree: false }); };
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', boot) : boot();
}
export {};
