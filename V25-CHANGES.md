# v25 changes
- **3D on every page** (`frontend/js/fx3d.js`, rewritten): spinning sport ball in true CSS 3D (hero on home, hero on 12 static sport/info pages, small ornament in every app page header, corner ornament on pages without a header, e.g. login). The ball matches the page: cricket pages get a red cricket ball, football a football, etc. Mouse parallax on desktop, tilt on Android, scroll depth on iPhone. Cards fly in from depth as they scroll in; cards tilt under the mouse.
- **Speed safety**: effects tier chosen per device (`data-fx` full / lite / off). Print hides the 3D.
- **Insight** (`frontend/js/insight.js`, `backend/src/routes/insight.ts`, migration `021_insight.sql`, tests `backend/tests/insight.test.ts`): anonymous behaviour measurement + admin summary endpoint.
- All 20 static pages and both page builders (`build-pages.mjs`, `build-landing.mjs`) now load the 3D + insight scripts. Service worker cache `fieldin-v19`.
- Not changed: logo, colours, fonts, layout. Same design, 3D added on top.

## Checked here
- TypeScript build passes. Backend tests: 277 pass, 3 fail. The 3 failures were already in your zip and are not from v25: two in `languages.test.ts` (Marathi draft file text count), one in `rating.test.ts` (test expects Elo +10, code gives +14 for a new player).
- Rendered in Chromium: home, venues, login, 3 static pages, phone and desktop; no script errors; events reach the database.
- Not checked: a real low-end phone, Safari/iPhone, real traffic. Test on a real Rs. 10,000 Android before launch.
- Run migration: it applies automatically on server start. Run `npm run build:site` after setting SITE_URL (as before).
