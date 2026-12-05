# v29 — real WebGL 3D + depth design system (frontend only, no API changes)
- `frontend/js/fx-gl.js` (new, ~14 KB, no libraries, CSP-safe): raw WebGL hero. Lit procedural sport ball (football, cricket, basketball, tennis, volleyball, plain),
  glowing pitch floor with markings, drifting light particles, pointer / phone-tilt / scroll parallax, glass chips.
  Hover or focus a sport pill -> the ball becomes that sport; auto-cycles when idle. Sport landing pages (`/cricket-jaipur` ...) lock to their sport.
  Other pages get a small spinning ball badge. Only one WebGL context at a time; pauses off-screen / hidden tab; `lite` tier = 1x DPR, 30 fps, fewer particles;
  `off` tier (reduce-motion, Data Saver, 2G) = nothing runs. No WebGL = old CSS ball stays.
- `styles.css` v29 block: 3D card depth + hover lift, floating sport emoji, extruded stat slabs, numbered 3D step discs, glowing promo banner,
  pressable 3D buttons, glass header/tab bar. Light and dark. Disabled on touch hover and reduce-motion.
- Wired into `main.js`, `build-pages.mjs`, `build-landing.mjs`, all built static pages; `sw.js` cache -> `fieldin-v29`.
## Verified (headless Chromium, software GL, mock sports API)
Home 1280 dark, 390 mobile, cricket landing 1280 light, sport switching, no JS errors, no horizontal overflow on home.
## NOT verified
Real phones / GPU speed, booking / chat / profile / owner screens (no backend here), `npm test` (needs Postgres), venue cards with real data.
## Revert
Remove `import './fx-gl.js'` from `main.js`, the fx-gl script tags, and the `/* ==== v29` blocks in `styles.css`.
