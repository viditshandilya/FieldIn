// Generates the static info/legal pages and the shared footer. Run: npm run build:pages
// Edit the CONFIG block, re-run, done. Pages are plain HTML so payment gateways and search engines can read them.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = (process.env.SITE_URL || 'https://YOUR-DOMAIN.com').replace(/\/$/, '');   // placeholder is swapped for PUBLIC_URL when served
const CONFIG = {
  brand: 'FieldIn',
  operator: 'FieldIn, Jaipur',                 // legal name of the business that runs the app
  address: 'Jaipur, Rajasthan, India',
  email: 'support@fieldin.in',                 // CHANGE to your real support email
  privacyEmail: 'privacy@fieldin.in',          // CHANGE (can be the same as support)
  phone: '',                                   // optional, e.g. '+91 98765 43210'
  effective: '4 October 2026',
  court: 'Jaipur, Rajasthan',
};
const C = CONFIG;
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../frontend');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

const footer = `<footer class="site-footer" id="site-footer">
  <div class="foot-grid">
    <div class="foot-brand"><a class="brand" href="/" aria-label="FieldIn home"><span class="logo-mark"></span><span><span class="b1">Field</span><span class="b2">In</span></span></a>
      <p>One Game. Unlimited Connections.</p><p class="small">Book turfs and courts, split the bill, find players, and solve Sudoku for up to 5% off.</p></div>
    <nav aria-label="Product"><h2>Play</h2><a href="/venues">Venues</a><a href="/players">Find players</a><a href="/games">My games</a><a href="/play">Crack the Grid</a><a href="/leaderboard">Leaderboard</a><a href="/rewards">Rewards</a></nav>
    <nav aria-label="Sports"><h2>Sports in Jaipur</h2><a href="/football-jaipur">Football</a><a href="/cricket-jaipur">Cricket</a><a href="/badminton-jaipur">Badminton</a><a href="/basketball-jaipur">Basketball</a><a href="/tennis-jaipur">Tennis</a></nav>
    <nav aria-label="Company"><h2>Company</h2><a href="/about">About us</a><a href="/news">News</a><a href="/downloads/fieldin.apk" download>Android app (APK)</a><a href="/blog">Blog</a><a href="/faq">FAQ</a><a href="/contact">Contact</a><a href="/owner">List your venue</a><a href="/list-your-venue">For venue owners</a></nav>
    <nav aria-label="Legal"><h2>Legal</h2><a href="/terms">Terms of Service</a><a href="/privacy">Privacy Policy</a><a href="/refunds">Cancellation &amp; Refunds</a><a href="/cookies">Cookies &amp; Storage</a><a href="/fair-play">Crack the Grid Rules</a><a href="/guidelines">Community Guidelines</a><a href="/disclaimer">Disclaimer</a></nav>
  </div>
  <div class="foot-bottom"><span>&copy; ${new Date().getFullYear()} ${esc(C.brand)}. All rights reserved.</span><span>Made in Jaipur, India</span></div>
</footer>`;

const header = `<header class="site-header"><div class="nav"><a class="brand" href="/" aria-label="FieldIn home"><span class="logo-mark"></span><span><span class="b1">Field</span><span class="b2">In</span></span></a>
<nav class="nav-links static" aria-label="Main"><a href="/venues">Venues</a><a href="/players">Players</a><a href="/play">Play &amp; Save</a><a href="/about">About</a><a href="/news">News</a><a href="/blog">Blog</a><a href="/faq">FAQ</a></nav>
<div class="nav-right"><a class="btn ghost sm" href="/login">Log in</a><a class="btn sm" href="/register">Sign up</a></div></div></header>`;

const page = (slug, title, desc, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | FieldIn</title><meta name="description" content="${esc(desc)}"><meta name="color-scheme" content="light dark"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#F2F5F1"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#050B14">
<link rel="icon" href="/logo.svg" type="image/svg+xml"><link rel="icon" href="/icons/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest"><link rel="canonical" href="${SITE}/${slug}"><meta name="robots" content="index,follow,max-image-preview:large"><meta property="og:type" content="website"><meta property="og:site_name" content="FieldIn"><meta property="og:title" content="${esc(title)} | FieldIn"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${SITE}/${slug}"><meta property="og:image" content="${SITE}/og-image.png"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/design.css"></head>
<body><a class="skip" href="#main">Skip to content</a>${header}
<main id="main" tabindex="-1"><article class="doc"><h1>${esc(title)}</h1>${body}</article></main>
${footer}<script type="module" src="/js/fx3d.js"></script><script type="module" src="/js/fx-ui.js"></script><script type="module" src="/js/fx-gl.js"></script><script type="module" src="/js/fx-spot.js"></script><script type="module" src="/js/insight.js"></script></body></html>
`;
const upd = (t = 'Last updated') => `<p class="muted">${t}: ${C.effective}</p>`;
const contactLine = `<a href="mailto:${C.email}">${C.email}</a>`;

const pages = {};

pages.about = ['About FieldIn', 'FieldIn helps Jaipur play more sport: book venues, split the bill and find players.', `
<p class="lead">Think of the last time you wanted to play on Sunday. Ten WhatsApp messages, three phone calls, one friend who never pays and two players short. FieldIn is built to remove exactly that.</p>
<h2>The problem we saw</h2><p>Playing sport in Jaipur should be easy. In real life, finding a free turf, collecting money and completing the team takes more effort than the game itself. So many games never happen.</p>
<h2>What FieldIn does, in simple words</h2>
<ul><li><b>Find and book a venue.</b> See which hours are free right now and book in a few taps. Two people can never book the same hour.</li>
<li><b>Split the bill.</b> Every friend pays their own share through their own link. You do not chase money.</li>
<li><b>Find players.</b> Short of players? Post what you need. Want a game? Say you are available. You can see a player's games and trust score first.</li>
<li><b>Save money.</b> Quiet hours and last-minute hours cost less. Solving Sudoku in Crack the Grid takes up to 5% off.</li></ul>
<h2>Who FieldIn is for</h2><p>Friends who play on weekends, office teams, college groups, solo players looking for a game, and owners of turfs and courts who want more bookings.</p>
<h2>Start in 3 steps</h2><ul><li>Create a free account.</li><li>Pick your sport, area and hour.</li><li>Pay, or split with friends, and play.</li></ul>
<h2>For venue owners</h2><p>List your ground, add photos, set your price and see bookings on your own dashboard. Every listing is checked before it goes live. <a href="/owner">List your venue</a> or read <a href="/list-your-venue">how it works</a>.</p>
<h2>Where we are</h2><p>FieldIn is built in Jaipur, for Jaipur's sports community. Questions or ideas? Write to ${contactLine}. You can also read our <a href="/blog">blog</a> for simple guides.</p>`];

pages.contact = ['Contact us', 'Contact FieldIn support for bookings, payments, refunds or venue listings.', `
<p class="lead">We reply to every message, usually within one working day.</p>
<div class="doc-grid"><div class="card"><h3>Support</h3><p>Bookings, payments, refunds, account help.</p><p>${contactLine}</p></div>
<div class="card"><h3>Privacy requests</h3><p>Access, correct or delete your data.</p><p><a href="mailto:${C.privacyEmail}">${C.privacyEmail}</a></p></div>
<div class="card"><h3>Venue owners</h3><p>Listing a ground or fixing a listing.</p><p>${contactLine}</p></div></div>
${C.phone ? `<p>Phone: <a href="tel:${C.phone.replace(/\s/g, '')}">${C.phone}</a></p>` : ''}
<h2>Registered address</h2><p>${esc(C.operator)}, ${esc(C.address)}</p>
<h2>Before you write</h2><p>Include your registered mobile number and the booking ID (shown at the top of the booking page). It helps us fix things faster.</p>`];

pages.faq = ['Frequently asked questions', 'Answers about booking, payments, split payments, refunds and the Crack the Grid discount.', `
<p class="lead">Short answers in simple words. Cannot find yours? Write to us from the Contact page.</p>
<h2>Getting started</h2>
<details><summary>What is FieldIn?</summary><p>A website and app to book sports venues in Jaipur, split the cost with friends and find players for your team.</p></details>
<details><summary>Do I need an account?</summary><p>You can browse venues without one. You need a free account to book.</p></details>
<details><summary>Which sports can I play?</summary><p>Cricket, football, badminton, basketball, tennis, volleyball, table tennis, pickleball and padel.</p></details>
<h2>Booking</h2>
<details><summary>How long is my slot held?</summary><p>10 minutes for a single payment, and a longer window for split bookings (shown on the booking page). If nobody pays in time the slot is released.</p></details>
<details><summary>Can two people book the same slot?</summary><p>No. If someone else paid first, you will be asked to pick another time and you are not charged.</p></details>
<details><summary>What is off-peak pricing?</summary><p>Weekday slots at or before 8am and from 11am to 3pm are 20% cheaper automatically.</p></details>
<h2>Payments and splitting</h2>
<details><summary>How does split payment work?</summary><p>Choose "Split with my squad", enter how many people, and share the payment links. The booking confirms when all shares are paid. Unpaid shares expire with the hold and anything already paid is refunded.</p></details>
<details><summary>Is my card information stored by FieldIn?</summary><p>No. Payments are processed by our payment partner. FieldIn never sees or stores your full card, UPI PIN or bank login.</p></details>
<h2>Crack the Grid</h2>
<details><summary>How does the discount work?</summary><p>Every Sudoku level you clear takes 1% off every booking you make afterwards. Clear all 5 levels and you have 5% off. See the <a href="/fair-play">rules</a>.</p></details>
<details><summary>Does the discount expire?</summary><p>No. Your cleared levels stay on your account. It is applied to the venue price after off-peak savings, before any coupon.</p></details>
<details><summary>Why do I only get 5 levels a day?</summary><p>It keeps the game fair and gives you a reason to come back tomorrow. New levels unlock at midnight IST.</p></details>
<h2>Cancellations and refunds</h2>
<details><summary>Can I cancel a booking?</summary><p>Yes. Cancel 6 or more hours before the start and you get your money back as credit. Cancel later and the money is not refunded, but it stays as credit at that same venue, so you can use it when you book there again. See <a href="/refunds">Cancellation &amp; Refunds</a>.</p></details>
<details><summary>What is half payment?</summary><p>At venues that offer it, you pay half as an advance by UPI QR or link and the other half at the venue. If you cancel, your advance stays as credit <b>at that same venue only</b> (it cannot be used at other venues) and is taken off your next booking there. See <a href="/refunds">Cancellation &amp; Refunds</a>.</p></details>
<details><summary>How do refunds work?</summary><p><b>Cancel 6 or more hours ahead and you paid in full on FieldIn:</b> the money becomes FieldIn credit and is used automatically on your next booking at any venue. <b>Cancel later than that, or you paid a half-payment advance:</b> the money stays as credit at that same venue only. If a payment hold runs out, the money goes back to your bank or UPI app, which usually takes 5 to 7 working days.</p></details>
<h2>Account</h2>
<details><summary>How do I delete my account?</summary><p>Email ${contactLine} from your registered email. See the <a href="/privacy">Privacy Policy</a> for what we keep and why.</p></details>`];

pages.terms = ['Terms of Service', 'The terms that apply when you use FieldIn to book venues, split payments and find players.', `${upd('Effective')}
<p>These terms are a contract between you and ${esc(C.operator)} ("FieldIn", "we"). By creating an account or using the app you agree to them. If you do not agree, please do not use FieldIn.</p>
<h2>1. Who can use FieldIn</h2><p>You must be at least 18 years old, or use FieldIn under the supervision of a parent or guardian who accepts these terms. You must give accurate details and keep your password private. You are responsible for activity on your account.</p>
<h2>2. What FieldIn is</h2><p>FieldIn is a marketplace. We connect players with independent venue owners. The venue, not FieldIn, provides the ground, equipment and safety on site. When you book, you form a booking with the venue, and FieldIn processes the booking and payment.</p>
<h2>3. Bookings and payments</h2><ul><li>Prices are shown in Indian rupees and include applicable taxes unless stated.</li><li>A slot is held for a limited time while you pay. If payment is not completed, the hold ends.</li><li>A booking is confirmed only after full payment. For split bookings, it is confirmed when every share is paid.</li><li>Payments are handled by a third-party payment provider. We do not store your card or UPI credentials.</li><li>Cancellations and refunds follow our <a href="/refunds">Cancellation &amp; Refund Policy</a>.</li></ul>
<h2>4. Split payments</h2><p>The person who creates a split booking (the captain) chooses the number of people and shares the payment links. Each person pays only their own share. Shares that remain unpaid when the hold ends are not charged and any paid shares are refunded.</p>
<h2>5. Crack the Grid and other rewards</h2><p>Discounts from Crack the Grid, coupons and coins are promotional benefits, not money. They have no cash value, cannot be sold or transferred, and are governed by the <a href="/fair-play">Crack the Grid Rules</a>. We may change, pause or end a promotion at any time. We may remove rewards earned by cheating, automation or abuse.</p>
<h2>6. Player conduct</h2><p>Play fair, show up on time, respect venue staff and other players, and follow our <a href="/guidelines">Community Guidelines</a>. Captains can mark no-shows, which lowers a player's trust score. You must not harass others, impersonate anyone, post unlawful content, or try to disrupt the service.</p>
<h2>7. Venue owners</h2><p>Venue owners must own or have the right to rent out their listed ground, keep availability, prices and photos accurate, honour confirmed bookings, and keep the premises safe and legally compliant. We review listings and may reject or remove any listing. Owners are responsible for their own taxes and licences.</p>
<h2>8. Sports involve risk</h2><p>Sport can cause injury. You play at your own risk and are responsible for your own fitness, equipment and conduct. See the <a href="/disclaimer">Disclaimer</a>.</p>
<h2>9. Our rights</h2><p>We may suspend or close accounts that break these terms, commit fraud, or harm other users. The FieldIn name, logo and software belong to us. You may not copy, scrape or reverse engineer the service.</p>
<h2>10. Liability</h2><p>To the extent the law allows, FieldIn is not liable for indirect or consequential loss, for the acts of venues or other players, or for service interruptions outside our control. Our total liability for any claim is limited to the amount you paid for the booking in question. Nothing here limits liability that cannot be limited by law.</p>
<h2>11. Changes</h2><p>We may update these terms. We will post the new date here and, for material changes, notify you in the app. Continuing to use FieldIn after a change means you accept it.</p>
<h2>12. Governing law and disputes</h2><p>These terms are governed by the laws of India. Courts at ${esc(C.court)} have exclusive jurisdiction, subject to any consumer rights you have to approach another forum. Please contact us first at ${contactLine} so we can try to fix the problem.</p>`];

pages.privacy = ['Privacy Policy', 'How FieldIn collects, uses, shares and protects your personal data.', `${upd('Effective')}
<p>${esc(C.operator)} ("FieldIn") respects your privacy. This policy explains what we collect, why, and the choices you have. We process personal data in line with the Digital Personal Data Protection Act, 2023 and other Indian laws that apply.</p>
<h2>What we collect</h2><ul><li><b>Account details:</b> name, email, mobile number, city and area, favourite sports, and your password (stored only as a one-way hash).</li>
<li><b>Activity:</b> bookings, split payments, squads, games played, attendance, no-show flags, trust score, leaderboard points, coins, coupons and Crack the Grid progress.</li>
<li><b>Payment information:</b> the status and amount of payments. Card, UPI and bank details are entered with our payment provider and are not stored by us.</li>
<li><b>Device and log data:</b> IP address, browser type and security logs, used to keep the service safe.</li>
<li><b>Venue owners:</b> venue name, address, photos, prices and availability.</li></ul>
<h2>Why we use it</h2><ul><li>To create your account, run bookings and payments, and send booking and payment notifications.</li><li>To match you with players and show your athlete resume to a squad captain when you request to join.</li><li>To prevent fraud and abuse, including checking Crack the Grid submissions.</li><li>To improve FieldIn and meet legal obligations such as tax and accounting records.</li></ul>
<h2>What other people can see</h2><p>Your name, area, sports, trust score and leaderboard standing may be visible to other players. Your email and mobile number are never shown publicly. A squad captain can see your athlete resume when you ask to join their squad. Anyone with a split-payment link can see the venue, time and the amount of that share.</p>
<h2>Who we share data with</h2><ul><li>The venue you book, so they can serve you (name and booking details).</li><li>Our payment provider, hosting and database providers, who process data for us under contract.</li><li>Authorities, when the law requires it.</li></ul><p>We do not sell your personal data.</p>
<h2>How long we keep it</h2><p>We keep your data while your account is active. Booking and payment records are kept for as long as tax and accounting laws require. When you delete your account we remove or anonymise personal data we no longer need.</p>
<h2>Security</h2><p>Passwords are hashed, sessions use short-lived tokens, connections use HTTPS, and requests are rate-limited. No system is perfectly secure, so please use a strong, unique password.</p>
<h2>Your rights</h2><p>You can ask to access, correct, update or delete your personal data, withdraw consent, or raise a grievance. Email <a href="mailto:${C.privacyEmail}">${C.privacyEmail}</a>. We will reply within a reasonable time and in any case within the period the law sets.</p>
<h2>Children</h2><p>FieldIn is meant for people aged 18 and over. We do not knowingly collect data from children without verifiable parental consent. If you think a child has given us data, contact us and we will delete it.</p>
<h2>Cookies and local storage</h2><p>See our <a href="/cookies">Cookies &amp; Storage</a> page.</p>
<h2>Changes and contact</h2><p>We will post changes here with a new date. Grievance contact: ${esc(C.operator)}, ${esc(C.address)}, <a href="mailto:${C.privacyEmail}">${C.privacyEmail}</a>.</p>`];

pages.refunds = ['Cancellation & Refund Policy', 'When you can cancel a FieldIn booking and how refunds work.', `${upd('Effective')}
<h2>Cancelling a booking</h2><p>You can cancel from the booking page in the app.</p>\n<h2>In short</h2><ul><li><b>Cancel 6 or more hours before the start, paid in full on FieldIn:</b> the money becomes FieldIn credit and is used on your next booking at any venue on FieldIn.</li><li><b>Cancel less than 6 hours before the start:</b> no refund, but the money is not lost. It stays as credit <b>at that same venue only</b> and is taken off your next booking there. It cannot be used at other venues.</li><li><b>Half-payment advance:</b> it always stays as credit at that same venue only.</li></ul>
<table class="doc-table"><thead><tr><th>When you cancel</th><th>Refund</th></tr></thead><tbody>
<tr><td>6 hours or more before the start time</td><td>100% of the amount you paid, kept as FieldIn credit</td></tr>
<tr><td>Less than 6 hours before the start time</td><td>No refund to your bank, but the amount you paid stays as credit at that same venue only</td></tr>
<tr><td>Payment not completed within the hold time</td><td>Nothing is charged; any partial payments are refunded in full</td></tr>
<tr><td>The venue cannot honour a confirmed booking</td><td>100% refund. Write to us and we will refund you manually</td></tr></tbody></table>
<h2>Half-payment bookings (half now, half at the venue)</h2><p>Some venues let you pay half as an advance by UPI and the other half when you arrive. The advance goes straight to the venue&rsquo;s UPI account, so FieldIn does not hold it and cannot send it back to your bank. The booking is confirmed once the venue confirms it received the advance.</p>
<table class=\"doc-table\"><thead><tr><th>When you cancel or reschedule</th><th>What happens to the advance</th></tr></thead><tbody>
<tr><td>6 hours or more before the start time</td><td>It stays as credit for you at that same venue. It is not cash and cannot be used at other venues. It is taken off your next booking there</td></tr>
<tr><td>Less than 6 hours before the start time</td><td>It also stays as credit at that same venue only</td></tr>
<tr><td>The venue says it did not receive your advance</td><td>The slot is released. If you did pay, send the venue your UPI reference number and ask them to return it</td></tr></tbody></table>
<h2>Split bookings</h2><p>If the group does not pay every share before the hold ends, the booking is cancelled and every share already paid is refunded in full. If the captain cancels a confirmed split booking, each person is refunded according to the table above.</p>
<h2>Coupons, coins and Crack the Grid discount</h2><p>If a booking is cancelled, a coupon used on it is returned to your account when the booking is cancelled or the hold expires. Coins earned for that booking are removed. Your cleared Crack the Grid levels are never taken away. Refunds are for the amount you actually paid, after discounts.</p>
<h2>How refunds are paid: FieldIn credit</h2><p>When you cancel 6 or more hours ahead, the money you paid stays in your FieldIn account as <b>FieldIn credit</b>. It is applied automatically to your next booking, and you pay only what is left. For example, with ₹600 of credit and a ₹1,000 booking you pay ₹400. Credit shows on your Rewards page. In a split booking each person gets back the share they paid as their own credit. If a booking that used credit is cancelled in time, or its hold runs out, the credit comes back to you. Credit is not cash and is used only for FieldIn bookings. Refunds for payments that were not completed in time, and for a venue that cannot honour a booking, are made to the original payment method in 5 to 7 working days.</p>
<h2>Weather and force majeure</h2><p>Rain, heat and similar conditions are handled by the venue. If the venue closes the ground, write to us for a full refund. If the venue stays open, the table above applies.</p>
<h2>Problems with a refund</h2><p>Write to ${contactLine} with your booking ID and registered mobile number.</p>`];

pages.cookies = ['Cookies & Storage', 'What FieldIn stores in your browser, such as your login, language and theme choice, and why.', `${upd()}
<p>FieldIn does not use advertising or tracking cookies. To work, the app stores a small amount of data in your browser:</p>
<table class="doc-table"><thead><tr><th>Item</th><th>Why</th><th>How long</th></tr></thead><tbody>
<tr><td>Login token (local storage)</td><td>Keeps you signed in</td><td>Until you log out or it expires (up to 30 days)</td></tr>
<tr><td>Sudoku progress (local storage)</td><td>Restores a half-finished puzzle after a refresh</td><td>Until you submit the level</td></tr>
<tr><td>Redirect after login (session storage)</td><td>Takes you back to the page you were on</td><td>Until you close the tab</td></tr>
<tr><td>App cache (service worker)</td><td>Lets FieldIn open quickly and show cached pages offline</td><td>Until a new version replaces it</td></tr></tbody></table>
<p>These items are strictly needed for the app to work. You can clear them any time in your browser settings; you will be logged out. If we add analytics in the future, we will update this page and ask for your consent first.</p>`];

pages['fair-play'] = ['Crack the Grid Rules', 'Rules for the FieldIn Sudoku discount: 1% off every booking per level cleared, up to 5%.', `${upd('Effective')}
<h2>How it works</h2><ul><li>Crack the Grid is a ladder of 20 Sudoku levels. Levels get harder as you climb.</li><li>Every level you clear gives you <b>1% off every booking you make afterwards</b>. Level 1 is 1%, level 10 is 10%, level 20 is 20%.</li><li>The discount is taken off the venue price after off-peak savings and before any coupon. The maximum discount is 20%.</li><li>Cleared levels stay on your account. You do not lose them.</li></ul>
<h2>Limits</h2><ul><li>You can clear up to 5 new levels per day. The counter resets at midnight IST.</li><li>A puzzle must be solved within 3 hours of starting it.</li><li>Each account has one ladder. Levels cannot be transferred, sold or shared.</li></ul>
<h2>Fair play</h2><p>Solve the puzzles yourself. Bots, scripts, solvers that submit automatically, multiple accounts, and any attempt to tamper with the game are not allowed. Submissions that are implausibly fast are rejected automatically. We may reset the progress of accounts that break these rules, cancel bookings that used an unfairly earned discount, and suspend the account.</p>
<h2>Changes</h2><p>The discount is a promotion. We may change the number of levels, the maximum discount or the daily limit with notice in the app. Levels you have already cleared will keep the discount they had earned at the time of the change for 30 days. The discount has no cash value.</p>
<p>See also: <a href="/terms">Terms of Service</a> and <a href="/faq">FAQ</a>.</p>`];

pages.guidelines = ['Community Guidelines', 'How we expect FieldIn players, captains and venue owners to behave.', `
<p class="lead">FieldIn works because people show up and treat each other well.</p>
<h2>Players</h2><ul><li>Book only when you intend to play. Cancel early if plans change.</li><li>Arrive on time. Repeated no-shows lower your trust score and can lead to suspension.</li><li>Pay your share on time when a friend splits a booking.</li><li>Respect venue rules, staff, equipment and the other team.</li></ul>
<h2>Captains</h2><ul><li>Be honest about skill level and the number of players you need.</li><li>Mark attendance truthfully. Do not flag a no-show unfairly.</li></ul>
<h2>Venue owners</h2><ul><li>Show accurate photos, prices and availability, and honour confirmed bookings.</li><li>Keep the ground safe, clean and legally compliant.</li></ul>
<h2>Not allowed</h2><ul><li>Harassment, hate speech, threats or discrimination.</li><li>Fake accounts, impersonation or false reviews.</li><li>Cheating the leaderboard, rewards or Crack the Grid.</li><li>Sharing other people's personal details.</li></ul>
<h2>Reporting</h2><p>Report a problem at ${contactLine}. We may warn, restrict or remove accounts that break these guidelines.</p>`];

pages.disclaimer = ['Disclaimer', 'Important notices about sports risk, venues and rewards on FieldIn.', `${upd()}
<ul><li><b>Sport carries risk.</b> Playing sport can lead to injury. You take part at your own risk and should be fit to play. FieldIn does not supervise games.</li>
<li><b>Venues are independent.</b> Grounds, equipment, floodlights, changing rooms and staff belong to venue owners. We review listings but cannot guarantee conditions on the day.</li>
<li><b>Information may change.</b> Prices, availability, weather and occupancy figures are shown in good faith and may change before you pay.</li>
<li><b>Players are independent.</b> FieldIn does not vouch for the behaviour or skill of any player. Trust scores and athlete resumes are based on activity in the app only.</li>
<li><b>Rewards are promotional.</b> Crack the Grid discounts, coupons and coins have no cash value and can be changed under the <a href="/fair-play">rules</a>.</li>
<li><b>No professional advice.</b> Nothing in the app is medical, fitness or legal advice.</li></ul>`];

for (const [slug, [title, desc, body]] of Object.entries(pages)) fs.writeFileSync(path.join(out, slug + '.html'), page(slug, title, desc, body));
// keep the SPA's footer identical to the static pages
const idx = path.join(out, 'index.html'); let html = fs.readFileSync(idx, 'utf8');
html = html.replace(/<!--footer-->[\s\S]*<!--\/footer-->/, `<!--footer-->\n  ${footer}\n  <!--/footer-->`);
fs.writeFileSync(idx, html);
fs.writeFileSync(path.join(out, 'robots.txt'), 'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: https://YOUR-DOMAIN.com/sitemap.xml\n');
console.log(`built ${Object.keys(pages).length} pages + footer`);
