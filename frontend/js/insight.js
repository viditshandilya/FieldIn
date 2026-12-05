// FieldIn insight (v25): anonymous, privacy-first behaviour measurement. It answers: what do people look at first, what do they tap first,
// which section holds them longest, how deep do they scroll, where do they get stuck, and how long do they stay.
// NO cookies, NO IP, NO typed text, NO names or ids. Off when the browser says Do Not Track / Global Privacy Control.
const nav = navigator, conn = nav.connection || {};
if (!(nav.doNotTrack === '1' || nav.globalPrivacyControl)) {
  const t0 = performance.now();
  let sid = ''; try { sid = sessionStorage.getItem('fi_sid') || ''; if (!sid) { sid = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join(''); sessionStorage.setItem('fi_sid', sid); } } catch { sid = 's' + Math.random().toString(36).slice(2, 14); }
  const w = innerWidth;
  const ref = (() => { const r = document.referrer; if (!r) return 'direct'; try { const h = new URL(r).hostname; if (h === location.hostname) return 'internal'; if (/google\./.test(h)) return 'google'; if (/instagram|facebook|fb\./.test(h)) return 'social'; if (/whatsapp|wa\.me/.test(h)) return 'whatsapp'; if (/youtube|youtu\.be/.test(h)) return 'youtube'; } catch {} return 'other'; })();
  const route = () => { const h = location.hash.replace(/^#/, ''); const p = (h || location.pathname).split('?')[0]; return p.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id').replace(/\/[\w-]{20,}/g, '/:id').slice(0, 80) || '/'; };
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  // a label for a tapped thing: never text from the header / tab bar (it can hold a person's first name), never input values
  const labelOf = (t) => {
    const e = t.closest?.('a, button, summary, input, select, textarea, [role=button], .card, .l-card, .venue-card'); if (!e) return '';
    if (e.closest('#header, .site-header, #tabbar, .tabbar')) { const href = e.getAttribute('href'); return 'nav:' + (href ? href.replace(/^#|^\//, '').split('?')[0].replace(/[\w-]{20,}/g, ':id').slice(0, 30) : clean(e.getAttribute('aria-label') || 'menu')); }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName)) return 'field:' + (e.getAttribute('name') || e.type || 'x').slice(0, 20);
    return clean(e.dataset?.track || e.getAttribute('aria-label') || e.innerText || e.className);
  };
  let q = [], sent = 0, first = false, pages = 0, maxDepth = 0, active = 0, lastTick = performance.now(), visible = !document.hidden, interacted = false;
  const dwell = new Map(), enter = new Map();
  let cur = route(), ended = false;
  const push = (k, d = {}) => { q.push({ k, p: cur, d }); if (q.length >= 40) flush(); };
  const flush = () => {
    if (!q.length || sent >= 12) return;
    const body = JSON.stringify({ sid, events: q.splice(0, 60) }); sent++;
    try { if (!(nav.sendBeacon && nav.sendBeacon('/api/insight', new Blob([body], { type: 'application/json' })))) fetch('/api/insight', { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {}); } catch {}
  };
  const closeSections = () => { const now = performance.now(); enter.forEach((s, k) => { dwell.set(k, (dwell.get(k) || 0) + (now - s)); enter.set(k, now); }); };
  const summarise = () => {
    closeSections();
    const s = {}; [...dwell.entries()].filter(([, ms]) => ms > 1500).sort((a, b) => b[1] - a[1]).slice(0, 10).forEach(([k, ms]) => { s[k] = Math.round(ms / 1000); }); dwell.clear();
    if (Object.keys(s).length) push('dwell', { s });
    if (maxDepth) push('scroll', { depth: maxDepth }); maxDepth = 0;
  };
  const tick = () => { const n = performance.now(); if (visible && interacted) active += n - lastTick; lastTick = n; };
  push('session', { dev: w < 700 ? 'phone' : w < 1100 ? 'tablet' : 'desktop', w: Math.round(w / 50) * 50, fx: document.documentElement.dataset.fx || '', net: conn.effectiveType || '', save: !!conn.saveData, mem: nav.deviceMemory || 0, ref, lang: (document.documentElement.lang || '').slice(0, 5), ttl: Math.round(performance.now()) });
  pages = 1;

  // what they see: time each section is on screen (>= 40% visible)
  let io = null;
  const sectionLabel = (s) => clean(s.getAttribute('aria-label') || s.querySelector('h1, h2, h3')?.textContent || s.className.split(' ')[0] || 'section');
  const watch = () => {
    if (!('IntersectionObserver' in window)) return;
    io = io || new IntersectionObserver((es) => { const now = performance.now(); es.forEach((e) => { const k = sectionLabel(e.target);
      if (e.isIntersecting && e.intersectionRatio >= 0.4) { if (!enter.has(k)) enter.set(k, now); } else if (enter.has(k)) { dwell.set(k, (dwell.get(k) || 0) + now - enter.get(k)); enter.delete(k); } }); }, { threshold: [0, 0.4, 0.7] });
    document.querySelectorAll('#main > section, #main > .band, #main > .stats-strip, #main > .page-head, #main > .hero, #main .l-sec, #main .l-hero').forEach((s) => { if (!s.dataset.fi) { s.dataset.fi = '1'; io.observe(s); } });
  };
  let r1 = 0; const again = () => { cancelAnimationFrame(r1); r1 = requestAnimationFrame(watch); };
  const boot = () => { watch(); const m = document.getElementById('main'); if (m) new MutationObserver(again).observe(m, { childList: true }); };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
  addEventListener('hashchange', () => { summarise(); cur = route(); pages++; push('view', { n: pages }); });

  // what they do: first tap, every CTA, repeated frustrated taps, scroll depth
  let taps = [];
  addEventListener('pointerdown', (e) => {
    interacted = true; const lab = labelOf(e.target);
    if (!first) { first = true; push('first_touch', { t: Math.round(performance.now() - t0), target: lab || e.target.tagName.toLowerCase(), y: Math.round((e.clientY / innerHeight) * 10) / 10 }); }
    if (e.target.closest?.('main .btn, main a, main button')) push('cta', { target: lab });
    const now = performance.now(); taps = taps.filter((t) => now - t.t < 1000 && Math.hypot(t.x - e.clientX, t.y - e.clientY) < 40); taps.push({ t: now, x: e.clientX, y: e.clientY });
    if (taps.length === 3) push('rage', { target: lab || e.target.tagName.toLowerCase() });
  }, { passive: true, capture: true });
  addEventListener('scroll', () => { interacted = true; const d = Math.round(((scrollY + innerHeight) / Math.max(document.documentElement.scrollHeight, 1)) * 10) * 10; if (d > maxDepth) maxDepth = Math.min(d, 100); }, { passive: true });
  addEventListener('keydown', () => { interacted = true; }, { passive: true });
  const finish = () => { if (ended) return; ended = true; tick(); summarise(); push('end', { active: Math.round(active / 1000), total: Math.round((performance.now() - t0) / 1000), pages }); flush(); };
  document.addEventListener('visibilitychange', () => { tick(); visible = !document.hidden; lastTick = performance.now(); if (document.hidden) finish(); else ended = false; });
  addEventListener('pagehide', finish);
  setInterval(() => { tick(); flush(); }, 30000);
}
