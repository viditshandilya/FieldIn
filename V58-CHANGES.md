# v58: real URLs, safer sign-in, area pages, women-only games

Verified here: 294 backend tests pass (283 existing + 11 new), in both IST and UTC time zones; the production build runs and the app was clicked through in a real browser at 360, 768 and 1280 px wide (no sideways scrolling).

## Real URLs (the big SEO fix)
- `/venues`, `/players`, `/login` ... are now real addresses instead of `/#/venues`. Google can index each page; back/forward buttons work; no page reload when you tap a link.
- Old links (`/#/venues`, emails already sent, bookmarks) are converted automatically.
- The app's slot-picker moved to `/book/<id>`. The crawlable venue page stays at `/venue/<name>-<id>`.
- Public pages (`/venues`, `/tournaments`, `/leaderboard`, `/play`, `/pickup`) have their own title, description and canonical link, plus a plain list of links a crawler can read. Personal pages (login, my games, payment links) are marked noindex.
- Fixed an old bug: the "confirm your email" link opened a page that did not exist. It now has one.
- Email links (password reset, email confirmation, split-payment links) use the new addresses.

## SEO
- Area pages such as `/football-in-mansarovar-jaipur` (9 sports x 4 areas). They list real venues; an area with no venue yet is marked noindex so there is no thin page. They are in sitemap.xml only when they have a venue.
- `/llms.txt` added. `/sitemap.xml` now includes the public app pages.
- Removed the stale duplicate share tags from the home page source (the "up to 20%" copy and the conflicting twitter:card).

## Security
- The sign-in refresh token moved out of localStorage into an HttpOnly, SameSite=Strict cookie (only sent to `/api/auth`, Secure on https). Page scripts can no longer read it. API clients that send the token in the body still work.
- Fixed a time-zone bug: dates read from Postgres shifted by a day when the server's time zone was not UTC (it broke streaks here). Dates are now read as plain text.
- Email provider is now consistent: `render.yaml` uses Resend, like DEPLOY.md and `.env.production.example`.

## Product
- Women-only open games. Optional, self-declared Gender on the profile; only profiles set to Female can host or join. The app says plainly that this is not identity-verified.
- Booking page: "Send details on WhatsApp" and "Remind my team on WhatsApp" buttons, and a rain warning (with a link to other slots) for outdoor bookings starting in the next 12 hours.
- Already in v56, so not rebuilt: skill rating (Elo) and the auto team balancer.

## Still on your side, or not done
- Set `PUBLIC_URL` on Render to your real https domain, then submit `https://yourdomain/sitemap.xml` in Google Search Console.
- Razorpay keys (payments are still simulated), your Resend key, and the real support email and phone in `scripts/build-pages.mjs`.
- Backlinks: Google Business Profile, Justdial, Sulekha, local clubs, and the turf owners themselves. Code cannot create these.
- Automatic WhatsApp messages need a WhatsApp Business account from Meta. The buttons above work today without one.
- Hindi pages with their own URLs (and hreflang) are not built; Hindi is still a switch inside the app.
- Rain rescheduling does not move bookings by itself. The warning points to new slots and the cancel-to-credit option.
- Set `REDIS_URL` before running two servers; before real money, confirm the database user is not a superuser and that backups and TLS are on. Rotate any key ever pasted into chat.
- Still true: the style-src rule allows `unsafe-inline`. Keep script-src strict.
