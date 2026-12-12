# v60: 20 more blog posts (71 in total)

Added (all in `scripts/blog-data-more.mjs`, built by `npm run build:blog`; no change to the old posts' text):
- Booking guides: cricket turf, badminton court, pickleball court, padel court (Jaipur).
- Finding players: a football team to join, a badminton partner.
- Rules and etiquette: 5-a-side rules, turf etiquette, checking turf quality.
- Money: why turf prices change through the day, collecting money from friends.
- FieldIn features: fair teams, skill rating, streaks and coins, tiers and badges, women-only open games. Every number in these (1000 start rating, 20/50/100 and 60/150 coins, 100/300/700 tier points, 60-day trust decay) is taken from the code.
- Season and health: playing in Jaipur heat, best sports in winter, injury prevention, weekend ideas for students.

Search upgrades for all 71 posts:
- "Read next" now shows related guides (hand-picked for the new posts, same sport for old ones) instead of just the next three in the list.
- New posts have a "Quick answers" section (two real search questions each) and a published date in the Article data.

Rules kept: no invented prices, statistics or ratings. Health posts say they are general advice, not medical advice.

Your side: after you set the real domain, run `SITE_URL=https://yourdomain.com npm run build:site` (or just deploy: the server swaps the placeholder in for PUBLIC_URL), then submit `/sitemap.xml` in Google Search Console. New posts take days to weeks to rank; backlinks and Google Business Profile help most.
