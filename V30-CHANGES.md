# v30 — "Floodlight" redesign (frontend only; no API/DB changes)
New `frontend/design.css` (loaded last, on SPA + every static page) and `frontend/js/fx-spot.js`.
- Look: night-stadium aurora background + film grain, floating glass pill nav, huge editorial headline with animated gradient, glass hero search bar,
  glass cards with cursor-following spotlight, bento sports grid (per-sport colour glow, giant hero tile), shine-sweep gradient buttons,
  glowing 3D step discs, gradient stat numbers, giant FieldIn footer wordmark, floating mobile tab bar. Light and dark themes (follows OS).
- 3D: v29 WebGL hero ball/pitch + 3D scroll-reveal (rises out of depth) + hover lift.
- Fixed real bugs found while testing:
  1. "How it works" steps collapsed and overlapped the next sections after scrolling (fx-ui.js added class `fx-in`, which fx3d.js styles as position:absolute). Renamed to `fx-revealed`.
  2. v29 `main h2{position:relative}` broke visually-hidden headings (removed).
- Wiring: `main.js`, `build-pages.mjs`, `build-landing.mjs`, built html, `sw.js` cache `fieldin-v30`.
- Respects reduce-motion / data-fx=off (no reveal, no spotlight, no WebGL).
## Verified (headless Chromium, mock sports API)
Home 1280 dark + light, 390 mobile, FAQ page; 0 JS errors; 0 horizontal overflow.
## Not verified
Real devices/GPU speed; venue detail, booking, profile, chat, owner dashboard (need backend); `npm test`.
## Revert
Delete the `design.css` links, `fx-spot.js` import, and the `bento`/`fill` classes are harmless.
