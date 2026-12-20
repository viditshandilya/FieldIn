# v36 changes (speed, SEO, security, themes)

## How to use
- `npm run build:dist` makes `dist/` (the optimised site). The server serves `dist/` automatically when it exists; otherwise it serves `frontend/` as before (dev).
- The Dockerfile now runs `build:dist` for you. Set `PUBLIC_URL=https://your-real-domain` on the host: the server swaps the placeholder domain in every page (canonical, Open Graph, schema.org) for it.
- After you change anything in `frontend/`, run `npm run build:dist` again.

## Speed (measured on the real backend, phone width)
- Home page: 32 requests -> 15; layout shift 1.2 -> 0.07; JS+CSS about 520 KB -> about 87 KB brotli.
- JS is one hashed bundle, CSS is one hashed file; both cached for 1 year (`immutable`). Fonts cached 1 year. HTML always re-checked (304).
- Files are sent pre-compressed (brotli/gzip) from memory: no per-request CPU.
- Static pages load one small effects bundle instead of five separate scripts.
- Service worker: hashed files are cache-first; repeat visit about 230 ms; offline works.
- Footer and header space reserved so the page no longer jumps while loading.
- Favicon: old 94 KB (PNG inside SVG) replaced by 32 px PNG + favicon.ico. Icons and social image shrunk.

## Themes
- Light/dark toggle in the header (app and static pages). Default follows the OS; the choice is saved and applied before first paint (no flash). `theme-color` meta follows it.
- Automated contrast check (text on plain backgrounds): 0 misses in both themes on 6 pages. Text over gradients/images (hero) is NOT covered by that check.

## Security
- CSP tightened: images only from self/data/blob, styles and fonts only from self.
- Static server: `nosniff`, strong ETags, no directory access (files are looked up in a fixed list).

## Tests
- 277 of 280 pass. The 3 failures are not from this change: Elo test expects K=20 but code returns 28 for a player with 20 games; Marathi draft CSV has 534 rows vs 535 source strings.

## Not verified
- Docker build (no Docker here), real-network speed, contrast over hero gradients, visual spacing review of every page.
