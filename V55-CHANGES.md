# v55 – owners on the website, no confirmation email

- Sign-up asks "I want to play" or "I own a turf or court". Owners get an owner account at once and are taken to "add your venue".
- Owners who log in, or come back with a saved login and open the bare site, land on the dashboard (`/#/dashboard`). Deep links are left alone.
- Logged-out "List your venue" links open owner sign-up.
- Owner is notified (bell + dashboard toast) when an online booking is confirmed. Dashboard refreshes every 20 s; offline bookings an owner saves block the slot for online players (database constraint).
- No confirmation email: nothing is sent at sign-up, the banner and /verify-email page are gone, `requireVerifiedEmail` is a no-op, `REQUIRE_VERIFIED_EMAIL` removed from render.yaml and docs.
- Tests: 280 passing (email tests replaced by owner sign-up, owner alert and offline-block tests).
