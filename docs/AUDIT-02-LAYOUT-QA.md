# AUDIT 02: Layout and screen QA (12 Dec 2026)

Method: real headless Chromium against the production build (`node dist/server.js`, demo data). Logged in through the real login form as a player, a venue owner (demo owner) and an admin. Every page at 360, 390, 768, 1024, 1280 and 1536 px, light and dark. Script: `docs/qa/layout-sweep.mjs`.

| Role | Pages | Page x width x theme checks | Horizontal overflow | JS errors |
|---|---|---|---|---|
| Public | 20 | 240 | 0 | 0 |
| Player | 8 | 96 | 0 | 0 |
| Owner | 2 | 24 | 0 | 0 |
| Admin | 1 | 12 | 0 | 0 |

Each logged-in role was confirmed to land on its own screen (profile, rewards, games, players, owner dashboard, list-your-venue, admin), not a redirect to login.

## Found and fixed
- **Blog images 404 in production (release bug).** All 71 blog posts and the blog index link `/blog-img/<slug>.svg`; `scripts/build-dist.mjs` never copied `frontend/blog-img/` to `dist/`. Fixed in `build-dist.mjs`; guarded by `tests/blogImages.test.ts`.
- **Demo notice "Learn more" tap target was 19 px tall.** Padded to a 35 px hit area.
- **Demo notice leaked global `<details>` styles** (white pill, wrong colour). Rebuilt as a button + panel; test forbids `<details>` in it.

## Open, minor
- Inline links inside table rows (for example player names on the leaderboard) are about 23 px tall. Not blocking.
- Layout was checked by script (overflow, errors, failed requests, tap targets) and by looking at screenshots of the admin screen and the notice. Not every screen was inspected by eye.
- Not covered: booking and payment flow screens end to end in the browser, tournaments/clubs/leagues detail pages with data, chat, SOS.
