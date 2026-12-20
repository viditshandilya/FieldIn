# FieldIn v82: status update (13 Dec 2026)

Supersedes the matching lines in the v78 report below.

## Verified
- Test suite: 364 of 364 pass (run on v81). `npm audit --omit=dev`: 0 vulnerabilities.
- APK download returns 200 with the Android package type. `.gitignore` and `.dockerignore` list keystores and password.txt.
- No emoji or symbol icons found in frontend, backend or scripts (Unicode range scan).
- 12 public pages at 360 px, light and dark: no horizontal scroll, no page errors.
- Added since v78: SOS location fix, static inline styles moved to CSS, Google sign-in for existing accounts (not tried with a real Google account).
- Local load test (1 CPU, 10,000 seeded users, 50 connections, rate limits raised): reads 413 to 1260 req/s with no errors; most burst logins were refused.

## Not done
- Copy rewrite, wider code cleanup, native Marathi review, load test on a staging server.

---

# FieldIn v78: status report (13 Dec 2026)

v78 = v77 + two fixes from a real-browser walk (see AUDIT-02-BUGS.md): card hover transform no longer moves the booking button (F-1), owner date inputs labelled (F-2). Suite: 358 of 358 pass (42 files). axe: 0 violations on owner and admin screens at 390 px, light and dark.


This file lists only what was run. v77 builds on v76. Details: AUDIT-02 to AUDIT-06 in this folder.

## Verified (commands run, results seen)
- `npm ci`, `npm run build:all` (94 pages): clean. Full suite: **356 of 356 tests pass** (41 files).
- APK download `/downloads/fieldin.apk`: 200 with the Android package type (v76 check; regression test in place).
- **CSP tightened:** `style-src` is `'self'`; inline style attributes remain allowed via `style-src-attr`. Two scripts that injected `<style>` now use `design.css`. 0 CSP violations in headless Chromium on 11 public pages, light and dark.
- **Accessibility:** axe-core (WCAG 2 A/AA) reports 0 violations on 13 pages (public and logged-in player) at 360 px, light and dark. Form labels are now linked to inputs. 0 tap targets under 44 px on the audited pages.
- **Layout fixes seen in screenshots:** compact venue filters on phones; hero ball no longer overlaps the eyebrow text.
- **Design tokens:** spacing, radius, motion, z-index, type and tap-size variables defined and used for z-index layers and touch targets. Not every old magic number in the CSS is migrated.
- **Error state:** "Try again" and offline message (Hindi included).
- **Android (static APK review):** AUDIT-06. One Medium finding (geolocation origin prefix match), three Low. Needs a code change in the app source, which is not in this repo.
- Earlier (v76): layout sweep of 11 pages at 6 widths in both themes, 60-check security probe, blog image fix, NUL-byte fix, Playo and Hudle audit from retrieved public listings.

## Not done
- Copy rewrite across the app; skeleton loaders on every list (a skeleton exists, not audited per page).
- Persona walkthrough is partial and simulated (AUDIT-05); owner, admin, booking and venue-page screens were not walked this round (no venues in the test database).
- End-to-end browser checks of booking and payment, chat, SOS and tournaments.
- Code cleanup pass; Android fixes (A-1 to A-4).
- 10,000 simultaneous users is not demonstrated (AUDIT-05-LOAD: login hashing is CPU-bound).
- About 790 inline style attributes remain.
- No Google login: needs an OAuth client ID from your own Google Cloud project.
- Marathi strings are machine drafts and need a native reviewer.

## Before going live
Set a real `JWT_ACCESS_SECRET`; set `PAYMENT_PROVIDER=razorpay` with keys (the demo notice then disappears); replace `YOUR-DOMAIN.com` in page metadata; run on more than one CPU core; get the Android A-1 fix built and signed by you; legal review of Terms, Privacy and Refunds.
