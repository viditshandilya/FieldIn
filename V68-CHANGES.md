# V68
- News page at /news (also lists Best XI). Migration 025. Admins publish with POST /api/admin/news {title, body}; delete with DELETE /api/admin/news/:id. There is no admin screen for it.
- Best XI: GET /api/best-xi (players with 3+ rated games).
- Service worker version bumped; dist rebuilt.
Not built: parent/youth mode, women-only venue slots, SOS, rain rescheduling, chatbot. Blog posts not expanded.
