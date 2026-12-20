# v27 — final polish: remaining audit fixes + motion/UI layer

## New (frontend only, no API changes)
- `js/fx-ui.js` + self-hosted `js/vendor/anime-lite.js` (anime.js 5.0.0, tree-shaken to animate/stagger/svg, ~17 KB gzip, lazy-loaded).
  Aurora hero (logo colours), hero headline word reveal, stat count-up, spotlight glow on cards, magnetic hero buttons,
  staggered "How it works" steps and slot grids. Obeys the existing `fx3d.js` tier: reduce-motion / Data Saver / 2G => nothing runs;
  weak phones => `lite` (no aurora animation, no magnet). Only transform/opacity are animated. CSP-safe (`'self'` only).
- Loaded on the app (`main.js`) and on every static page (`build-pages.mjs`, `build-landing.mjs` templates updated).

## Fixes from the full audit
1. Leaderboard showed `[object HTMLDivElement]` instead of player names (`pages-social.js`: array passed to `replaceChildren`).
2. `build-landing.mjs` no longer overwrites the themed `landing.css` (it now copies `scripts/landing.template.css`).
3. Dark home: stat cards were white (2.2:1) -> theme cards. Light stat numbers were mint-on-white (1.6:1) -> solid green.
4. Disabled buttons, booked slots, amber "slots left", global `small{opacity:.8}`, leaderboard rank colour -> readable.
5. Dark mode "Cancel" white slab -> outlined danger button. Footer links / "← All venues" now >= 44px tap height.
6. Off-brand colours replaced with logo palette: emails (#10B981), resume PDF, OG image (now includes the logo), `seo.ts` theme-color
   (#0B1F3A -> #050B14) and inline #86EFAC, confetti, 3D chip.
7. `sw.js` cache -> `fieldin-v27` (+ new files precached).

## Not done / not verified
- ECharts was NOT added: it is ~1 MB minified and the owner dashboard has no analytics endpoint to feed it. Add it with a lazy `import()` only when an analytics API exists.
- Tested in headless Chromium with a mock API (home, a sport landing page, FAQ; light/dark; 390 & 1280 px). Booking/chat/profile screens, real phones, emails and the PDF were not rendered here.
- Backend TypeScript was edited (colour strings only) but not recompiled here.
- Contrast on gradient backgrounds (hero, gradient buttons) was checked by eye/design, not by the automated audit.
## Revert the motion layer
Remove `import './fx-ui.js'` from `main.js`, the fx-ui script tags, and everything from `/* ==== v27` in `styles.css` (keep the contrast fixes above the "Motion layer" comment if wanted).

## v27.1 — all-screen responsive + visible redesign
- Responsive from smartwatch to 4K/5K: <=300px watch layout (logo + menu, 1 column, icon-only tab bar, no 3D ball), phones with notch safe-areas,
  landscape phones, tablets (2 columns), laptops, and big screens/TVs (layout scales up in steps from 1600px to 5000px so it fills the screen).
  Checked at 240, 320, 390, 600, 768, 1024, 1440, 1920, 2560, 3840 px: no horizontal page overflow.
- Visible design changes: live-pulse eyebrow, scrolling sports/benefits ticker, bento "why FieldIn" grid, bigger section headings,
  logo-gradient scroll progress bar.
