# v59: tiers, badges, trust decay, recommendations, demand heatmap

Verified here on a real PostgreSQL 16: all 301 backend tests pass (294 existing + 7 new, including 4 that run the new SQL), the production build runs, all 92 sitemap and system URLs return 200, and a headless browser clicked through 9 app pages as a player and the admin page at 360 px and 1280 px wide with no console errors, no server errors and no sideways scrolling.
Not verified: real payments (still simulated), real email, and speed scores (Lighthouse is not available here).

## Added
- Loyalty tier on every profile (Bronze 0, Silver 100, Gold 300, Platinum 700 leaderboard points) with points to the next tier. Status only for now: no discounts or priority booking are attached.
- 8 achievement badges on the full profile (first game, 10 games, 25, 100, explorer, all-rounder, always on time, 4-week streak).
- Trust decay on the profile and player cards: none for 60 days idle, then 1 point per 30 days, max 10. One attended game restores it. The leaderboard still uses the undecayed score.
- "Venues you may like" on My profile: `GET /api/recommendations/venues`.
- Admin "Where to add venues next" heatmap: `GET /api/admin/demand-heatmap`.
- No database migration needed.

## Still not built
Club and society pages, news feed, seasonal leagues, youth/parental mode, best-XI, AI concierge, and everything that needs partners (insurance, DigiLocker, sponsors, umpires, government, colleges) or moonshots (AR, IoT, blockchain).
