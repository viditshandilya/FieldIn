// Makes one 1200x630 illustration per blog post: SVG (hero) + PNG (share image). Run by build-blog.mjs.
import fs from 'node:fs'; import path from 'node:path';
const COL = { football: ['#0B3D2E', '#1FA463'], cricket: ['#12324F', '#2E86C1'], badminton: ['#3B1F5E', '#8E5CD9'], pickleball: ['#5A2A0F', '#E08A2B'], padel: ['#0F4C5C', '#2BB5C8'], basketball: ['#5C1A1A', '#E0572B'], volleyball: ['#4A3B0F', '#D9B02B'], default: ['#0B3D2E', '#52E979'] };
const ICON = { football: '<circle cx="1000" cy="315" r="110" fill="none" stroke="#fff" stroke-width="10"/><path d="M1000 235l45 33-17 53h-56l-17-53z" fill="#fff"/>', cricket: '<rect x="990" y="190" width="30" height="230" rx="10" fill="#fff"/><circle cx="1060" cy="400" r="30" fill="#fff"/>', badminton: '<ellipse cx="1000" cy="270" rx="70" ry="90" fill="none" stroke="#fff" stroke-width="10"/><path d="M1000 360v110" stroke="#fff" stroke-width="14"/>', default: '<path d="M1000 200l90 150h-180z" fill="#fff" opacity=".9"/><circle cx="1000" cy="400" r="45" fill="#fff"/>' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function wrap(text, size, maxW) { const cw = size * 0.56, words = text.split(' '), lines = []; let cur = ''; for (const w of words) { if ((cur + ' ' + w).trim().length * cw > maxW && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); } if (cur) lines.push(cur); return lines; }
export function svgFor(p) {
  const [a, b] = COL[p.sport] || COL.default; let size = 58, lines = wrap(p.title.split(':')[0], size, 720);
  while (lines.length > 4 && size > 38) { size -= 4; lines = wrap(p.title.split(':')[0], size, 720); }
  const y0 = 315 - ((lines.length - 1) * size * 1.2) / 2;
  const t = lines.map((l, i) => `<text x="70" y="${Math.round(y0 + i * size * 1.2)}" font-family="Arial,Helvetica,sans-serif" font-weight="800" font-size="${size}" fill="#fff">${esc(l)}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1200" height="630" fill="url(#g)"/><circle cx="1000" cy="315" r="230" fill="#fff" opacity=".08"/>${ICON[p.sport] || ICON.default}${t}<text x="70" y="570" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="30" fill="#fff" opacity=".85">FieldIn · Jaipur</text></svg>`;
}
export async function makeImages(posts, dir) {
  fs.mkdirSync(dir, { recursive: true }); let sharp = null; try { sharp = (await import('sharp')).default; } catch {}
  for (const p of posts) { const svg = svgFor(p); fs.writeFileSync(path.join(dir, `${p.slug}.svg`), svg); if (sharp) await sharp(Buffer.from(svg)).png().toFile(path.join(dir, `${p.slug}.png`)); }
  return !!sharp;
}
