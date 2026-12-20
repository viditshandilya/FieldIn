# FieldIn: India user research and what v25 does about it

## Honest limits first
- Nobody can watch "every person in India" open a website. What exists is (a) public traffic data and (b) your own visitors, measured anonymously. v25 builds (b) so FieldIn learns from real Jaipur players instead of guesses.
- I did not design around an "average Indian IQ". People of every ability leave a site that makes them think. The goal is **low effort**: one obvious action per screen, short words, big tap targets, fast load.
- Nobody can promise 1 crore. The math at the bottom shows what it would take.

## What public data says (searched 2 Dec 2026)
| Fact | Number | Source |
|---|---|---|
| People online in India, end 2025 | 1.03 billion, 70% of population | DataReportal Digital 2026: India |
| Share of web traffic from phones | 65.7% (Q1 2026, global average 47.6%) | Sensor Tower via Business Standard |
| Phone share, StatCounter | 67.1% (Jun 2026), 77.3% (Sep 2026) | gs.statcounter.com |
| Local search (closest to venue booking): phone share of Just Dial traffic | 85.7% in Q4 FY26 | Just Dial results filing, NSE |
| Visits that arrive "direct" (typed, saved, app link) | 68.1% | Sensor Tower via Business Standard |
| Android versions, Jul 2026 | 15: 23.7%, 16: 23.4%, 13: 14.0%, 14: 12.3%, 12: 9.4%, 11: 8.8% (so at least 18% are on Android 12 or older) | StatCounter |
| Who uses fewer features online | rural, women, age 35+, low literacy (low/middle-income countries) | GSMA State of Mobile Internet Connectivity 2025 |

## What that means for FieldIn (my reasoning, to be tested, not facts)
1. **Design for a phone first, a mid-range Android, on an average 4G line.** The desktop view is the bonus. Home already has a bottom tab bar and the booking form near the top; keep it.
2. **First screen = one job: find a slot.** The sport chips + search form must stay above the fold on a 390px phone. The 3D ball is deliberately small there so it never pushes the form down.
3. **Hindi and Hinglish are not optional.** Hindi pack exists. Next: a language prompt on first visit for Rajasthan users.
4. **Share in WhatsApp.** Many visits are typed or arrive from chat links. Every booking and open game needs a "Share on WhatsApp" button (not built yet).
5. **3D must never cost speed.** v25 measures the phone first (memory, cores, network, Data Saver, reduced motion): full effects on good phones, a still ball on weak ones, nothing on 2G/Data Saver.

## What v25 measures on your own visitors
`frontend/js/insight.js` records, anonymously (no cookie, no IP, no typed text, no names; off with Do Not Track):
- device class (phone / tablet / desktop), network (2g/3g/4g), source (direct, Google, WhatsApp, Instagram...), effects tier
- **first tap**: what they tap first and how many seconds it took
- **attention**: seconds each section was on screen, per page
- **scroll depth** per page, **taps on buttons/links**, **rage taps** (3 quick taps = something looks tappable but is not)
- **active time**, pages per visit, bounce (one page, under 10 seconds)

Read it as admin: `GET /api/admin/insight/summary?days=7` (with your admin login token). Data is deleted after 90 days.
**How to use it:** after 500+ real visits, look at (1) `first_tap` vs what you want them to tap, (2) `section_attention` to move the sections people love higher and cut the ones nobody reads, (3) `stuck_taps` to fix, (4) `bounce_percent` by `devices` / `networks` to see if 3D or slow lines hurt.

## 1 crore a year: the arithmetic (assumptions are yours to change)
Rs. 1 crore / 12 = about Rs. 8.3 lakh a month. If FieldIn keeps 10% of an average Rs. 1,200 booking (Rs. 120), that is about 6,900 paid bookings a month, around 230 a day. Other lines: venue subscriptions, tournament fees, sponsored leagues, ads for sports shops. Real payments are still in mock mode, so no money flows until Razorpay is finished.
