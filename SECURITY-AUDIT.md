# FieldIn v52 security audit vs the two reels (code review)
Reels checked: (1) "your vibe-coded website is one leak away" (admin routes, endpoints, rate limiting, debug mode, files, secrets) and (2) "things a hacker will try on your vibe-coded app" (ID tampering, price tampering, coupon abuse, prompt injection, malicious upload, JWT manipulation, RLS bypass).
Method (v52): read the code, ran the full stack (Postgres 16 + Redis), ran all 280 tests (all pass), ran `npm audit --omit=dev` (0 vulnerabilities after the zod upgrade), and attacked the running server (results below).

| Attack | Result | Evidence |
|---|---|---|
| ID tampering (/user/1001 to 1002) | PASS | Bookings, chats, owner venues, blocks and shares check the owner or participant in the query itself. Chats of strangers answer "not found". IDs are UUIDs, not counters. Player resume is visible to logged-in users by design (name, city, stats, bio only). |
| Price tampering | PASS | The client never sends a price. `bookingService` reads the venue price from the database and recomputes off-peak, flash, Sudoku and coupon discounts on the server. |
| Coupon reuse / race | PASS | Coupon row is locked `FOR UPDATE`, must belong to the user, is marked used in the same transaction, restored on cancel. Total discounts are capped by a monthly budget. |
| Payment forgery | PASS | Razorpay webhook is HMAC-verified on the raw body; a payment proof must match the order created for that share, payer and amount. |
| Prompt injection | N/A | FieldIn has no AI assistant. If one is added: never give it database access, and never let it act as a different user. |
| Malicious file upload | PASS | Only jpeg/png/webp, 5 MB, decoded and re-encoded to WebP (metadata and GPS stripped), stored in the database, served with `nosniff` and `default-src 'none'`. Nothing uploaded is ever executed. |
| JWT manipulation | PASS | HS256 is pinned on sign and verify (no `alg: none`). The role is NOT trusted from the token: it is re-read from the database (5 s cache), so a forged or stale role changes nothing, and suspended users are cut off. Refresh tokens are random and stored as hashes. |
| RLS bypass | PASS (app level) | FieldIn uses its own Postgres user, not a public database API, so row security is done in the queries above. Confirm the DB user is not a superuser. |
| Admin routes | PASS | Every `/api/admin/*` route has `requireAuth` plus `requireRole('ADMIN')`; owner routes also check venue ownership. |
| Rate limiting | PASS | Global per IP or user, a stricter login/register limit, a per-account wrong-password limit, a heavy limit for PDF. Set `REDIS_URL` when running more than one server. |
| Debug mode / error leaks | PASS | Errors return a generic message, details only go to logs; `x-powered-by` is off. `/api/version` shows only the 7-char commit and start time. |
| Exposed files | FIXED | A stray `dump.rdb` (Redis dump) was in the project root. Removed, and `*.rdb`, `*.pem`, `*.key`, `.env.*` are now ignored by git and Docker. The web server only serves an allow-list of file types from the build folder (no `.env`, `.map`, `.sql`). |
| Secrets | PASS | `.env` is not in the repo; the server refuses to start in production with a dev JWT secret. No keys found in the code. |
| XSS | PASS, 1 note | Frontend escapes text; SEO pages escape every database value. Note: `style-src` still allows inline styles, and the refresh token lives in localStorage, so a future XSS bug would be more costly. Keep the strict `script-src 'self'`. |

## To do on your side
1. `npm test` and `npm audit --omit=dev`; turn on GitHub Dependabot.
2. Rotate any secret that was ever pasted into a chat or committed.
3. Before real money: `PAYMENT_PROVIDER=razorpay`, database backups on, DB user not superuser, TLS to the database.

## Live attack test on the running server (v52)
| Attack | Result |
|---|---|
| Admin routes as normal user / no token | 403 / 401 |
| JWT with `alg: none` claiming ADMIN | 401 |
| JWT re-signed with the (dev) secret claiming ADMIN | 403, because the role is read from the database |
| Booking with a fake `totalPaise: 1` | server charged the real price (120000 paise) |
| Reading or cancelling another user's booking | 404 / 403 |
| Another user's owner routes | 403 |
| Invented coupon code | 400 |
| PHP file uploaded as an image | 403 |
| `/.env`, `/package.json`, `/dump.rdb`, `/.git/config`, `../` tricks, `.map`, `/api/debug` | all 404 |
| SQL injection in login, script tag in name | 401, 400 |
| 40 wrong passwords in a row | blocked with 429 from the 11th try |
| 300 KB request body | 413 |
| Bad ID in URL | clean 400, no stack trace |
| Headers | CSP, HSTS, nosniff, frame protection, no-referrer present; X-Powered-By removed |

## What changed in v52
- `zod` upgraded (high-severity memory advisory) and the one incompatible call fixed. Typecheck clean, 280/280 tests pass.
- Marathi draft file was 3 strings short (the new refund texts); added, so the language test passes again.
- Removed the stray `dump.rdb`; git/Docker ignore secrets and dumps.
- Phone: the "confirm your email" banner was a quarter of the screen on every page; now one compact row.
- Text fix: "+1 players ... are already" now reads "+1 player ... is already".
- Service worker cache bumped so phones pick up the new CSS.
