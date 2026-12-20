# AUDIT 00: Map and baseline

Project: FieldIn (uploaded as `fieldin-v75.zip`; the folder inside is still named `fieldin-v58`, but the change logs run up to V68).
Everything below was read from the code or run on 12 Dec 2026. Nothing here is guessed.

## 1. Baseline (before any change)

| Check | Command | Result |
|---|---|---|
| Install | `npm ci` | OK, `npm audit --omit=dev`: 0 vulnerabilities |
| Backend build | `npm run build` (tsc) | OK, no errors |
| Site + dist build | `npm run build:all` | OK, 94 pages, JS+CSS 416.5 KB -> 95.7 KB brotli |
| Tests | `npm test` (PostgreSQL 16, local) | **317 passed, 0 failed**, 35 files, 76 s |
| Production boot | `node dist/server.js` run from `backend/` (as the Dockerfile does) | OK, migrations 001..027 applied on an empty DB |
| Smoke | `curl` on `/api/live`, `/api/health`, `/api/config`, `/`, `/venues`, `/login`, `/sitemap.xml`, `/robots.txt` | all 200 |
| APK | `GET /downloads/fieldin.apk` | **404** (see finding B-1) |

Not run yet: browser checks, load test (`load/`), Redis-backed rate limits (Redis was running locally but not exercised), Android app.

## 2. Baseline findings so far

- **B-1 (bug, release blocker):** `/downloads/fieldin.apk` returns 404 in production mode. `dist/downloads/fieldin.apk` exists (a real Android package, 37 KB), but `staticSite.ts` only serves extensions listed in its `TYPES` table and `.apk` is not in it. Needs a content type of `application/vnd.android.package-archive`. Also The APK is in both `frontend/downloads/` and `dist/downloads/`.
- **B-2 (hygiene):** `.gitignore` and `.dockerignore` do not list `*.jks`, `*.keystore`, `password.txt`. No such files are in the zip (checked by name only, none opened), but nothing stops them being committed later.
- **B-3 (hygiene):** the zip has no git history and no `docs/` folder.
- **B-4 (design, Phase 1):** emoji and symbols are used as icons in about 55 places: `main.js` (mobile bottom nav: 🏠🏟👥📅🧩👤🔔☰), `pages-booking.js` (sport cards 🏸🏀🏏⚽🏓🎾🏐🥎), `pages-pickup.js`, `pages-social.js`, `i18n.js`, plus `backend/src/domain/engagement.ts` (notification text 🎉🔁🏅💯🧭🎯🔥). Back arrows use the `←` character.
- **B-5 (design, Phase 1):** demo notice is a plain `<div class="demo-banner">` injected after `<body>` by `staticSite.ts` (`DEMO_BANNER`), only on `/index.html`.
- **B-6 (security, to verify in Phase 3):** CSP still has `style-src 'unsafe-inline'` (already noted in V58-CHANGES). `X-Frame-Options` is `SAMEORIGIN` while CSP says `frame-ancestors 'none'` (harmless, but inconsistent).
- **B-7 (memory/consistency):** I could not find Google login in the code (only unrelated "google" mentions in a few files). If you expected it in this build, it is not here.

## 3. Roles

Enum `user_role`: `PLAYER` (default), `VENUE_OWNER`, `TOURNAMENT_ORGANIZER`, `ADMIN`. Guards: `requireAuth`, `optionalAuth`, `requireRole(...)`, and the `ownerOnly` / `admin` bundles in `routes/marketplace.ts`.

## 4. Frontend routes (real URLs, served by `utils/spaRoutes.ts`)

Public and indexable: `/venues`, `/tournaments`, `/clubs`, `/leagues`, `/leaderboard`, `/play`, `/pickup`, `/news` (V68 notes), plus crawlable `/venue/<name>-<id>`, sport pages (`/football-jaipur` ...), area pages, blog (about 71 posts), static policy pages (about, contact, faq, terms, privacy, cookies, disclaimer, fair-play, guidelines, refunds).
Private (noindex): `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/players`, `/games`, `/rewards`, `/chats`, `/sos`, `/profile`, `/dashboard` (owner), `/owner` (list venue), `/admin`, `/book/:id`, `/booking/:id`, `/pay/:token`, `/squad/:id`, `/player/:id`, `/chat/:id`, `/pickup/:id`, `/club/:id`, `/league/:id`.
Old `/#/route` links are converted automatically.

Frontend modules (`frontend/js`): core, main (shell, nav), pages-booking, pages-social, pages-pickup, pages-dashboard, pages-owner-media, pages-chat, pages-clubs, pages-leagues, pages-tournaments, pages-play, pages-sos, news, i18n, i18n-errors, insight, charts, fx-* (visual effects). Largest: `styles.css` 71 KB, `pages-booking.js` 52 KB, `pages-social.js` 51 KB, `i18n.js` 36 KB.

## 5. API map (all under `/api`)

Legend: **P** public, **A** any logged-in user, **O** venue owner or admin, **AD** admin only.

**System / auth / profile (`routes/index.ts`)**
- P: `GET /live`, `/health`, `/version`, `/config`, `/sports`; `POST /auth/register`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/email/verify`, `/auth/refresh`, `/auth/logout`
- A: `POST /auth/email/send-verification`, `/auth/change-password`; `GET|PATCH|PUT /users/me`; `PUT /users/me/language`

**Venues, bookings, payments (`routes/marketplace.ts`)**
- P: `GET /venues`, `/venues/:id` (optional auth), `/venues/:id/slots`, `/social-proof`, `/catalogue`, `/i18n/languages`, `/i18n/:lang`, `/leaderboard`, `/shares/:token`
- A: `POST /bookings`; `GET /bookings`, `/bookings/:id`; `POST /bookings/:id/cancel|complete|attendance`; `GET /bookings/:id/advance-pay`; `POST /bookings/:id/advance/claim`; `POST /shares/:token/order|pay`; `POST /venues` (submit a venue); `GET /recommendations/venues`
- O: `GET /owner/venues`, `/owner/venues/:id/bookings`; `POST /owner/venues/:id/blocks|images`; `PUT /owner/venues/:id`, `/amenities`, `/faqs`, `/upi`, `/live`, `/women-hours`; `DELETE /owner/blocks/:id`, `/owner/venues/:id/images/:imageId`; `POST /owner/venues/:id/images/:imageId/cover`; `POST /owner/bookings/:id/advance/confirm|reject`

**Players and community**
- A: resumes (`/players/:id/resume`, `.pdf`), solo hub (`/solo`, `/solo/me`), chats (`/chats`, `/chats/:id/messages`, `/read`, `/chats/unread`), block/unblock (`/users/:id/block`), squads (`/squads`, `/squads/mine`, `/squads/:id`, `/requests`, `/invites`, `/close`, `/squad-requests/:id/decision`, `/squad-invites/:id/response`), friends, notifications, pickup games (`/pickup` and its join/cancel/balance/result), ratings, SOS (`/sos/contact`, `/sos/alert`), rain-cancel (`/bookings/:id/rain-cancel`)
- P/optional: tournaments, clubs, leagues (list and detail); A: create, register, withdraw, cancel; league `start` and `matches/:mid/result` are organiser or admin

**Rewards and engagement (A)**
`GET /rewards/wallet`, `/streak`, `/puzzle/status`; `POST /streak/checkin`, `/puzzle/start`, `/puzzle/submit`, `/rewards/redeem`, `/rewards/rvm`, `/rewards/referral`

**Admin (AD)**
`/admin/settlement`, `/demand-heatmap`, `/stats`, `/venues` (+ approve/reject), `/users` (+ status), `/rvm-codes`, `/i18n/*` (export/import/review/hide), `/news` (POST, DELETE), `GET /admin/insight/summary`. No admin screen for news (V68 note).

**Other**
- Anonymous behaviour tracking: `POST /insight`
- News and Best XI: `GET /news`, `GET /best-xi`
- Webhook: `POST /webhooks/razorpay` (signature-checked)
- SEO (root, not under `/api`): `/venue/:slugId`, `/sitemap.xml`, `/llms.txt`, `/robots.txt`
- Uploads: `/uploads/venues/:file` and `/uploads/venues/thumb/:file`

Total: about 154 route definitions across 12 route files.

## 6. Data

27 migrations (`database/migrations/001..027`), PostgreSQL exclusion constraint prevents double booking (`002_marketplace.sql`), photos stored in the database (`010`), refresh tokens stored hashed. Redis is optional (rate limiting when several servers run).

## 7. What this map does not cover yet

Request-level behaviour of each endpoint, ownership checks (IDOR), and every frontend screen. Those are tested in Phases 2 and 3 and recorded in their own files.
