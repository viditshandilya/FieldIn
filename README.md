# FieldIn: One Game. Unlimited Connections.

Book turfs and courts, split the bill, find players, build an athlete resume. One server runs the API, the database
migrations and the web app (installable PWA). Built from your Solo Founder MVP Roadmap and your HTML prototype.

## Run it on your PC (5 minutes, Windows / Mac / Linux)
Needs Node 20+ and Docker Desktop (open it and wait until it says "running").
```powershell
npm install
npm run setup      # creates your .env (with a random secret), starts the database, creates the test database
npm run dev        # open http://localhost:4000  (tables are created automatically)
```
`npm run local` does `setup` and `dev` together.
If you ever see **"Invalid environment configuration" / "DATABASE_URL: Required"**, it only means the `.env` file does not exist yet: run `npm run setup`.

Then, in a second terminal:
```powershell
npm run create-admin -- you@example.com 9876543210 "Your Name" "StrongPassw0rd"
npm run seed:demo        # optional: 3 labelled demo venues + 5 demo recycling codes (RVM-2026 ... RVM-2030)
npm run rvm-codes -- 50  # print 50 real one-time recycling codes (25 coins each) for machine receipts
npm test                 # backend tests, uses the fieldin_test database
```

## Host it (Render, free tier)
1. Push this folder to a GitHub repo (`.env` is git-ignored).
2. Render > New > Blueprint > select the repo. It reads `render.yaml`, creates Postgres + the web service.
3. After the first deploy, set `PUBLIC_URL` and `CORS_ORIGINS` to your site URL and redeploy.
4. Open the Render shell: `npm run create-admin -- you@example.com 9876543210 "Your Name" "StrongPassw0rd"`.
Any host that runs Docker works the same way (Railway, Fly.io, a VPS): set `DATABASE_URL`, `JWT_ACCESS_SECRET` (random, 32+ chars), `PUBLIC_URL`, `CORS_ORIGINS`, `NODE_ENV=production`.

## What's in it
| Roadmap item | Where |
|---|---|
| Venue browsing, sport filters, live occupancy, slot drawer | `/#/venues`, venue page |
| Smart booking, 10-min hold, **double-booking impossible** (PostgreSQL exclusion constraint) | `002_marketplace.sql`, `bookingService.ts` |
| **Split payment**: exact per-head split, one link per friend, confirms only when all paid | booking page |
| Payment provider abstraction (mock now, Razorpay slot ready) | `providers/payments.ts` |
| Off-peak pricing (weekday <=8am and 11am-3pm, 20% off) | `domain/money.ts` |
| Squad requests, solo player hub, invites; captain sees resume first | `/#/players` |
| Athlete resume + PDF export, hours-by-sport | `/#/profile`, `/api/players/:id/resume.pdf` |
| Trust score + captain no-show flag | `domain/money.ts`, attendance on booking page |
| **Crack the Grid**: 20 Sudoku levels, each cleared level = 1% off every booking (max 20%, 5 levels/day, anti-bot time gate, solution never sent to the browser) | `/#/play`, `puzzleService.ts`, `domain/puzzle.ts` |
| **Flash Slots**: an unbooked hour starting within 3 hours is 25% off automatically (never stacks with off-peak; bigger discount wins). Priced server-side, shown as \u26A1 on the slot | `domain/money.ts`, `venueService.ts`, `bookingService.ts` |
| **Tournaments**: host an event, register a team (capacity enforced under a database row lock, so concurrent sign-ups can never overfill), withdraw, cancel (teams are notified). Entry fee is shown and paid to the organiser directly; the app does not collect it | `tournamentService.ts`, `pages-tournaments.js`, migration 005 |
| **Venue photos, amenity picker, FAQ builder**: owners upload up to 8 photos (safely re-encoded, stored in the database so redeploys cannot delete them), tick amenities from a catalogue, and choose ready-made FAQ questions with pick-an-answer options (or write their own). Shown on the public venue page | `mediaService.ts`, `catalogue.ts`, `pages-owner-media.js`, migration 006 |
| **Email verification (Resend)**: one-tap link at sign-up, banner + resend, rate limits (1/min, 5/day), tokens stored only as hashes, optional `REQUIRE_VERIFIED_EMAIL` to gate booking/listing/hosting | `emailVerificationService.ts`, `providers/email.ts`, `pages-verify.js`, migration 007 |
| **Player chat**: one-to-one messages from a player's profile, inbox with unread badges, read tracking, block, spam limits (20 messages/min, 20 new chats/day), plain-text only. New messages arrive by polling | `chatService.ts`, `pages-chat.js`, migration 008 |
| **SEO**: pre-rendered home page, owner landing page, 7 sport pages, a crawlable page + structured data for every approved venue, automatic sitemap.xml/robots.txt, social sharing image, descriptive alt text | `routes/seo.ts`, `scripts/build-landing.mjs`, see GO-LIVE.md |
| **Forgot password**: emailed one-hour link, single use, logs out every device, same answer for unknown emails | `passwordResetService.ts`, `pages-social.js`, migration 011 |
| **Languages**: signup asks for the state and offers its language + Hindi + English; header language switch; Hindi pack covers nav, signup/login, home, venues, booking, players, Crack the Grid. A language appears only once its pack exists (`frontend/js/i18n.js`, add a `ta`, `te`... pack). Choice is saved per device | `i18n.js`, `core.js` h() |
| **Store credit**: cancel 6+ hours ahead and the money you paid stays as FieldIn credit (each payer of a split gets their own share back). The next booking uses it automatically and charges only the balance; credit a booking used comes back if it is cancelled in time or its hold lapses. Shown on Rewards and in the price breakdown. `CANCEL_REFUND_MODE=CREDIT_ONLY` (default) or `CHOICE` (credit or bank refund) | `creditService.ts`, `bookingService.ts`, migration 012, `tests/storeCredit.test.ts` |
| Coins wallet, rewards store/coupons, referrals | `/#/rewards` |
| **Eco-Rewards (public recycling machines)**: one-time codes printed on RVM receipts add 25 coins (set per batch). A code works once, ever (a single atomic database update, so two people racing for it cannot both win), 5 codes per person per day, 12 attempts per 15 minutes, admin makes batches (`npm run rvm-codes`, or `POST /api/admin/rvm-codes`). Card on the Rewards page, Hindi included | `rvmService.ts`, `rvm.test.ts`, migration 017 |
| Leaderboard from real activity, online now, friends | `/#/leaderboard` |
| WhatsApp share links, PWA install + offline shell, hyperlocal "+N players" | built in |
| Venue self-listing + admin approval, owner dashboard (bookings, block time) | `/#/owner`, `/#/admin` |
| Auth: bcrypt, rotating refresh tokens with reuse detection, roles, suspend, rate limits, helmet CSP | slice 1 + `middleware/` |

## Pages and policies
`npm run build:pages` regenerates the static pages (About, Contact, FAQ, Terms, Privacy, Cancellation & Refunds, Cookies, Crack the Grid Rules, Community Guidelines, Disclaimer) and the shared footer from `scripts/build-pages.mjs`.
**Before you go live, edit the `CONFIG` block at the top of that file** (support email, privacy email, phone, legal name) and run the command again. Have a lawyer read the policies once; they are written for this app's actual behaviour but are not legal advice.

## Important: payments are simulated until you add Razorpay keys
`PAYMENT_PROVIDER=mock` approves every payment instantly. **No real money moves.** The Razorpay integration is already built (orders, checkout with UPI/cards/netbanking, signature check, webhook safety net). To take real payments: create a Razorpay account, set `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, add the webhook URL in the Razorpay dashboard, and test with Razorpay test keys first.

## Not built yet (per your roadmap)
Hindi for the remaining screens and the other Indian languages, Elo rating engine, auto team balancer, full venue calendar, weather badge, real-time chat. Tournaments and Community tabs from the prototype are not in this build.

## Verified vs not verified
Verified here: 75 automated tests on PostgreSQL 16, a scripted end-to-end run against the built server, and a real-browser (Chromium) run of signup, booking, split payment, rewards and every main page with no console errors.
Not verified: `docker build` / `docker compose` / Render deploy (this environment has no Docker), and the iOS/Android install prompt.

## Half payment: half now, half at the venue (no payment gateway needed)
How it works:
1. The venue owner adds their **UPI ID** on the owner page (card "Half payment"). Without a UPI ID the option is not offered at that venue.
2. A player picks **"Half now, half at the venue"**. The slot is held for 45 minutes (`ADVANCE_HOLD_MIN`). They see a UPI QR and a "Pay with UPI app" button for exactly half the price (after discounts and any credit). The money goes **straight to the venue's UPI**; FieldIn never holds it.
3. The player types the UPI reference number and taps "I have paid". This does **not** confirm anything (and stretches the hold up to 3 hours so the owner has time).
4. The owner checks their UPI app and taps **"Money received"**. Only then is the booking confirmed. "Not received" releases the slot. A player can never mark an advance as paid through the normal pay link (tested).
5. The rest is paid at the venue. The owner list shows "collect Rs. X at venue".

Cancel / reschedule: 6+ hours before the start, the advance becomes **venue credit**: show-only money in the player's FieldIn account, usable **only at that same venue**, taken off the next booking there automatically (and, if it covers the whole advance, the new booking confirms at once). Under 6 hours, the venue keeps the advance. Nothing is ever sent to a bank, because FieldIn does not hold the money. One UPI reference number can back only one live booking.

Tests: `backend/tests/advancePayment.test.ts` (19 tests). Migration: `database/migrations/013_advance_payment.sql`.

## Languages: how to add Tamil, Telugu, Marathi and others
Signup suggests the language of the chosen state, and the user can change it. Only languages that have a reviewed pack are offered; the rest fall back to Hindi/English. Run `npm run export:translations` to get `translations/translation-template.csv` (English, Hindi reference, blank Tamil/Telugu/Marathi columns). Give it to a native speaker, then add the reviewed column as a pack in `frontend/js/i18n.js`.
