# FieldIn: running for 10,000 users

## Measured (1 CPU / 4 GB sandbox, 50 concurrent users, Postgres on same machine, 10k users + 96k attendance rows)
| Endpoint | Before | After |
|---|---|---|
| GET /venues | 152 rps, p50 318 ms | 2,200 rps, p50 17 ms |
| GET /leaderboard | 8 rps, p50 3,304 ms | 637 rps, p50 71 ms |
| GET /solo | 17 rps, p50 2,398 ms | 1,992 rps, p50 23 ms |
| GET /users/me | 702 rps, p50 52 ms | 1,242 rps, p50 38 ms |
| POST /auth/login | 0 completed in 6 s (server frozen) | 5 rps per core; site stays responsive (health < 25 ms during login storm) |

## What changed
1. bcryptjs (pure JS, froze the whole server) -> native bcrypt (thread pool).
2. Leaderboard computed once per 30 s and shared; friend status only looked up for the rows returned.
3. Solo page: ~200 queries/request -> cached list (15 s) + cached resumes (30 s).
4. Cache with single-flight for /venues, /social-proof, online-now (stampede-proof).
5. gzip compression, static JS/CSS caching, trimmed request logging.
6. DB pool configurable, statement timeout, idle-error handler, fail-fast connection timeout.
7. WORKERS=N cluster mode with auto-restart; expiry sweep guarded by a Postgres advisory lock.
8. Crash guards, keep-alive tuned for load balancers, graceful shutdown.
9. render.yaml: paid plans (free plan sleeps = downtime), WORKERS/DB_POOL_MAX.

## Before launch (not done in code: needs your infrastructure)
- Run >= 2 app instances behind a load balancer + a managed Postgres with daily backups.
- Put Cloudflare (free) in front: CDN for static files, DDoS shield. Then set `trust proxy` to 2 hops.
- Rate limits are per-process (in-memory). With many instances, add a Redis store (REDIS_URL already in .env).
- Login cost: BCRYPT_ROUNDS=12 is ~200 ms CPU per login. Fine for normal use; 10-11 if you expect a launch-day login burst.
- Monitoring: UptimeRobot on /api/health + Sentry. Re-run `load/bench.sh` after every big change.
- PAYMENT_PROVIDER=mock means NO real money is collected. Switch to razorpay before real bookings.
- Leaderboard/solo/venues can be up to 15-30 s stale by design.

# 20,000 users: measured (v3)
Test box: 1 CPU, Postgres on the same machine (pessimistic: a real host puts the DB on separate hardware). 20,000 users, 96,000 attendance rows, 50 concurrent connections, rate limits lifted for the test only.
| Endpoint | rps | p50 | p99 | errors |
|---|---|---|---|---|
| GET /venues | 719 | 62 ms | 151 ms | 0 |
| GET /solo | 521 | 86 ms | 367 ms | 0 |
| GET /users/me | 411 | 114 ms | 217 ms | 0 |
| GET /leaderboard | 148 | 294 ms | 1,037 ms | 0 |
| POST /auth/login (bcrypt 12) | 3 | 3,268 ms | 5,371 ms | 0 |

**How to read this.** 20,000 *registered* users is easy. 20,000 *at the same moment* is about 3,000-4,000 requests/second, which is more than one CPU serves. To cover it:
1. Cloudflare in front, with a Cache Rule that caches `GET /api/venues*` (the API now sends `s-maxage=30`). Most browsing then never reaches your server.
2. 2+ app instances with WORKERS = CPU cores, and `REDIS_URL` set so rate limits are shared (verified: 5 allowed, rest blocked across 2 workers).
3. `BCRYPT_ROUNDS=10` (now in render.yaml). Login is the slowest call: at 12 rounds one core does about 3 logins/s. Sessions last 30 days, so only first-time logins pay this.
4. Leaderboard is the slowest read (p99 ~1 s on a cold cache). It is cached 30 s; consider a materialised view above ~50k users.
Rate limit raised to 1,500 / 15 min per IP: mobile carriers and campuses share IPs, and the old 600 would block real users (the first benchmark run proved the limiter works: it refused almost every request from one IP).

# Chat load (estimate, not yet load-tested)
Messages arrive by polling: 3 s while a conversation is open (15 s if the tab is hidden), plus ONE combined unread check (notifications + chat) every 30 s per logged-in user.
If 20,000 people are online and 5% have a chat open, that is about 330 requests/s from chat polling, plus about 670 requests/s of background unread checks from 20,000 logged-in users, on top of everything else. Each poll is one indexed query (`chat_messages (conversation_id, id)`).
This is fine for launch. If chat becomes heavily used, replace polling with WebSockets (Redis pub/sub so several servers share events). Not built.
Not built in chat yet: push notifications for new messages, group/squad chat, image sharing, deleting messages, a "report" button for admins.
