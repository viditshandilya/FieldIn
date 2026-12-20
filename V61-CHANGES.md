# v61: blog images
- scripts/blog-images.mjs makes a 1200x630 illustration per post (SVG hero + PNG share image) in frontend/blog-img/.
- build-blog.mjs now adds the hero image, og:image/twitter:image, Article image, and thumbnails on /blog.
- Long posts (scripts/blog-long.mjs): football 976 words, cricket 872, badminton 777. The other 68 posts are still short (avg ~108 words).
- After setting your domain run: SITE_URL=https://yourdomain.com npm run build:site && npm run build:dist

# v63: search layer for all 71 posts
- Every post: Article + BreadcrumbList structured data; the 20 posts with Quick answers also get FAQPage data.
- 34 sport posts: link to the sport page (/cricket-jaipur etc.) and a "Related searches" block of plain phrases (e.g. "cricket turf near me").
- Sport post titles get "in Jaipur" when missing and short enough.
- Sitemap has lastmod dates.
- Still short: 68 posts (see above). Search ranking depends on real content length, local details and backlinks.

# v64: 4 more long posts (scripts/blog-long2.mjs)
pickleball 718 words, padel 623, turf cost 635, 5-a-side rules 549. Total long posts: 7 of 71. The other 64 are still ~100 words.
Feature list (club pages, leagues, chatbot, etc.) is NOT built.
