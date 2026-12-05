# FieldIn security audit vs the reel checklist (v29, code review only)
Method: read the code. Backend was NOT run (no Postgres / node_modules / network here), `npm audit` could NOT run.

| Reel point | Result | Evidence |
|---|---|---|
| Env vars | PASS | `config/env.ts` validates every setting with zod, JWT secret min 32 chars, refuses to start in production with a dev secret. `.env` is in `.gitignore` and `.dockerignore`. No real keys found in the repo (only placeholders in `.env*.example`). Refresh/reset/verify tokens are random and stored as SHA-256 hashes, so there is no refresh secret to leak. |
| Sanitize forms | PASS (server) | Every body-taking write route goes through `validateBody(zod)`; unknown fields are dropped; JSON body capped at 100 kb. The remaining POSTs take only a path id, and a bad id becomes 400 (Postgres error 22P02 is mapped). Frontend escapes text with `esc()`; the only 2 `innerHTML` uses write fixed markup (password eye icon). |
| Rate limit | PASS | Global limit per IP or per logged-in user, a separate login/register/refresh limit, a per-ACCOUNT wrong-password limit (blocks attacks from many IPs), and a heavy limit for PDF/export. Forgot-password answers the same for known and unknown emails. |
| Headers | PASS, 1 minor gap | helmet + strict CSP (`script-src 'self'` + Razorpay only, `script-src-attr none`, `frame-ancestors none`, `object-src none`), Permissions-Policy, CORS allow-list, tokens in the Authorization header (no cookies, so no CSRF). Gap: `style-src` is helmet's default, which allows inline styles. Low risk; fixing it means removing inline `style=` attributes across the frontend. |
| Dependencies | NOT VERIFIED | Lockfile v3 is present (456 packages) and versions are current-looking, but I could not check for known CVEs offline. Run `npm audit --omit=dev` and turn on GitHub Dependabot. |
| Database | PASS (code), 3 to confirm | All queries use `$1` parameters (no string-built SQL found); bcrypt 12 rounds; Razorpay webhook verified by HMAC on the raw body with timing-safe compare. To confirm on your host: (1) the app's DB user is not a superuser, (2) `DATABASE_URL` uses TLS if the DB is not on the same private network (`db.ts` sets no ssl itself), (3) automated backups are on. |

## To do on your side
1. `npm audit --omit=dev` and Dependabot.
2. Set `REDIS_URL` if `WORKERS` > 1 or you run more than one server; without it each process counts rate limits on its own, so an attacker gets a multiplied quota.
3. Confirm the 3 database items above.
4. Optional hardening: drop inline styles, then tighten `style-src`.

## Not covered
Email/PDF templates (escaping not checked), uploads beyond the sharp pixel limit, admin role checks line by line, load/DoS behaviour.
