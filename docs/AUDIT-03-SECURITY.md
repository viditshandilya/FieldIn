# AUDIT 03: Security probe (12 Dec 2026)

Live probe of the production build, script `docs/qa/security-probe.mjs`: 60 checks, 58 passed at first run, 1 real bug (fixed), 1 expected behaviour (see below). All 60 hold after the fix.

## Passed
- Anonymous requests to 6 protected endpoints: 401.
- A player and an owner cannot reach admin endpoints; a player cannot reach owner endpoints (401/403). Admin can.
- Forged tokens rejected: `alg=none`, tampered role claim, garbage token.
- Mass assignment: `accountType: ADMIN` at signup and `role`/`status` in `PATCH /users/me` do not make anyone an admin.
- A player cannot list or edit an owner's venue; unknown booking ids give 403/404; a malformed id gives 400/404, not 500.
- Headers: CSP, nosniff, referrer policy, COOP, X-Frame-Options, Permissions-Policy present; no `X-Powered-By`.
- Refresh token is an HttpOnly, SameSite cookie. The web app never sees it in the response body. (The body still carries it for the Android client, by design: it is removed only when the `x-fieldin-web` header is sent.)
- CORS: an evil origin gets no allow header, including on preflight.
- Path traversal (8 variants incl. encoded `..`, `/.env`, `/.git/config`): nothing leaked, no 500.
- Hostile input: SQL quote, SQL in sport filter, huge query, script tag, negative/huge paging, 2 MB body (rejected cleanly), bad JSON (400, no stack trace), unknown API route (JSON 404, no stack trace).
- Login errors are identical for unknown and known accounts; forgot-password responses are identical.
- Config endpoint exposes no secrets. Login is throttled after repeated failures.

## Found and fixed
- **NUL byte in a search or form field caused a 500** (Postgres cannot store NUL). New middleware `stripNul` removes NUL from every query and body string. Tests: `tests/stripNul.test.ts`.

## Known and accepted
- Signup returns 409 "account already exists" for a known email, which lets someone check whether an email is registered. Common trade-off; limited by the per-IP auth rate limit. Change to a generic message plus an email if you want to close it.
- **CSP (updated v77):** `style-src` and `style-src-elem` are now `'self'`, so injected `<style>` blocks cannot run. Only `style-src-attr` still allows inline `style=""` attributes (about 790 in the code), which limits the remaining risk to attribute-level CSS injection. Guarded by `security.test.ts` and `cspGuard.test.ts`; 0 CSP violations seen in headless Chromium on 11 public pages in light and dark. Scripts stay locked down (`script-src 'self'` plus Razorpay, `script-src-attr 'none'`, `object-src 'none'`).
- No third-party penetration test, no dependency audit re-run in this session (baseline from earlier: `npm audit --omit=dev` 0 vulnerabilities).
