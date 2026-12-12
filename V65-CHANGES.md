# v65: clubs and societies
- New: database/migrations/023_clubs.sql, backend/src/services/clubService.ts, routes/clubs.ts, frontend/js/pages-clubs.js.
- Pages: /clubs (browse, search, filter by sport and type, start a club) and /club/:id (members, join, leave, close).
- Rules: email must be confirmed to start a club; names are unique per city (any letter case); max 5 clubs per person; owner cannot leave (closes instead); only owner or admin can close.
- /clubs is in the sitemap and indexed; /club/:id is noindex.
- Tests: tests/clubs.test.ts (6 new). Full backend suite: 307 pass.
- Not done: club chat, club events/bookings, member removal, club photos, a real-browser check of the new screens.
- Still not built: news feed, seasonal leagues, youth/parental mode, best-XI, women-only SOS slots, rain rescheduling, AI chatbot.
