# AUDIT 02: Bugs found in browser walk (v78)

| ID | Severity | Steps | Root cause | Fix | Test |
|---|---|---|---|---|---|
| F-1 | High | Booking page on a desktop mouse: pick a slot, click "Hold slot & continue to pay". Click often did nothing (no request sent). | `.card:hover` lifted and tilted the whole card (translate3d + rotateX) and `.card:active` moved it again, so the button shifted between mouse-down and mouse-up. | `design.css`: no transform on hover or press for `.card`/`.panel`; press transform removed on venue, sport and league tiles. | `backend/tests/pointerStability.test.ts`; real Chromium mouse click now sends `POST /api/bookings` |
| F-2 | Low | `/owner`: three "block time" date inputs had no accessible name (axe `label`). | Missing `aria-label`. | Added `aria-label: 'Block date'`. | axe: 0 violations on `/owner`, light and dark |

## Walked in Chromium at 390 px (this session)
Player: register, venue list, slot, hold, mock pay, My games. Owner: dashboard, `/owner`. Admin: `/admin`. 0 console or HTTP errors, 0 horizontal scroll at 390 and 1280 px.
Not walked: cancel, split and half payment, chat, SOS, tournaments, owner uploads and pricing, admin approve/reject.
