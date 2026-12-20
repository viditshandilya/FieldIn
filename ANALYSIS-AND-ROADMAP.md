# FieldIn: competitor analysis and roadmap

## What was done in this round
- New logo (`frontend/logo.svg`): a location pin (find a venue near you) containing a top-down pitch with an amber ball at kickoff. Green + navy match the brand and work on light and dark backgrounds.
- Logo is used in the header, the footer, every page, the favicon, the PWA/app icons (192, 512, maskable, Apple touch) and the 1200x630 social-share image.
- Service worker cache bumped to `fieldin-v6` so returning visitors get the new icons.

## What competitors' users complain about (Playo, Hudle)
Sources: app-store and review-aggregator pages (Playo/Hudle store listings, Kimola and JustUseApp review summaries). These are summaries, not a full review audit.
| Complaint seen | Where | What FieldIn should do |
|---|---|---|
| Booking fails, app crashes, slow loading | Playo | Load-test before launch (`load/bench.sh`); keep the PWA light; show a clear error with a retry |
| Booking option hard to find from the first screen | Playo | Keep "Book a venue" the main action on the home page |
| Cancellation/booking-update notices unreliable | Playo | Email every booking change; show refund amount BEFORE cancelling (already built) |
| Support ignores emails/complaints | Playo | Publish a real support phone/WhatsApp and a reply-time promise; answer fast |
| Spam from other users; ads | Playo | Chat limits exist; add report + block (block exists); no ads |
| Spam calls right after signup | Hudle | Never share phone numbers; say so on the signup page |
| Location could not be set | Playo | Jaipur-only: let people pick an area, do not force GPS |
| Both are national; neither is Jaipur-deep | both | Win locally: every Jaipur venue, accurate hours, real photos, local support |

## Honest status of your goals
- "Best logo / 3D website": logo done. The 3D is light (hero parallax and card tilt for mouse users only). Not tested on tablet.
- "Understood by everyone in India": the biggest gap is the **Hindi toggle** (listed as not built in README). Needs every screen's text moved to a translation file. Recommended next step.
- "Manage 100,000 people": architecture is sound (DB-level double-booking protection, pooled connections, rate limits, caching), but **I could not load-test it here** (no database or network). Run `bash load/bench.sh` on a real plan and check DEPLOY.md section 4 and SCALING.md. Rate limits are per process; move to Redis before running 2+ servers.
- Payments are still `mock` (no real money). Razorpay must be finished before real customers.

## Must-do before launch
1. Set your real domain: `SITE_URL=https://yourdomain.in npm run build:site`. The built pages currently contain the placeholder `www.example-fieldin.com` in canonical links and structured data, which would hurt SEO if shipped.
2. Edit the `CONFIG` block in `scripts/build-pages.mjs` (support email, phone, legal name) and rebuild.
3. `npm install && npm test` (needs Docker Postgres). Not run here.
4. Test at 768px and 1024px widths and on a real phone.
5. Finish Razorpay, turn on database backups, add UptimeRobot.
6. Have a lawyer read Terms, Privacy and Refunds.

## Round 2: languages (done) and ideas to beat Playo/Hudle in Jaipur
Done: state picker at the top of signup suggests that state's language; header language switch; Hindi pack. Tamil, Telugu, Marathi etc. are mapped but NOT offered until a pack exists. Get each one written/reviewed by a native speaker, then add it to `PACKS` in `frontend/js/i18n.js` (about 250 strings). The chosen language is saved on the device only; saving it on the account needs a small backend change plus tests.
Ideas, in the order I would build them for Jaipur:
1. **UPI-first payments** via Razorpay (GPay/PhonePe/Paytm, cards, netbanking) plus a **Pay at venue** option (Hudle offers it). Keep split-pay links, they are already built.
2. **WhatsApp confirmations and reminders** (India's default channel). Needs WhatsApp Business API approval and has a per-message cost.
3. **Reliability promise**: if a venue cancels, instant refund plus a coupon; show the venue's cancel rate and your support reply time on the page.
4. **Rain and weather badge** on outdoor turfs, with a free-reschedule rule agreed with each venue.
5. **Jaipur-only community**: colony-vs-colony and college leagues (area leaderboards), weekend tournaments with local sponsors.
6. **Zero-spam pledge** on signup and in the privacy page (competitors are criticised for spam), and keep it true: never share phone numbers.
7. **Low-data mode** and image sizes tuned for 4G; the PWA already works offline for venue lists.

## Round 3: store credit on cancellation (done) and what is left
Done: cancel 6+ hours ahead keeps the money as FieldIn credit; the next booking uses it automatically and charges only the balance. Details in README and `refunds` page. 11 new tests in `backend/tests/storeCredit.test.ts` (NOT run here: no database).
Business/legal choices for you:
- Credit never expires in this version. Decide whether to add an expiry.
- Default mode is CREDIT_ONLY. Customers often expect a refund to their bank; if that causes complaints, set `CANCEL_REFUND_MODE=CHOICE`. Have a lawyer read the Refunds page, because rules about stored value and refunds apply in India.
- Cancelling inside 6 hours still returns nothing (same as before).
Still open (needs you, not code): real domain in `SITE_URL`; support email/phone in `build-pages.mjs`; Razorpay keys; native translators for Tamil/Telugu/Marathi and others; real venues and photos for Jaipur; running `npm test` and a load test; testing on tablet.

## Round 4: half payment (advance to the venue) and venue credit (done)
Done: half now / half at the venue with the advance paid to the owner's UPI by QR or link, owner confirmation, venue-only credit after a 6h+ cancel or reschedule, owner screens, Hindi strings, refund page and FAQ updated, 19 new tests (192 total, all passing on PostgreSQL 16).
Things to know before launch:
- **Confirmation is manual.** FieldIn cannot see the owner's bank, so the owner must tap "Money received". Slow owners mean unconfirmed bookings; the hold is stretched to 3 hours after the player claims payment, then it lapses. Add WhatsApp/SMS alerts to owners next.
- **Venue credit never expires** in this version and is not cash. Ask a lawyer whether stored-value rules apply, and decide on an expiry.
- **Disputes.** If an owner rejects a real payment, the player must be repaid by the venue directly. Publish a support number for this.
- **Payouts/reports.** Credit used at a venue should be reflected in what the venue is owed. There is no payout report yet.
- Tamil, Telugu, Marathi and others still need native-speaker translations (template in `translations/`).
- Not done in this round: Razorpay in production, load test at 100,000 users (never run here), tablet and real-phone testing, backups.

## Round 5: server messages in Hindi, header buttons (done)
- Fixed: error messages from the server (for example "An account with this email already exists") stayed in English on a Hindi page. `ApiError` in `frontend/js/core.js` now translates every server message and every field hint through `tr()`. About 140 server messages have Hindi in the new `frontend/js/i18n-errors.js`. When you add a new message in the backend, add its Hindi line there too (an untranslated message simply shows in English).
- Fixed: the Log in / Sign up buttons in the header wrapped onto two lines in Hindi (`white-space: nowrap` in `styles.css`).
- `npm run export:translations` now also exports the server messages, so Tamil/Telugu/Marathi translators get them too.
- Service worker cache bumped to `fieldin-v10`.
- Checked against your half-payment requirement: advance to the venue's UPI, owner confirms, cancel/reschedule 6h+ ahead keeps the advance as venue-only credit, and the next booking at that venue deducts it. This was already built in v17; there is no separate "reschedule" button, a player cancels and rebooks and the credit is applied automatically.
- NOT verified in this round: the sandbox had no PostgreSQL, so the backend test suite (192 tests) was not re-run here. Only the frontend files changed, and they pass a syntax check and a Hindi lookup smoke test. Run `npm test` on your machine before deploying.
