# v66: seasonal leagues (plus rebuilt dist)
- New: database/migrations/024_leagues.sql, backend/src/services/leagueService.ts, routes/leagues.ts, frontend/js/pages-leagues.js.
- Pages: /leagues (browse, host) and /league/:id (register a team, points table, fixtures; organiser starts the league, enters scores, can cancel).
- Rules: every team plays every other team once (round-robin, byes for odd counts); 3 points a win, 1 a draw; table order = points, goal difference, goals scored, name; no joining or withdrawing after start; league finishes when every match has a result; only the organiser (or admin) can start, score or cancel.
- /leagues is in the sitemap and indexed; /league/:id is noindex.
- Tests: tests/leagues.test.ts (6 new). Full backend suite: 313 pass. A fresh empty database also applies all migrations and serves the new pages.
- dist was rebuilt (npm run build:dist) so it includes clubs and leagues.
- Not done: league standings on player profiles, per-match venue/time booking, knockout rounds, a browser check of the new screens.
- Still not built: news feed, youth/parental mode, best-XI, women-only SOS slots, rain rescheduling, AI chatbot. Blog: 64 of 71 posts still short.

# v67: 4 more long blog posts (scripts/blog-long3.mjs)
find a football team 1070 words, split turf cost 919, best time to book 886, 5-a-side vs 7-a-side 884.
Long posts now: 11 of 71 (football, cricket, badminton, pickleball, padel, turf cost, 5-a-side rules + these 4). Other 60 still ~100 words.
