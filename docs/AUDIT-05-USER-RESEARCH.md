# AUDIT 05: User research

**Simulated persona walkthrough. This is not real user data.** No real person was interviewed. The personas are hypothetical. "Observed" below means something I measured or saw in a screenshot of the running app at 360 px on 12 to 13 Dec 2026 (headless Chromium, empty demo database). Anything not observed is marked as a question to test with real people.

## Personas (hypothetical)
| # | Persona | Device and data | Worry | Leaves if |
|---|---|---|---|---|
| 1 | College student, tight budget | Android, prepaid data | Hidden fees, splitting cost | Total price is unclear before paying |
| 2 | Working professional | iPhone, Wi-Fi/5G | Time, last-minute slots | Search needs many taps |
| 3 | Parent booking for kids | Mid-range Android | Safety, trust | No clear cancellation and refund terms |
| 4 | Woman seeking women-only games | Android | Safety | Cannot tell women-only hours quickly |
| 5 | Turf owner, low tech skill | Cheap Android, Hindi | Mistakes in setup | Dashboard feels like a form maze |
| 6 | Academy coach | Android | Regular bulk slots | No repeat or group booking |
| 7 | Corporate HR, team day | Laptop | Invoices, group payment | No GST invoice or bulk flow |
| 8 | First-time smartphone user | Entry Android, small text | Typing, jargon | Tiny buttons, English-only terms |
| 9 | Hindi-first user | Android | Language | Untranslated screens |
| 10 | Admin or support person | Laptop | Moderation speed | Cannot find a user or booking fast |

## Walkthrough: what was observed
1. **Venues page, personas 1, 2, 8 (fixed).** At 360 px the Sport, Search and Date filters stacked and filled the first screen, so results were below the fold. Now Search is full width and the other filters sit two per row (screenshot checked).
2. **Home hero, persona 8 (fixed).** The decorative 3D ball overlapped the end of the eyebrow text. Ball reduced and text padded (screenshot checked).
3. **Tap targets, personas 1, 8 (fixed).** The notice dismiss button was 32 px and header buttons 42 px. Now 44 px on phones and touch screens; re-measured with 0 elements under 44 px on the audited pages.
4. **Forms, persona 8 and screen-reader users (fixed).** Labels were not linked to inputs on any `field()` form, so tapping a label did nothing and screen readers read nameless inputs. Now linked; city, area and name fields also carry `autocomplete`.
5. **Locked badges (fixed).** Unearned badges used 50% opacity and failed contrast in dark mode (axe). Restyled; axe now reports 0 violations on 13 pages in both themes.
6. **Errors, persona 8 (improved).** Error messages had no next action. They now show "Try again" and a specific offline message, with Hindi.

## Not walked (needs real testing)
Owner dashboard (5), repeat or group booking (6), invoices and bulk flow (7), Hindi coverage on every screen (9), admin search speed (10), women-only discovery (4), refund terms clarity (3), total price clarity before payment (1). The demo database has no venues, so venue-page and booking screens were not visually walked this round.

## Plan for real validation
- Recruit 10 people from the list above (at least 2 owners, 2 Hindi-first, 2 first-time smartphone users).
- Tasks: find an open evening slot; book and pay in demo mode; split cost with friends; cancel and read the refund; (owners) list a venue and confirm an advance; (admin) find a user and a booking.
- Watch: time to first booking, taps to booking, drop-off step, error rate, language switch use, owner setup completion, using the existing anonymous tracking in `insight.js`. Record sessions only with consent.
