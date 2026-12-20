# FieldIn v23: status report (honest)

## What this version is
v22 (your project) + a logo-based theme + env/SMS/auth hardening. It is NOT the full spec you wrote; the list at the bottom says what is missing.

## Built and checked in this version
| Item | Status |
|---|---|
| Logo from your artwork: header, footer, favicon, app icons 192/512/maskable/Apple, OG image 1200x630 | Done. Looked at desktop + phone screenshots of the home page only |
| Theme from logo: dark navy header, green-to-teal gradient buttons/hero, amber only for coins | Done (CSS override block at end of `frontend/styles.css`) |
| Hero 3D hidden below 1000px (it overlapped text on phones; also lighter on cheap phones) | Done |
| Home page at 360/390/768/1024/1280/1536 px: no horizontal scroll, no image without alt | Checked by script (home page only) |
| Friendly env errors: names the missing variable + command to make a secret | Done, has a test |
| `SmsProvider` interface + console driver (works) + MSG91 and Twilio drivers | Console tested. MSG91/Twilio NOT tested against live services |
| Disposable-email signup block (~70 domains + sub-domains) | Done, has tests. List is not complete |
| `.env.example`: ADMIN_EMAIL, SMS keys, Razorpay keys marked later | Done |
| Stale test fixed (sports count 7 -> 9, because migration 014 added sports) | Done |

## Test results (run in a sandbox with PostgreSQL)
See the bottom of this file for the exact numbers from the final run.

## Already in v22 (not rebuilt, not re-audited by me)
Refresh-token rotation, per-account lockout, Resend/SMTP email, rate limits, DB-level double-booking guard, venue store credit with ledger, half payment with owner confirmation, Hindi, tournaments, chat with report/block, PDF resume, SEO pages for 8 sports.

## Language by location (added after the first report)
- Database: `translation_languages` + `translations` (migration 015). Each language is `draft` or `reviewed`.
- Public API serves only reviewed languages; draft languages return 404 and are never listed. Verified in tests and in a real browser.
- Admin > Languages: download CSV for a native speaker, upload corrected CSV (saved as draft), "Make live" (needs reviewer name and 95% of texts), "Hide".
- Uploading into a live language sends it back to draft. Control characters removed; text is always shown as plain text.
- Website: language list = English + Hindi + live languages. State picked at signup suggests the local language (11 languages mapped across 36 states/UTs). First visit: if the phone language is offered, a one-time "Use FieldIn in ...?" appears. Choice is saved on the device.
- 11 new backend tests (admin-only access, draft hidden, coverage rule, hide, bad input).
- Language is now saved on the account too (`users.preferred_language`, migration 016, `PUT /api/users/me/language`). A new phone gets the saved language after login. Only English, Hindi or a live language is accepted. 3 tests.
- Marathi FIRST DRAFT (AI-written, NOT reviewed): `translations/marathi-FIRST-DRAFT.csv`, 430 texts. Upload it in Admin > Languages to practise; it is saved as draft. Do not show it to real users until a native Marathi speaker has corrected it.
- Not done: the other regional languages' text. Practice status: the owner said this project is for practice, not hosted yet.
- My sandbox database stores bytes not characters; I switched the two text columns to `text` so this cannot matter.

## Design pass v24 (after "project looks bad")
- Problems found on screenshots: random orange/purple venue gradients, venue name repeated on the picture, prices not lined up, amber/green promo banner (amber is reserved for coins), flat repeated sections, orphan sport tile, small type.
- Fixed: all sport colours now use the logo's green/teal/blue; venue cards aligned; promo banner in brand colours; larger type; section headings with brand accent; tinted section panels; feature icons; 3x3 sport grid; bigger inputs and buttons; dark-mode rules.
- Checked: 9 pages x 6 widths (360-1536 px): no horizontal scroll, no image without alt. Not checked: pixel-level overlap on every page, venue detail and owner pages by eye.

## NOT done (needs more work or your action)
- Phone OTP signup/login (mobile number is collected, but no OTP login yet)
- Owner approval email with signed single-use Approve/Reject links (ADMIN_EMAIL is read but not used yet)
- S3/R2 media storage, video upload, thumbnails/poster (v22 stores photos in the database, so they survive redeploys; no video)
- Razorpay driver skeleton and webhook verification (payments are still `mock`)
- Tamil/Telugu/Marathi/etc. TEXT: the system is built (see below) but the translations themselves are empty. A native speaker must fill them
- Weather note, live-games map, waitlist, recurring bookings, venue sub-ratings, area SEO pages beyond the 8 sport pages
- Competitor audit with web research (only v22's own notes exist)
- Load test on 20,000 users: NOT run. `load/bench.sh` and `load/seed-20k-users.sql` exist for you to run
- Security audit, `npm audit` fixes, THREAT_MODEL.md
- Screenshots of every page, automated overlap check across pages
- Placeholder domain `www.example-fieldin.com` is still in built pages: run `SITE_URL=https://yourdomain.in npm run build:site`
- Terms, Privacy, Refunds pages need a lawyer's review
- Tamil/Telugu/Marathi need native-speaker translations before showing them

## Next 5 steps
1. Phone OTP login. 2. Owner approval email + admin approve/reject. 3. R2 storage + video. 4. Razorpay driver. 5. Load test + security pass.

## Final run (clean install from the zip)
- `npm install`: ok (362 packages)
- `npm run typecheck`: passes
- `npm run build` (backend, tsc): ok, `dist/server.js` produced
- `vitest run`: 19 files, 212 of 212 tests pass (PostgreSQL, run in a sandbox)
- Frontend is plain files (no build step needed to view). Not run: load test, `npm audit` review, full-page screenshots.
