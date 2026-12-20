# v57 – sitemap fix
- `robots.txt` pointed at `/sitemap-blog.xml`, which the server never served (404), so the 51 blog posts were missing from Google's sitemap. `/sitemap.xml` now lists every blog post plus a `<lastmod>` date for static and blog pages; the broken line is gone from `robots.txt`.
- Set `PUBLIC_URL` on Render to your real https domain: the server swaps it into every canonical link, share tag and schema block.
- Not changed (needs a larger, tested change): menu links still use `/#/venues` style URLs that Google cannot index separately.
- Tests not run here (no PostgreSQL in the sandbox): run `npm test` before pushing.
