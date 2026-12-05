# FieldIn: Go-Live Guide (what only YOU can do)

Everything in the code is built and tested. These steps need your accounts and your domain. Do them in order.

## 0. What the website already does for search engines
- **Home page**, 7 sport pages, an owner page (`/list-your-venue`) and the legal pages are real HTML that Google reads without running JavaScript.
- **Every approved venue gets its own page** (`/venue/name-id`) with its photos (descriptive alt text), amenities, hours, price, FAQ and structured data. A venue appears in the sitemap only after you approve it.
- **`/sitemap.xml` and `/robots.txt` are built automatically** from your database. You never edit them.
- Titles and descriptions are inside Google's display limits. Social sharing image included.
Nobody can promise a #1 ranking. Ranking comes from the technical base above PLUS real content (many venues with photos), backlinks, reviews and time.

## 1. Domain and settings (30 minutes)
1. Buy a domain and point it at your host.
2. Copy `.env.production.example` into your host's Environment page and replace every `PASTE_...`. **Paste your Resend key yourself** into `RESEND_API_KEY`; do not send it to anyone.
3. Bake your domain into the static pages, then redeploy:
   `SITE_URL=https://yourdomain.com npm run build:site`
   (this updates canonical links, social tags and structured data on the home, sport and owner pages)
4. Attach a **persistent disk** to the server and set `UPLOAD_DIR` to its path (venue photos live there).
5. Create your admin login: `npm run create-admin -- you@example.com 9876543210 "Your Name" "StrongPassw0rd"` (use your own email, mobile, name and a strong password), then approve venues from the admin screen.

## 2. Email with Resend (15 minutes)
1. resend.com > Domains > Add domain > add the DNS records it shows (SPF, DKIM). Wait for "Verified".
2. Set `EMAIL_FROM` to an address on that domain.
3. Sign up on your live site with your own email and click the link. Only after it works set `REQUIRE_VERIFIED_EMAIL=true`.

## 3. Payments with Razorpay (do in TEST mode first)
1. Razorpay dashboard > Test mode > create keys. Fill the three `RAZORPAY_*` values and set `PAYMENT_PROVIDER=razorpay`.
2. Add the webhook: URL `https://yourdomain.com/api/webhooks/razorpay`, event `payment.captured`, and use the same secret as `RAZORPAY_WEBHOOK_SECRET`.
3. Make one test booking with Razorpay's test card/UPI, then cancel it and confirm the refund. Only then switch to live keys.

## 4. Tell Google (the biggest step for ranking)
1. search.google.com/search-console > Add property (your domain) > verify (DNS record).
2. Sitemaps > submit `https://yourdomain.com/sitemap.xml`.
3. URL inspection > paste your home page URL > Request indexing. Repeat for `/football-jaipur`, `/list-your-venue`.
4. Also add the site to Bing Webmaster Tools (bing.com/webmasters), which can import from Search Console.
5. Create a **Google Business Profile** for FieldIn (free). It helps "near me" searches.

## 5. Things that really move rankings (the code cannot do these)
- **Get real venues listed with 4+ good photos each.** More approved venues means more indexable pages.
- Ask venue owners and local sports clubs to link to their FieldIn page.
- Get listed in local directories and sports communities in Jaipur.
- Keep adding cities and sports as you launch them (copy `scripts/build-landing.mjs` entries: `AREAS`, `SPORTS`, `CITY`).
- Check Search Console weekly: fix any pages it reports as "not indexed".
- Analytics: if you add Google Analytics, update the Cookies page and show a consent notice first (Indian DPDP rules).

## 6. Before real money and real users
- [ ] A real verification email arrived and the link worked
- [ ] One full Razorpay test payment and refund worked
- [ ] Test on a real Android phone and an iPhone
- [ ] Privacy, Terms and Refund pages reviewed by a lawyer (they are templates)
- [ ] Independent security review of the booking and payment flow
- [ ] Database backups switched on at your host
