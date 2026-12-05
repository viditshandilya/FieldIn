# Deploying FieldIn (Render + Cloudflare)

## 1. Put the code on GitHub
Create a private repo and push this folder. `.env` is git-ignored, never commit secrets.

## 2. Create everything on Render
New > Blueprint > choose the repo. `render.yaml` creates the Postgres database and the web service.
Use paid plans: the free web plan sleeps after 15 min idle, and the free database expires.

## 3. Set two variables after the first deploy
- `PUBLIC_URL`   = https://your-site (e.g. https://fieldin.onrender.com)
- `CORS_ORIGINS` = the same URL
Then redeploy.

## 4. Check capacity settings
- `WORKERS` = CPU cores of your plan (check the plan page).
- `WORKERS x DB_POOL_MAX` must be lower than the database's max connections.
- Launch-day login rush? set `BCRYPT_ROUNDS=10` (logins are the slowest endpoint).

## 5. Create your admin
Render > service > Shell:  `npm run create-admin -- <your args, see README>`

## 6. Cloudflare (free)
Add your domain, point it at Render, turn the proxy (orange cloud) on, SSL mode "Full (strict)".
Then set `TRUST_PROXY_HOPS=2` on Render.

## 7. Monitoring
- UptimeRobot: check https://your-site/api/health every 5 min.
- Sentry (optional): error alerts.

## 8. Test before announcing
From a laptop with the repo installed:  `bash load/bench.sh <port> <label>`
Expect no non-2xx and p99 well under 1 s on /venues, /leaderboard, /solo.

## Still not production-ready
- PAYMENT_PROVIDER=mock: no real money is collected. Switch to razorpay before real bookings.
- Rate limits are per process. For 2+ servers, move them to Redis.
- Add database backups (Render paid Postgres has daily backups, confirm they are on).

## 9. Set your real domain in the pages (SEO)
The sport landing pages, sitemap and robots.txt contain the placeholder `https://YOUR-DOMAIN.com`. Before launch run:
`SITE_URL=https://your-real-domain.com npm run build:site` and commit the result. Then add the site in Google Search Console and submit `/sitemap.xml`.
Edit support/privacy emails in `scripts/build-pages.mjs` (CONFIG) first. To add a city or sport, edit `AREAS` / `SPORTS` in `scripts/build-landing.mjs`.

## 10. Venue photos: stored in the database
Photos are saved inside PostgreSQL (a full-size WebP plus a small thumbnail), so they survive redeploys and are covered by your database backups. You do NOT need a persistent disk or `UPLOAD_DIR` any more.
- Every upload is decoded, re-encoded as WebP, shrunk to 1600px and stripped of metadata (including GPS). SVG, GIF and non-images are refused.
- Photos are served with a 1-year cache header, so with Cloudflare in front the database is hit once per photo.
- Upgrading from an older version: on startup the server copies any old disk photo that still exists into the database. Photos whose file was already lost are removed (no more broken images) and the owner gets a notification asking them to upload again.
- Size: about 150 KB per photo, so 8 photos for 1,000 venues is roughly 1.2 GB. Check your database plan's storage. If you ever outgrow it, move photos to Cloudflare R2; `mediaService.ts` is the only file to change.

## 11. Email verification with Resend
How it works: at sign-up, the person gets an email with a one-tap link (valid 24 hours, usable once, only the newest link works). A banner with a "Send the email again" button shows until they confirm. They can ask for 1 email per minute and 5 per day. Sign-up never fails because email is down.

Set up (about 15 minutes):
1. Create an account at resend.com, then **Domains > Add domain** and add the DNS records it shows (SPF and DKIM) at your domain registrar. Wait until it says Verified.
2. **API Keys > Create** a key with "Sending access". Put it in `RESEND_API_KEY` (never in the code).
3. Set `EMAIL_FROM=FieldIn <hello@your-domain.com>`, `EMAIL_PROVIDER=resend`, and `PUBLIC_URL=https://your-real-domain` (the link in the email is built from it).
4. Test with a real inbox first. Without a verified domain, Resend's test sender `onboarding@resend.dev` only delivers to your own Resend account email, so real users will not receive anything.
5. Only when a real email arrives and the link works, set `REQUIRE_VERIFIED_EMAIL=true`. It then requires a confirmed email to book, list a venue or host a tournament. Leave it `false` until you have tested, or a misconfigured sender would stop all bookings.
Check Resend's current free-plan limits for your expected sign-ups. For tests that should not hurt your sender reputation use Resend's `delivered@resend.dev`, never made-up addresses.
