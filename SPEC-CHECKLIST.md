# FieldIn: your spec and the "Complete Vision" PDF, checked against the code

Status was checked by searching this code, not by memory. "Done" means it exists in the code.
v24 adds: weather + turf quality, Live Cam, open pickup games (list + map), Elo rating per sport, auto team balancer.
**v24 has NOT been run against PostgreSQL** (the build environment had no database). Run `npm test` before you deploy.

## Your 4 tabs
| Spec | Status |
|---|---|
| Venues: sport filters, live occupancy, price, distance, book slot, split payment, per-person price | Done (venues, occupancy, split pay, flash/off-peak pricing) |
| Venues: **LIVE CAM badge**, **real-time weather / turf quality** | **Built in v24** (owner pastes a camera link; weather from Open-Meteo, cached 10 min; turf quality is the owner's 1-5 rating) |
| Tournaments: events, team capacity, register, cancel | Done (`/#/tournaments`, capacity is enforced in the database) |
| Matchmaking: squad requests, solo players, invites, per-head split, trust score | Done (`/#/players`) |
| Matchmaking: **open community pickup map** | **Built in v24** (`/#/pickup`; a simple dot map plus list; no street map tiles) |
| Eco-Rewards: RVM banner, **code redeem adds coins live**, store with redeem | **Done in v23** (store, coupons and referrals were already there) |

## PDF "Complete Vision": MUST-HAVE items
| Item | Status |
|---|---|
| Live occupancy | Done |
| Live Cam | Built in v24 (link opens in a new tab; no in-page video player) |
| Skill-based rating (Elo) per sport | Built in v24 (host records the result of an open game; shown on player profiles) |
| Auto team balancer | Built in v24 (host taps Balance teams in an open game) |
| Verified identity + on-time rate | Done (email verification, on-time rate on profile and resume) |
| No-show penalty + auto refund | Partly: trust score and no-show flag exist; refunds are store credit (see Refunds page) |
| Hyperlocal social proof ("12 players from your area") | Done ("+N players") |
| Captain and athlete leaderboard + referrals | Done |
| Eco-Rewards (RVM) | Done in v23 |
| Venue owner dashboard | Done |
| Split payment engine | Done |
| PWA, low-data | Done (installable, offline shell) |

## Strong-add and moonshot items found in the code
Done: off-peak and flash pricing, Hindi (more languages wait for native translators), women-only: **not built**, streaks: **not built**, seasonal leagues: **not built**, DigiLocker/Aadhaar: **not built**, sponsorship: **not built**, coaches: **not built**.

## Suggested order for the next rounds (smallest risk first)
1. Run `npm test` and fix anything it shows (v24 is untested against a database).
2. Use Elo in matchmaking suggestions (rating is only recorded and shown for now; squads and bookings do not use it yet).
3. Weather-based free reschedule of booked outdoor slots (v24 only shows the weather).
4. Women-only slots and streaks.

## What has and has not been run
- v24 backend (migration 018, weather, Live Cam, pickup, Elo, balancer) and its tests (`rating.test.ts`, `pickup.test.ts`, about 55 tests) were written but **never run**: no database and no internet in the build environment. JavaScript syntax of every frontend file was checked with `node --check`. TypeScript was not compiled.
- The Marathi draft CSV was rebuilt to match the new text list (534 strings, including the 13 RVM strings that were missing, so the 2 old failing language tests should pass). Hindi was added for every new text. The Marathi is a first draft and needs a native speaker.
- Nothing has been checked in a real browser, on a phone, with Docker, or on a real deploy.
