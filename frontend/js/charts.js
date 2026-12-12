// Small dependency-free SVG charts for the player profile. Every colour comes from the site's CSS variables
// (or a palette that passes 3:1 on both the light and the dark card), so the charts follow the active theme.
// Text is escaped because sport names come from the server.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const PALETTE = ['#16A34A', '#2563EB', '#EA580C', '#8B5CF6', '#DB2777', '#0891B2', '#B45309', '#64748B'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const num = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
const wrap = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };

/** Column chart. items: [{ label, value }]. Returns a div holding an svg (axis, gridlines, value on every column). */
export function columnChart(items, { unit = '', ariaLabel = 'Chart' } = {}) {
  const W = 320, H = 176, L = 30, R = 6, T = 20, B = 28, pw = W - L - R, ph = H - T - B;
  const max = Math.max(1, ...items.map((i) => i.value));
  const step = max <= 4 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5);
  const top = Math.ceil(max / step) * step;
  const y = (v) => T + ph - (v / top) * ph;
  const band = pw / items.length, bw = Math.min(34, band * 0.58);
  let g = '';
  for (let t = 0; t <= top; t += step) g += `<line class="${t === 0 ? 'ch-axis' : 'ch-grid'}" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="ch-tick" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`;
  items.forEach((it, i) => {
    const cx = L + band * i + band / 2, h = Math.max(it.value > 0 ? 3 : 0, (it.value / top) * ph), tip = `${esc(it.label)}: ${num(it.value)}${unit ? ' ' + esc(unit) : ''}`;
    g += `<g><title>${tip}</title>`
      + (it.value > 0 ? `<rect class="ch-bar" x="${cx - bw / 2}" y="${T + ph - h}" width="${bw}" height="${h}" rx="6"/><text class="ch-val" x="${cx}" y="${T + ph - h - 6}" text-anchor="middle">${num(it.value)}</text>`
        : `<rect class="ch-bar zero" x="${cx - bw / 2}" y="${T + ph - 2}" width="${bw}" height="2" rx="1"/>`)
      + `<text class="ch-lbl" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(it.label)}</text></g>`;
  });
  const summary = items.map((i) => `${i.label} ${num(i.value)}`).join(', ');
  return wrap('chart', `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(ariaLabel)}: ${esc(summary)}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`);
}

/** Donut + legend. items: [{ label, value, sub }]. More than 7 slices are folded into "Other". */
export function donutChart(items, { total, unit = '', ariaLabel = 'Chart' } = {}) {
  let rows = items.filter((i) => i.value > 0);
  if (rows.length > 8) { const rest = rows.slice(7); rows = rows.slice(0, 7).concat([{ label: 'Other', value: rest.reduce((a, b) => a + b.value, 0), sub: rest.reduce((a, b) => a + (b.games || 0), 0) }]); }
  const sum = rows.reduce((a, b) => a + b.value, 0) || 1, R = 52, C = 2 * Math.PI * R, GAP = rows.length > 1 ? 2.5 : 0;
  let off = 0, arcs = '';
  rows.forEach((r, i) => {
    const len = (r.value / sum) * C;
    arcs += `<circle class="ch-arc" cx="80" cy="80" r="${R}" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="22" stroke-dasharray="${Math.max(0.01, len - GAP)} ${C - Math.max(0.01, len - GAP)}" stroke-dashoffset="${-off}" transform="rotate(-90 80 80)"><title>${esc(r.label)}: ${num(r.value)} ${esc(unit)}</title></circle>`;
    off += len;
  });
  const big = num(total ?? sum);
  const svg = `<svg viewBox="0 0 160 160" role="img" aria-label="${esc(ariaLabel)}: ${esc(rows.map((r) => r.label + ' ' + num(r.value) + ' ' + unit).join(', '))}" xmlns="http://www.w3.org/2000/svg"><circle class="ch-track" cx="80" cy="80" r="${R}" fill="none" stroke-width="22"/>${arcs}<text class="ch-big" x="80" y="82" text-anchor="middle">${esc(big)}</text><text class="ch-lbl" x="80" y="99" text-anchor="middle">${esc(unit)}</text></svg>`;
  const legend = rows.map((r, i) => `<li><span class="sw" style="background:${PALETTE[i % PALETTE.length]}"></span><span class="nm">${esc(r.label)}</span><span class="v">${num(r.value)} ${esc(unit)}${r.sub != null ? ' · ' + esc(r.sub) : ''} · ${Math.round((r.value / sum) * 100)}%</span></li>`).join('');
  return wrap('chart donut', `<div class="donut-svg">${svg}</div><ul class="ch-legend">${legend}</ul>`);
}

/** Ring gauge for a 0-100 score (trust score). */
export function ringGauge(value, { max = 100, label = '', ariaLabel = 'Score' } = {}) {
  const R = 52, C = 2 * Math.PI * R, f = Math.max(0, Math.min(1, value / max));
  const tone = f >= 0.7 ? 'good' : f >= 0.4 ? 'warn' : 'bad';
  return wrap('chart ring', `<svg viewBox="0 0 160 160" role="img" aria-label="${esc(ariaLabel)}: ${num(value)} out of ${max}" xmlns="http://www.w3.org/2000/svg"><circle class="ch-track" cx="80" cy="80" r="${R}" fill="none" stroke-width="16"/><circle class="ch-ring ${tone}" cx="80" cy="80" r="${R}" fill="none" stroke-width="16" stroke-linecap="round" stroke-dasharray="${f * C} ${C}" transform="rotate(-90 80 80)"/><text class="ch-big" x="80" y="88" text-anchor="middle">${num(value)}</text>${label ? `<text class="ch-lbl" x="80" y="106" text-anchor="middle">${esc(label)}</text>` : ''}</svg>`);
}

/** "2026-07" -> "Jul" */
export const monthLabel = (ym) => MONTHS[Number(String(ym).slice(5, 7)) - 1] || ym;
