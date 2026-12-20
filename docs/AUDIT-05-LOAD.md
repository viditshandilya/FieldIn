# AUDIT 05: Load test (12 Dec 2026)

Setup: 1 CPU, 4 GB RAM sandbox running the app, PostgreSQL and the load generator together. Database seeded with 10,000 users, 60 venues, 12,000 bookings (`load/seed-10k-users.sql`, run on an empty database). Rate limits raised for the test only (one machine = one IP). Tool: autocannon.

| Endpoint | Connections | Req/s | p50 | p99 | Errors |
|---|---|---|---|---|---|
| GET /api/venues (public) | 50 | 1,233 | 36 ms | 93 ms | 0 |
| GET /api/venues (public) | 300 | 824 | 168 ms | 340 ms | 0 |
| GET /api/leaderboard (logged in) | 100 | 312 | 296 ms | 619 ms | 0 |
| GET /api/solo (logged in) | 100 | 1,037 | 90 ms | 229 ms | 0 |
| GET /api/users/me (logged in) | 100 | 864 | 103 ms | 193 ms | 0 |
| Login, 300 different accounts, 20 in parallel | 20 | about 5 logins/s | | | 0 |

## Reading this honestly
- This does **not** show 10,000 simultaneous users. It shows reads on a 10,000-user database on one small shared CPU. Real capacity on a production server with a separate database will be higher, but I did not measure that.
- **Login is the bottleneck.** Passwords are hashed with bcrypt cost 12, so one core does about 5 logins a second. A sudden rush (for example 5,000 people logging in at once after a promotion) would queue for many minutes on one core. Plan for several cores or workers, or stagger launches. Returning users stay signed in through refresh tokens, which do not run bcrypt.
- The leaderboard is the heaviest read (312 req/s, p99 0.6 s). Cache it for 30-60 seconds if traffic grows.
- Rate limits behave as designed: one logged-in user is capped at 900 requests per 15 minutes, and repeated failed logins on one account are throttled. An early run showed those limits as "errors"; they are not capacity failures.
- Not run: write-heavy test (booking storm beyond the earlier 20-way race), Redis-backed limits, multiple workers.
