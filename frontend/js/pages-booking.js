import { icon, sportIcon } from './icons.js';
import { venueManager, venueEditor, gallery, faqList } from './pages-owner-media.js';
import { weatherChip, liveBadge, turfStars, venueLiveBlock, liveSettings } from './pages-pickup.js';
import { go, here, h, api, venuePhoto, payForShare, state, rupees, fmtDateTime, hourLabel, istToday, toast, spinner, empty, errorBox, field, formErrors, copy, waLink, sportChips, cap, ApiError, tr } from './core.js';

export { go };

// ---------- venue card ----------

// The marquee repeats its items once so the loop has no gap; every pass needs its own nodes.
const tickerItems = () => [...state.sports.map((sp) => h('span', null, sportIcon(sp.slug), sp.name)),
  ...['₹0 hidden fees', 'Split the bill to the paisa', 'Slot held while you pay', 'Off-peak 20% off', 'Flash slots 25% off', 'Find players near you'].map((t) => h('span', null, t))];

function venueCard(v) {
  const occ = v.occupancyPct ?? 0;
  return h('article', { class: 'card venue-card' },
    h('div', { class: 'venue-img sp-' + (v.sports?.[0] || 'x') + (v.imageUrl ? '' : ' noimg') }, !v.imageUrl && h('span', { class: 'sport-emoji', 'aria-hidden': 'true' }, sportIcon(v.sports?.[0])), v.imageUrl && venuePhoto(v.imageUrl, `${v.name}${v.sports?.length ? ', ' + v.sports.join(', ').replace(/-/g, ' ') : ''} venue in ${v.area}, ${v.city}`, { thumb: true }), h('span', { class: 'img-label' }, v.name)),
    h('div', { class: 'venue-body' },
      h('div', { class: 'row spread' }, h('h3', { cls: 'u-116966' }, v.name), h('b', null, rupees(v.pricePerHourPaise), h('span', { class: 'muted small' }, ' /hr'))),
      h('div', { class: 'muted small' }, `${v.area}, ${v.city}`),
      h('div', { class: 'row' }, v.sports.map((s) => h('span', { class: 'pill' }, cap(s.replace('-', ' '))))),
      h('div', { class: 'row' }, v.liveCam && liveBadge(), weatherChip(v), v.turfQuality && turfStars(v.turfQuality)),
      h('div', null, h('div', { class: 'row spread small muted' }, h('span', null, 'Booked today'), h('span', null, occ + '%')),
        h('div', { class: 'meter ' + (occ >= 90 ? 'full' : occ >= 60 ? 'busy' : ''), role: 'img', 'aria-label': `${occ}% booked today` }, h('i', { style: `width:${occ}%` }))),
      h('a', { class: 'btn sm', href: '/book/' + v.id, cls: 'u-26d3d1' }, 'View slots & book')));
}

function inviteCard() {
  return h('article', { class: 'card invite-card' }, h('h3', { cls: 'u-116966' }, 'Do you know a turf or court in Jaipur?'),
    h('p', { class: 'muted', cls: 'u-116966' }, 'Tell the owner to list it on FieldIn for free. More venues means more choice for everyone.'),
    h('div', { class: 'row' }, h('a', { class: 'btn sm', href: '/owner' }, 'List a venue'),
      h('a', { class: 'btn outline sm', target: '_blank', rel: 'noopener', href: waLink('Hi! Book your turf/court hours online and get more players with FieldIn (free to list): ' + location.origin + '/owner') }, 'Share on WhatsApp')));
}

// ---------- home ----------
export async function home(main) {
  // Owners land on their dashboard when they open the site; the Home link still works afterwards.
  if (state.user?.role === 'VENUE_OWNER' && !sessionStorage.getItem('fieldin_dash')) { sessionStorage.setItem('fieldin_dash', '1'); return go('/dashboard'); }
  const sport = h('select', { name: 'sport' }, h('option', { value: '' }, 'Any sport'), state.sports.map((s) => h('option', { value: s.slug }, s.name)));
  const area = h('input', { name: 'q', placeholder: 'Area or venue name', value: state.user?.area || '' });
  const date = h('input', { type: 'date', name: 'date', value: istToday(), min: istToday() });
  const search = h('form', { class: 'search', onsubmit: (e) => { e.preventDefault(); const p = new URLSearchParams(); if (sport.value) p.set('sport', sport.value); if (area.value.trim()) p.set('q', area.value.trim()); p.set('date', date.value); go('/venues?' + p); } },
    field('Sport', sport), field('Where', area), field('Date', date), h('button', { class: 'btn', type: 'submit', cls: 'u-2b583d' }, 'Search venues'));
  const aiIn = h('input', { class: 'ai-home-input', type: 'text', maxlength: '600', autocomplete: 'off', 'aria-label': 'Tell the AI what you want to play', placeholder: 'Try: badminton in Mansarovar tomorrow 7pm under ₹800' });
  const aiGo = (t) => go('/assistant' + (t.trim() ? '?q=' + encodeURIComponent(t.trim()) : ''));
  const aiBar = h('div', { class: 'ai-home' },
    h('form', { class: 'ai-home-form', role: 'search', 'aria-label': 'Ask the AI planner', onsubmit: (e) => { e.preventDefault(); aiGo(aiIn.value); } },
      h('span', { class: 'ai-home-tag', 'aria-hidden': 'true' }, 'AI'), aiIn, h('button', { class: 'btn', type: 'submit' }, 'Plan it')),
    h('div', { class: 'ai-home-chips' }, ['Football tonight', 'Cheapest turf this weekend', 'कल शाम क्रिकेट'].map((t) => h('button', { class: 'ai-chip', type: 'button', onclick: () => aiGo(t) }, t)),
      h('a', { class: 'ai-chip', href: '/assistant?tab=week' }, 'Plan my week')));
  const proof = h('p', { class: 'small', cls: 'u-bee231', 'aria-live': 'polite' });
  const faq = [
    ['Do I need an account?', 'You can browse venues and slots without one. You need a free account to book, so we can send your confirmation and keep your squad together.'],
    ['How does splitting the bill work?', 'Choose split when you book. Every friend gets their own payment link and pays their share. The booking confirms once everyone has paid. If the group does not fill within the 10-minute hold, paid shares are refunded and the slot is released.'],
    ['Can two people book the same slot?', 'No. Once an hour is booked, nobody else can book it, even if many people tap at the same second.'],
    ['What discounts are there?', 'Weekday off-peak hours are 20% cheaper. An unbooked hour starting within 3 hours is 25% off (the bigger discount applies; they do not stack). Every Crack the Grid level you clear takes 1% off all your bookings, up to 5%.'],
    ['Can I cancel and get a refund?', ['You can cancel from your booking page. Cancel 6 or more hours ahead and the money stays in your FieldIn account as credit, used automatically on your next booking. The amount is shown before you confirm. Full rules: ', h('a', { href: '/refunds' }, 'Cancellation and Refunds'), '.']],
  ];
  const faqSection = h('section', { class: 'band faq', 'aria-labelledby': 'faq-h' }, h('h2', { id: 'faq-h' }, 'Common questions'),
    faq.map(([q, a]) => h('details', null, h('summary', null, q), h('p', null, a))));
  main.replaceChildren(
    h('section', { class: 'hero' },
      h('p', { class: 'hero-eyebrow' }, 'FieldIn · One Game. Unlimited Connections.'),
      h('h1', null, 'Book a ', h('em', null, 'turf or court'), ' in Jaipur'),
      h('p', null, 'Pick a free hour, pay, play. Short of players? We help you fill your team.'),
      h('nav', { class: 'hero-sports', 'aria-label': 'Pick your sport' }, state.sports.map((sp) => h('a', { href: '/venues?sport=' + sp.slug }, h('span', { 'aria-hidden': 'true' }, sportIcon(sp.slug)), sp.name))),
      aiBar,
      search,
      h('p', { class: 'hero-trust' }, h('b', null, 'Free to join'), ' · ', 'No hidden fees', ' · ', 'Slot held for you while you pay', ' · ', h('a', { class: 'hero-link', href: '/players' }, 'Find players')),
      h('div', { cls: 'u-d2c171' }, proof)),
    h('div', { class: 'stats-strip', id: 'strip' }),
    h('div', { class: 'ticker', 'aria-hidden': 'true' }, h('div', { class: 'ticker-track' },
      tickerItems().concat(tickerItems()))),
    h('div', { class: 'page-head row spread' }, h('div', null, h('h2', null, 'Venues near you'), h('p', null, 'Live occupancy for today, updated as people book.')), h('a', { class: 'btn ghost sm', href: '/venues' }, 'See all')),
    h('div', { class: 'grid g2', id: 'featured' }, spinner(), spinner()),
    h('section', { 'aria-labelledby': 'sports-h' },
      h('div', { class: 'page-head' }, h('h2', { id: 'sports-h' }, 'Pick your sport'), h('p', null, 'Tap a sport to see venues with free hours.')),
      h('div', { class: 'grid g3 bento' }, state.sports.map((sp) => h('a', { class: 'card sport-tile sp-' + sp.slug, href: '/venues?sport=' + sp.slug }, h('span', { class: 'sport-emoji', 'aria-hidden': 'true' }, sportIcon(sp.slug)), h('div', null, h('h3', null, sp.name), h('p', { class: 'muted', cls: 'u-116966' }, 'See venues')))))),
    h('section', { class: 'band', 'aria-labelledby': 'how' },
      h('h2', { id: 'how' }, 'How FieldIn works'),
      h('ol', { class: 'steps' }, [
        ['Pick a venue', 'Filter by sport and area, see live availability, choose your hour.'],
        ['Hold and pay', 'Your slot is held while you pay. Nobody else can take it.'],
        ['Split with friends', 'Send each friend their own payment link. The booking confirms when all have paid.'],
        ['Play and level up', 'Build your athlete resume, climb the leaderboard, and solve Sudoku for cheaper games.']].map(([t, d]) => h('li', null, h('b', null, t), h('span', null, d))))),
    h('a', { class: 'promo-banner', href: '/play' },
      h('div', null, h('h2', null, 'Crack the Grid: solve Sudoku, save up to 5%'), h('p', null, 'Every level you clear takes 1% off every booking. Start today and your next game costs less.')),
      h('span', { class: 'btn' }, 'Play level 1')),
    h('section', { 'aria-labelledby': 'mm-h' },
      h('div', { class: 'page-head' }, h('h2', { id: 'mm-h' }, 'Short of players? Or want a game?'), h('p', null, 'FieldIn works for both sides.')),
      h('div', { class: 'grid g2 fill' },
        h('div', { class: 'card' }, h('h3', null, 'Captains'), h('p', { class: 'muted' }, 'Post the positions you need. See every applicant\'s resume and trust score before you say yes.'), h('a', { class: 'btn sm', href: '/players' }, 'Find players')),
        h('div', { class: 'card' }, h('h3', null, 'Solo players'), h('p', { class: 'muted' }, 'Mark yourself available with your sport and budget. Captains can invite you, and you can ask to join open squads.'), h('a', { class: 'btn outline sm', href: '/players' }, 'Join a squad')))),
    h('section', { class: 'band', 'aria-labelledby': 'split-h' },
      h('h2', { id: 'split-h' }, 'Split the bill, to the paisa'),
      h('p', null, 'The total is divided between players with nothing lost to rounding. Each friend pays their own share through their own link, so the captain never chases money.')),
    h('section', { 'aria-labelledby': 'save-h' },
      h('div', { class: 'page-head' }, h('h2', { id: 'save-h' }, 'Three ways to pay less'), h('p', null, 'Applied automatically. You never need a code.')),
      h('div', { class: 'grid g3 fill' },
        h('div', { class: 'card' }, h('h3', null, 'Off-peak: 20% off'), h('p', { class: 'muted', cls: 'u-116966' }, 'Weekday mornings and afternoons cost less.')),
        h('div', { class: 'card' }, h('h3', null, 'Flash slots: 25% off'), h('p', { class: 'muted', cls: 'u-116966' }, 'An open hour starting within 3 hours drops in price. Look for the bolt icon.')),
        h('div', { class: 'card' }, h('h3', null, 'Crack the Grid: up to 5%'), h('p', { class: 'muted', cls: 'u-116966' }, 'Each Sudoku level you clear takes 1% off every booking.')))),
    h('section', { class: 'grid g3 features', 'aria-label': 'Features' }, [
      ['No double bookings', 'Once an hour is booked, nobody else can take it, even when many people book at once.'],
      ['Off-peak savings', 'Weekday mornings and afternoons are 20% cheaper, automatically.'],
      ['Players who show up', 'Trust scores and captain no-show flags keep squads reliable.'],
      ['Athlete resume', 'Match history and hours by sport, as a one-click PDF.'],
      ['Share on WhatsApp', 'Booking details, invites and payment links in one tap.'],
      ['Works like an app', 'Install FieldIn on your phone. Venues open even when you are offline.']].map(([t, d]) => h('div', { class: 'card' }, h('h3', null, t), h('p', { class: 'muted', cls: 'u-116966' }, d)))),
    h('section', { class: 'band owner-cta' }, h('div', null, h('h2', null, 'Own a turf or court?'), h('p', null, 'List it for free, manage bookings from your dashboard, and fill quiet hours.')), h('a', { class: 'btn', href: '/owner' }, 'List your venue')),
    faqSection);
  api('/venues', { auth: false }).then(({ venues }) => {
    const box = document.getElementById('featured'); if (!box) return;
    box.replaceChildren(...(venues.length ? venues.slice(0, 6).map(venueCard) : [empty('No venues yet', 'Venue owners can list their ground in two minutes.', h('a', { class: 'btn sm', href: '/owner' }, 'List your venue'))]));
    const strip = document.getElementById('strip');
    strip?.replaceChildren(
      h('div', { class: 'stat' }, h('b', null, venues.length), h('span', null, 'Venues live')),
      h('div', { class: 'stat' }, h('b', null, state.sports.length), h('span', null, 'Sports supported')),
      h('div', { class: 'stat' }, h('b', null, '10 min'), h('span', null, 'Slot held while you pay')),
      h('div', { class: 'stat' }, h('b', null, '₹0'), h('span', null, 'Hidden fees')));
  }).catch((e) => { document.getElementById('featured')?.replaceChildren(errorBox(e)); });
  if (state.user) api(`/social-proof?city=${encodeURIComponent(state.user.city)}&area=${encodeURIComponent(state.user.area)}`, { auth: false })
    .then((p) => { if (p.players > 1) { const n = p.players - 1; proof.textContent = `+${n} ${n === 1 ? 'player' : 'players'} from ${p.area} ${n === 1 ? 'is' : 'are'} already on FieldIn`; } }).catch(() => {});
}

// ---------- venues list ----------
export async function venues(main, _p, query) {
  const f = { sport: query.get('sport') || '', q: query.get('q') || '', date: query.get('date') || istToday(), maxPrice: query.get('maxPrice') || '' };
  const sport = h('select', null, h('option', { value: '' }, 'All sports'), state.sports.map((s) => h('option', { value: s.slug, selected: s.slug === f.sport }, s.name)));
  const q = h('input', { placeholder: 'Search area or name', value: f.q });
  const date = h('input', { type: 'date', value: f.date, min: istToday() });
  const price = h('select', null, [['', 'Any price'], ['50000', 'Up to ₹500/hr'], ['100000', 'Up to ₹1,000/hr'], ['200000', 'Up to ₹2,000/hr']].map(([v, l]) => h('option', { value: v, selected: v === f.maxPrice }, l)));
  const results = h('div', { class: 'grid g2' }, spinner(), spinner());
  const load = async () => {
    const p = new URLSearchParams(); if (sport.value) p.set('sport', sport.value); if (q.value.trim()) p.set('q', q.value.trim()); if (date.value) p.set('date', date.value); if (price.value) p.set('maxPrice', price.value);
    history.replaceState(null, '', '/venues' + (p.toString() ? '?' + p : ''));
    try {
      const { venues: list } = await api('/venues?' + p, { auth: false });
      results.replaceChildren(...(list.length ? [...list.map(venueCard), list.length < 6 && inviteCard()] : [empty('No venues match', 'Try a different sport, date or area. Know a good turf that is not here yet?', h('a', { class: 'btn sm', href: waLink('Book sports turfs and courts in Jaipur on FieldIn: ' + location.origin) , target: '_blank', rel: 'noopener' }, 'Tell a venue owner on WhatsApp'))]));
    } catch (e) { results.replaceChildren(errorBox(e)); }
  };
  let t; const debounced = () => { clearTimeout(t); t = setTimeout(load, 250); };
  [sport, date, price].forEach((el) => el.addEventListener('change', load)); q.addEventListener('input', debounced);
  main.replaceChildren(
    h('div', { class: 'page-head' }, h('h1', null, 'Venues'), h('p', null, 'Browse turfs and courts, check live availability and book instantly. The percentage shows how booked a venue is on your chosen date.')),
    h('div', { class: 'card flat form-grid venue-filters', cls: 'u-49f14f' }, field('Search', q), field('Sport', sport), field('Date', date), field('Price', price)),
    results);
  load();
}

// ---------- venue detail + booking ----------
export async function venueDetail(main, { id }, query) {
  main.replaceChildren(spinner());
  let v; try { v = (await api('/venues/' + id, { auth: !!state.access })).venue; } catch (e) { return main.replaceChildren(errorBox(e)); }
  if (state.user) { try { state.puzzle = await api('/puzzle/status'); } catch {} } else state.puzzle = null;
  let wantHour = query && /^\d{1,2}$/.test(query.get('hour') || '') ? +query.get('hour') : null;
  let date = query && /^\d{4}-\d{2}-\d{2}$/.test(query.get('date') || '') && query.get('date') >= istToday() ? query.get('date') : istToday(1), selected = null, hours = 1, sport = v.sports[0], option = 'PAY_ALL', people = 4, slots = [], couponCode = '';
  const slotBox = h('div', { class: 'slots' }), summary = h('div', { class: 'stack' }), msg = h('div');
  const dateInput = h('input', { type: 'date', value: date, min: istToday() });

  const price = () => {
    const picked = slots.filter((x) => x.hour >= selected && x.hour < selected + hours);
    const list = v.pricePerHourPaise * hours, base = picked.reduce((a, x) => a + x.pricePaise, 0);
    const allOff = picked.length === hours && picked.every((x) => x.offPeak);
    const cp = (state.wallet?.coupons || []).find((c) => c.code === couponCode && !c.used);
    const pz = Math.round(base * (state.puzzle?.discountPct || 0) / 100), after = base - pz;
    const cpv = !cp ? 0 : cp.itemId === 'off50' ? Math.min(5000, after) : cp.itemId === 'free400' && allOff ? Math.min(40000, after) : 0;
    const vc = Math.min((state.wallet?.venueCredits || []).find((x) => x.venueId === v.id)?.paise || 0, after - cpv); // credit from an earlier advance at THIS venue pays first, same rule as the server
    const cr = Math.min(state.wallet?.creditPaise || 0, after - cpv - vc); // then general FieldIn credit
    const total = after - cpv - vc - cr;
    const advance = option === 'ADVANCE' ? Math.min(total, Math.max(0, Math.ceil((after - cpv) / 2) - vc - cr)) : 0;
    return { list, base, off: list - base, puzzle: pz, coupon: cpv, venueCredit: vc, credit: cr, total, advance, atVenue: option === 'ADVANCE' ? total - advance : 0, allOff };
  };
  const renderSummary = () => {
    summary.replaceChildren();
    if (selected == null) { summary.append(h('p', { class: 'muted' }, 'Pick a start time to see the price.')); return; }
    const P = price(); const { total } = P;
    const endHr = selected + hours;
    const okRange = slots.filter((s) => s.hour >= selected && s.hour < endHr).length === hours && slots.filter((s) => s.hour >= selected && s.hour < endHr).every((s) => s.available);
    const hoursSel = h('select', { onchange: (e) => { hours = +e.target.value; renderSummary(); } }, [1, 2, 3, 4].map((n) => h('option', { value: n, selected: n === hours }, n + (n === 1 ? ' hour' : ' hours'))));
    const sportSel = h('select', { onchange: (e) => { sport = e.target.value; } }, v.sports.map((s) => h('option', { value: s, selected: s === sport }, cap(s.replace('-', ' ')))));
    const optSel = h('select', { onchange: (e) => { option = e.target.value; renderSummary(); } }, h('option', { value: 'PAY_ALL', selected: option === 'PAY_ALL' }, 'I will pay it all'), h('option', { value: 'SPLIT', selected: option === 'SPLIT' }, 'Split with my squad'), v.advanceAvailable && h('option', { value: 'ADVANCE', selected: option === 'ADVANCE' }, 'Half now, half at the venue'));
    const ppl = h('input', { type: 'number', min: 2, max: 30, value: people, oninput: (e) => { people = Math.max(2, Math.min(30, +e.target.value || 2)); renderShare(); } });
    const usable = (state.wallet?.coupons || []).filter((c) => !c.used && c.kind === 'coupon');
    const couponSel = usable.length ? h('select', { onchange: (e) => { couponCode = e.target.value; renderSummary(); } }, h('option', { value: '' }, 'No coupon'), usable.map((c) => h('option', { value: c.code, selected: c.code === couponCode }, `${c.code} · ${c.name}`))) : null;
    const share = h('p', { class: 'small muted' });
    const renderShare = () => { share.textContent = `${people} people, about ${rupees(Math.ceil(price().total / people))} each`; };
    summary.append(
      h('div', { class: 'form-grid' }, field('Duration', hoursSel), field('Sport', sportSel), field('Payment', optSel), option === 'SPLIT' && field('People splitting', ppl), couponSel && field('Coupon', couponSel)),
      option === 'SPLIT' && share,
      h('div', { class: 'card flat' },
        h('div', { class: 'row spread' }, h('span', null, `${hourLabel(selected)} to ${hourLabel(endHr)}`), h('span', null, rupees(P.list))),
        P.off > 0 && h('div', { class: 'row spread', cls: 'u-b71c92' }, h('span', null, 'Off-peak discount (20%)'), h('span', null, '− ' + rupees(P.off))),
        P.puzzle > 0 && h('div', { class: 'row spread', cls: 'u-b71c92' }, h('span', null, `Crack the Grid (${state.puzzle.discountPct}%)`), h('span', null, '− ' + rupees(P.puzzle))),
        P.coupon > 0 && h('div', { class: 'row spread', cls: 'u-b71c92' }, h('span', null, 'Coupon ' + couponCode), h('span', null, '− ' + rupees(P.coupon))),
        P.venueCredit > 0 && h('div', { class: 'row spread', cls: 'u-b71c92' }, h('span', null, 'Your credit at this venue'), h('span', null, '− ' + rupees(P.venueCredit))),
        P.credit > 0 && h('div', { class: 'row spread', cls: 'u-b71c92' }, h('span', null, 'FieldIn credit used'), h('span', null, '− ' + rupees(P.credit))),
        h('div', { class: 'row spread' }, h('b', null, 'Total'), h('b', { cls: 'u-27e469' }, rupees(total))),
        option === 'ADVANCE' && [
          h('div', { class: 'row spread' }, h('span', null, 'Pay now (to the venue’s UPI)'), h('b', null, rupees(P.advance))),
          h('div', { class: 'row spread' }, h('span', null, 'Pay at the venue'), h('b', null, rupees(P.atVenue)))]),
      option === 'ADVANCE' && h('p', { class: 'small muted' }, 'The advance goes straight to the venue. If you cancel or reschedule 6 or more hours before the game, it stays as credit for you at this venue and is taken off your next booking there. It is not cash and cannot be used at other venues.'),
      (state.puzzle?.discountPct || 0) < 5 && h('a', { class: 'small', href: '/play' }, state.user ? 'Solve the next Sudoku level for 1% more off.' : 'Log in and solve Sudoku levels for up to 5% off.'),
      !okRange && h('div', { class: 'alert err' }, 'Some of those hours are not free. Choose a shorter duration or another start time.'),
      h('button', { class: 'btn', disabled: !okRange, onclick: async (ev) => {
        if (!state.user) { sessionStorage.setItem('fieldin_after', here()); toast('Please log in to book'); return go('/login'); }
        ev.target.disabled = true;
        try {
          const { booking } = await api('/bookings', { method: 'POST', body: { venueId: v.id, date, startHour: selected, hours, sport, paymentOption: option, ...(couponCode ? { couponCode } : {}), ...(option === 'SPLIT' ? { people } : {}) } });
          go('/booking/' + booking.id);
        } catch (e) { toast(e.message, true); ev.target.disabled = false; if (e.code === 'SLOT_TAKEN') loadSlots(); }
      } }, option === 'SPLIT' ? 'Hold slot & get payment links' : option === 'ADVANCE' ? 'Hold slot & pay the advance' : 'Hold slot & continue to pay'));
    renderShare();
  };
  const loadSlots = async () => {
    slotBox.replaceChildren(spinner()); selected = null;
    try {
      slots = (await api(`/venues/${v.id}/slots?date=${date}`, { auth: false })).slots;
      slotBox.replaceChildren(...slots.map((s) => h('button', { class: 'slot', disabled: !s.available, 'aria-pressed': 'false', 'aria-label': `${hourLabel(s.hour)} ${s.available ? 'available' : 'unavailable'}${s.offPeak ? ', off-peak' : ''}`, onclick: (e) => {
        selected = s.hour; slotBox.querySelectorAll('.slot').forEach((b) => b.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); renderSummary(); } }, hourLabel(s.hour), h('small', { style: 'display:block;font-weight:500;opacity:.8' }, s.available ? (s.womenOnly ? 'Women only · ' : '') + rupees(s.pricePaise) + (s.offPeak && !s.flash ? ' off-peak' : '') : 'Booked', s.available && s.flash && [' ', icon('zap'), 'flash']))));
    } catch (e) { slotBox.replaceChildren(errorBox(e)); }
    if (wantHour !== null) { const i = slots.findIndex((x) => x.hour === wantHour && x.available); wantHour = null; if (i >= 0) slotBox.querySelectorAll('.slot')[i]?.click(); } // arrived from the AI assistant: pick that hour
    renderSummary();
  };
  const womenHoursEditor = () => {
    const input = h('input', { type: 'text', placeholder: 'e.g. 7, 8, 17' });
    return h('div', { class: 'stack' }, field('Women-only hours (0-23, comma separated; empty clears)', input),
      h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => {
        const hours = input.value.split(',').map((x) => x.trim()).filter(Boolean).map(Number);
        try { await api(`/owner/venues/${v.id}/women-hours`, { method: 'PUT', body: { hours } }); toast('Women-only hours saved'); loadSlots(); }
        catch (e) { toast(e.message, true); }
      } }, 'Save women-only hours'));
  };
  dateInput.addEventListener('change', () => { date = dateInput.value; loadSlots(); });
  if (state.user) api('/rewards/wallet').then((w) => { state.wallet = w; renderSummary(); }).catch(() => {});

  main.replaceChildren(
    h('a', { href: '/venues', class: 'small back' }, icon('arrow-left'), 'All venues'),
    h('div', { class: 'grid', cls: 'u-bb982e' },
      h('div', { class: 'stack' },
        gallery(v),
        h('div', { class: 'card' },
          v.status !== 'APPROVED' && h('div', { class: 'alert info', cls: 'u-da12f2' }, v.status === 'PENDING' ? 'Waiting for admin approval. Only you can see this page.' : 'Not approved: ' + (v.rejectionReason || '')),
          h('h2', null, v.name), h('p', { class: 'muted' }, `${v.address}, ${v.area}, ${v.city}`),
          v.description && h('p', null, v.description),
          h('div', { class: 'row' }, v.sports.map((s) => h('span', { class: 'pill green' }, cap(s.replace('-', ' ')))), v.amenities.map((a) => h('span', { class: 'pill' }, a))),
          venueLiveBlock(v),
          h('p', { cls: 'u-d6f2af' }, h('b', null, rupees(v.pricePerHourPaise)), ' per hour · open ', hourLabel(v.openHour), ' to ', hourLabel(v.closeHour)))),
      h('div', { class: 'stack' }, h('div', { class: 'card stack' }, h('h3', null, 'Choose a slot'), field('Date', dateInput), slotBox, 'upiId' in v && womenHoursEditor(), h('div', { class: 'small muted' }, 'Struck-through slots are already booked. Your slot is held for 10 minutes while you pay (60 minutes for split payments, 45 for half payment).'), summary, msg), faqList(v))));
  if (v.status === 'APPROVED') loadSlots(); else slotBox.replaceChildren(h('p', { class: 'muted' }, 'Booking opens once the venue is approved.'));
}


// ---------- half payment: pay the advance to the venue's UPI, then the venue confirms ----------
function advancePanel(b, isHost, render) {
  const a = b.advance; if (!a) return null;
  const wrap = h('div', { class: 'card flat stack' });
  const due = a.dueAtVenuePaise > 0 && h('p', { cls: 'u-116966' }, h('b', null, 'Pay at the venue:', ' ', rupees(a.dueAtVenuePaise)), ' when you arrive.');
  if (b.status === 'CONFIRMED' || b.status === 'COMPLETED') {
    wrap.append(h('div', { class: 'alert' }, a.amountPaise > 0 ? ['Advance received by the venue:', ' ', rupees(a.amountPaise)] : 'Your credit at this venue covered the advance.'), due);
    return wrap;
  }
  if (b.status !== 'PENDING_PAYMENT' || !isHost) return null;
  wrap.append(h('h3', { cls: 'u-116966' }, 'Pay the advance:', ' ', rupees(a.amountPaise)), due);
  const body = h('div', { class: 'stack' }, spinner());
  wrap.append(body);
  api(`/bookings/${b.id}/advance-pay`).then((p) => {
    const utr = h('input', { name: 'utr', placeholder: 'UPI reference number (12 digits)', maxlength: 22, autocomplete: 'off', inputmode: 'text', 'aria-label': 'UPI reference number' });
    body.replaceChildren(
      h('p', { class: 'muted small', cls: 'u-116966' }, 'Scan this QR with any UPI app (GPay, PhonePe, Paytm, BHIM), or tap the button on your phone. The money goes straight to the venue.'),
      h('div', { class: 'row', cls: 'u-5e8ce0' },
        h('img', { src: p.qrDataUrl, alt: 'UPI QR code', width: 200, height: 200, cls: 'u-a134ba' }),
        h('div', { class: 'stack' },
          h('a', { class: 'btn', href: p.upiUrl }, 'Pay', ' ', rupees(p.amountPaise), ' ', 'with UPI app'),
          h('div', { class: 'small' }, 'UPI ID: ', h('b', null, p.upiId), ' ', h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { navigator.clipboard?.writeText(p.upiId).then(() => toast('UPI ID copied'), () => {}); } }, 'Copy')))),
      a.claimed
        ? h('div', { class: 'alert info' }, 'You told us you paid. The venue will check and confirm your slot. You can also message them on WhatsApp.', ' ', 'Reference:', ' ', a.utr)
        : h('div', { class: 'stack' },
            h('label', { class: 'small' }, 'After paying, type the reference number from your payment app so the venue can find it:'),
            utr,
            h('button', { class: 'btn', onclick: async (ev) => { ev.target.disabled = true; try { await api(`/bookings/${b.id}/advance/claim`, { method: 'POST', body: { utr: utr.value.trim() } }); toast('Thanks. The venue will confirm shortly.'); render(); } catch (e) { toast(e.message, true); ev.target.disabled = false; } } }, 'I have paid')),
      h('a', { class: 'btn outline sm', target: '_blank', rel: 'noopener', href: p.ownerWhatsappUrl }, 'Message the venue on WhatsApp'));
  }).catch((e) => body.replaceChildren(errorBox(e)));
  return wrap;
}

// ---------- booking page ----------
// Cancel: the money is kept as FieldIn credit and used on the next booking (or, if the site allows it, refunded to the bank). The amount is shown first.
// Reschedule: pick a new time at the same venue. The advance becomes credit at this venue when the old booking is cancelled,
// and the credit is applied to the new booking. If the last step fails the money is not lost: it is already venue credit.
function istParts(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}
function reschedulePanel(b, isHost, ended, render) {
  const ci = b.cancelInfo;
  if (!isHost || ended || b.status !== 'CONFIRMED' || b.paymentOption !== 'ADVANCE' || !ci || ci.returnsAs !== 'VENUE_CREDIT' || !(ci.returnPaise > 0)) return null;
  const hours = Math.max(1, Math.round((new Date(b.endsAt) - new Date(b.startsAt)) / 3600000));
  const old = istParts(b.startsAt);
  let date = old.date, pick = null;
  const dateInput = h('input', { type: 'date', value: date, min: istToday(), 'aria-label': 'New date' });
  const slotBox = h('div', { class: 'slots' });
  const go2 = h('button', { class: 'btn', disabled: true }, 'Move my booking');
  const note = h('p', { class: 'small muted', cls: 'u-116966' }, `Same venue (${b.venueName}). Your advance of ${rupees(ci.returnPaise)} moves to the new time as credit. Allowed up to 6 hours before the game.`);
  const free = (slots, startHour) => { for (let k = 0; k < hours; k++) { const sl = slots.find((x) => x.hour === startHour + k); const own = date === old.date && startHour + k >= old.hour && startHour + k < old.hour + hours; if (!sl || !(sl.available || own)) return false; } return true; };
  const load = async () => {
    pick = null; go2.disabled = true; slotBox.replaceChildren(spinner());
    try {
      const { slots } = await api(`/venues/${b.venueId}/slots?date=${date}`, { auth: false });
      const opts = slots.filter((x) => free(slots, x.hour) && !(date === old.date && x.hour === old.hour));
      slotBox.replaceChildren(...(opts.length ? opts.map((x) => h('button', { class: 'slot', type: 'button', 'aria-pressed': 'false', onclick: (e) => { pick = x.hour; slotBox.querySelectorAll('.slot').forEach((el) => el.setAttribute('aria-pressed', 'false')); e.currentTarget.setAttribute('aria-pressed', 'true'); go2.disabled = false; } }, hourLabel(x.hour))) : [h('p', { class: 'muted small' }, 'No free times on this date. Try another day.')]));
    } catch (e) { slotBox.replaceChildren(errorBox(e)); }
  };
  dateInput.addEventListener('change', () => { date = dateInput.value; load(); });
  go2.addEventListener('click', async () => {
    if (pick == null) return;
    if (!confirm(tr('Move this booking to the new time? Your advance stays with this venue as credit and is used for the new booking.'))) return;
    go2.disabled = true; let cancelled = false;
    try {
      const { slots } = await api(`/venues/${b.venueId}/slots?date=${date}`, { auth: false });
      if (!free(slots, pick)) throw new Error(tr('That time was just taken. Please pick another.'));
      await api(`/bookings/${b.id}/cancel`, { method: 'POST', body: { refundTo: 'CREDIT' } }); cancelled = true;
      const { booking } = await api('/bookings', { method: 'POST', body: { venueId: b.venueId, date, startHour: pick, hours, sport: b.sport, paymentOption: 'ADVANCE' } });
      toast('Moved to your new time.'); go('/booking/' + booking.id);
    } catch (e) {
      toast(cancelled ? tr('Your old booking is cancelled and the advance is safe as credit at this venue. Please book the new time from the venue page.') : e.message, true);
      if (cancelled) go('/venue/' + b.venueId); else { go2.disabled = false; load(); }
    }
  });
  load();
  return h('div', { class: 'card stack reschedule' }, h('h3', { cls: 'u-116966' }, 'Change the time'), note, dateInput, slotBox, go2);
}

function rainButton(b, id, render) {
  if (new Date(b.startsAt) - Date.now() > 3 * 3600_000) return [];
  return [h('button', { class: 'btn outline', onclick: async () => {
    if (!confirm('Cancel because of heavy rain? We check the forecast first.')) return;
    try { await api(`/bookings/${id}/rain-cancel`, { method: 'POST' }); toast('Cancelled for rain. Your money is now credit.'); render(); } catch (e) { toast(e.message, true); }
  } }, 'Cancel for rain')];
}

function cancelButtons(b, id, render, show) {
  if (!show) return [];
  const ci = b.cancelInfo || { refundPercent: 0, returnPaise: 0, mode: 'CREDIT_ONLY' };
  const doCancel = (refundTo) => async () => {
    const msg = ci.returnPaise > 0 && ci.refundPercent === 0
      ? `${tr('The game starts in less than 6 hours, so this cannot be refunded.')} ${rupees(ci.returnPaise)} ${tr('will stay as your credit at this venue only, not at other venues, and is taken off your next booking here. Cancel?')}`
      : ci.returnPaise > 0 && ci.returnsAs === 'VENUE_CREDIT'
      ? `${tr('Cancel this booking?')} ${rupees(ci.returnPaise)} ${tr('stays with the venue as your credit and is taken off your next booking at this venue.')}`
      : ci.returnPaise > 0
      ? (refundTo === 'BANK' ? `Cancel this booking? ${rupees(ci.returnPaise)} will be refunded to the original payment method in 5 to 7 working days.`
        : `Cancel this booking? ${rupees(ci.returnPaise)} will be kept as FieldIn credit (each person who paid gets back what they paid) and used automatically on the next booking.`)
      : 'Cancelling now returns nothing, because the game starts in less than 6 hours. Cancel anyway?';
    if (!confirm(tr(msg))) return;
    try { await api(`/bookings/${id}/cancel`, { method: 'POST', body: { refundTo } }); toast(ci.returnPaise > 0 ? (ci.returnsAs === 'VENUE_CREDIT' ? 'Booking cancelled. Your money is now credit at this venue.' : refundTo === 'BANK' ? 'Booking cancelled. Refund started.' : 'Booking cancelled. Your money is now FieldIn credit.') : 'Booking cancelled'); render(); } catch (e) { toast(e.message, true); }
  };
  if (ci.returnsAs === 'VENUE_CREDIT' && ci.returnPaise > 0) return [h('button', { class: 'btn danger', onclick: doCancel('CREDIT') }, 'Cancel and keep as venue credit')];
  if (ci.mode === 'CHOICE' && ci.returnPaise > 0) return [h('button', { class: 'btn danger', onclick: doCancel('CREDIT') }, 'Cancel and keep as credit'), h('button', { class: 'btn outline', onclick: doCancel('BANK') }, 'Cancel and refund to my bank')];
  return [h('button', { class: 'btn danger', onclick: doCancel('CREDIT') }, 'Cancel booking')];
}

const statusPill = (s) => h('span', { class: 'pill ' + ({ CONFIRMED: 'green', COMPLETED: 'navy', PENDING_PAYMENT: 'amber', CANCELLED: 'red', EXPIRED: 'red' }[s] || '') }, ({ CONFIRMED: 'Confirmed', COMPLETED: 'Played', PENDING_PAYMENT: 'Waiting for payment', CANCELLED: 'Cancelled', EXPIRED: 'Expired: not paid in time' }[s] || s));

// Rain on the way to an outdoor booking: say so early, and point to the two safe options (new slot, or cancel and keep the money as credit).
async function rainWarning(b, box) {
  try {
    const { venue } = await api(`/venues/${b.venueId}`, { auth: false });
    if (venue.isOutdoor === false) return;
    const qs = venue.lat != null && venue.lng != null ? `lat=${venue.lat}&lng=${venue.lng}` : 'city=' + encodeURIComponent(b.city || 'Jaipur');
    const w = await api('/weather?' + qs, { auth: false });
    if (!w.available || w.playability === 'good') return;
    box.replaceChildren(h('div', { class: 'alert ' + (w.playability === 'rain' ? 'err' : 'info'), role: 'status' },
      h('b', null, w.playability === 'rain' ? 'Rain is likely near the venue. ' : 'A little rain is possible. '),
      `${w.rainChancePct}% chance soon. If the turf is unplayable you can pick another time, or cancel below and keep your money as credit. `,
      h('a', { href: '/book/' + b.venueId }, 'See other slots')));
  } catch { /* weather is a bonus: never block the booking page */ }
}
const whatsappText = (b) => `Booked on FieldIn: ${b.venueName}, ${b.area}\n${fmtDateTime(b.startsAt)} to ${fmtDateTime(b.endsAt)}\nDetails: ${location.origin}/booking/${b.id}`;

export async function bookingPage(main, { id }) {
  main.replaceChildren(spinner());
  const render = async () => {
    let b; try { b = (await api('/bookings/' + id)).booking; } catch (e) { return main.replaceChildren(errorBox(e)); }
    const isHost = b.hostId === state.user.id; const ended = new Date(b.endsAt) < new Date();
    const paid = b.shares.filter((s) => s.status === 'PAID').length;
    const payShare = async (token) => { try { await payForShare(token); toast('Payment successful'); render(); } catch (e) { toast(e.message, true); render(); } };
    const marks = new Map();
    const rainBox = h('div');
    if (b.status === 'CONFIRMED' && !ended && new Date(b.startsAt) - Date.now() < 12 * 3600e3) rainWarning(b, rainBox);
    main.replaceChildren(
      h('a', { href: '/games', class: 'small back' }, icon('arrow-left'), 'My games'),
      h('div', { class: 'card stack', cls: 'u-56f435' },
        h('div', { class: 'row spread' }, h('h2', { cls: 'u-116966' }, b.venueName), statusPill(b.status)),
        h('p', { class: 'muted', cls: 'u-116966' }, `${fmtDateTime(b.startsAt)} to ${fmtDateTime(b.endsAt)} · ${b.area}${b.sportName ? ' · ' + b.sportName : ''}`),
        h('div', { class: 'row' }, h('b', null, rupees(b.totalPaise)), b.venueCreditPaise > 0 && h('span', { class: 'pill green' }, 'Venue credit used', ' ', rupees(b.venueCreditPaise)), b.offPeakSavingPaise > 0 && h('span', { class: 'pill green' }, `Off-peak saving ${rupees(b.offPeakSavingPaise)}`), b.creditPaise > 0 && h('span', { class: 'pill green' }, `FieldIn credit used ${rupees(b.creditPaise)}`), b.puzzleDiscountPaise > 0 && h('span', { class: 'pill green' }, `Crack the Grid ${b.puzzlePct}% −${rupees(b.puzzleDiscountPaise)}`), b.couponPaise > 0 && h('span', { class: 'pill green' }, `Coupon −${rupees(b.couponPaise)}`), h('span', { class: 'muted small' }, `${rupees(b.paidPaise)} paid`)),
        b.status === 'PENDING_PAYMENT' && b.expiresAt && h('div', { class: 'alert info' }, `Slot held until ${new Date(b.expiresAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })}. Unpaid holds are released automatically.`),
        b.status === 'CONFIRMED' && h('div', { class: 'alert' }, 'You are all set. See you on the field!'),
        rainBox,
        b.status === 'CONFIRMED' && !ended && h('div', { class: 'row' },
          h('a', { class: 'btn outline sm', target: '_blank', rel: 'noopener', href: waLink(whatsappText(b)) }, 'Send details on WhatsApp'),
          h('a', { class: 'btn outline sm', target: '_blank', rel: 'noopener', href: waLink('Reminder: ' + whatsappText(b)) }, 'Remind my team on WhatsApp'))),
      h('div', { class: 'card stack', cls: 'u-86de7a' },
        b.paymentOption === 'ADVANCE' ? advancePanel(b, isHost, render) : null,
        h('h3', null, b.paymentOption === 'SPLIT' ? `Split payment (${paid}/${b.shares.length} paid)` : 'Payment'),
        b.paymentOption === 'SPLIT' && h('div', { class: 'meter' }, h('i', { style: `width:${(paid / b.shares.length) * 100}%` })),
        h('ul', { class: 'list' }, b.shares.map((s) => h('li', { class: 'row spread' },
          h('div', null, h('b', null, s.seq === 1 ? 'Captain (you)' : `Player ${s.seq}`), ' · ', rupees(s.amountPaise), ' ', h('span', { class: 'pill ' + (s.status === 'PAID' ? 'green' : s.status === 'PENDING' ? 'amber' : '') }, s.status.toLowerCase())),
          h('div', { class: 'row' },
            s.status === 'PENDING' && b.status === 'PENDING_PAYMENT' && b.paymentOption !== 'ADVANCE' && (s.seq === 1 || b.paymentOption === 'PAY_ALL') && isHost && h('button', { class: 'btn sm', onclick: () => payShare(s.token) }, 'Pay ' + rupees(s.amountPaise)),
            s.status === 'PENDING' && b.status === 'PENDING_PAYMENT' && s.seq > 1 && s.token && [
              h('button', { class: 'btn ghost sm', onclick: () => copy(location.origin + s.payPath) }, 'Copy link'),
              h('a', { class: 'btn outline sm', target: '_blank', rel: 'noopener', href: s.whatsappUrl }, 'WhatsApp')])))),
        b.paymentOption === 'PAY_ALL' && b.status === 'PENDING_PAYMENT' && h('p', { class: 'small muted' }, 'Payments run in test mode here, so no real money moves.')),
      h('div', { class: 'card stack', cls: 'u-86de7a' }, h('h3', null, 'Players'),
        h('ul', { class: 'list' }, b.participants.map((p) => h('li', { class: 'row spread' }, h('a', { href: '/player/' + p.userId }, p.name), h('span', { class: 'muted small' }, p.isHost ? 'Captain' : p.position || 'Player'))))),
      isHost && ended && ['CONFIRMED', 'COMPLETED'].includes(b.status) && h('div', { class: 'card stack', cls: 'u-86de7a' },
        h('h3', null, 'Who showed up?'), h('p', { class: 'muted small' }, 'Mark attendance after the game. No-shows lower a player’s trust score. This is how reliable players stand out.'),
        b.participants.filter((p) => !p.isHost).map((p) => h('div', { class: 'row spread' }, h('span', null, p.name),
          h('select', { 'aria-label': 'Attendance for ' + p.name, onchange: (e) => marks.set(p.userId, e.target.value) }, h('option', { value: '' }, 'Choose…'), h('option', { value: 'ATTENDED' }, 'Showed up'), h('option', { value: 'NO_SHOW' }, 'No-show')))),
        h('button', { class: 'btn', onclick: async () => {
          const list = [...marks].filter(([, st]) => st).map(([userId, status]) => ({ userId, status }));
          try { if (!list.length) { await api(`/bookings/${id}/complete`, { method: 'POST' }); } else await api(`/bookings/${id}/attendance`, { method: 'POST', body: { marks: list } }); toast('Saved'); render(); } catch (e) { toast(e.message, true); } } }, 'Save attendance')),
      (() => { const rp = reschedulePanel(b, isHost, ended, render); return rp && h('div', { cls: 'u-86de7a' }, rp); })(),
      h('div', { class: 'row', cls: 'u-86de7a' },
        ['CONFIRMED', 'PENDING_PAYMENT'].includes(b.status) && h('a', { class: 'btn outline', target: '_blank', rel: 'noopener', href: b.whatsappUrl }, 'Share on WhatsApp'),
        isHost && ['CONFIRMED', 'PENDING_PAYMENT'].includes(b.status) && !ended && h('a', { class: 'btn ghost', href: `/players?squadFor=${b.id}` }, 'Find players for this game'),
        ...cancelButtons(b, id, render, isHost && ['CONFIRMED', 'PENDING_PAYMENT'].includes(b.status) && !ended), ...(isHost && b.status === 'CONFIRMED' && !ended ? rainButton(b, id, render) : [])));
  };
  render();
}

// ---------- public payment link ----------
export async function payPage(main, { token }) {
  main.replaceChildren(spinner());
  let s; try { s = (await api('/shares/' + token, { auth: false })).share; } catch (e) { return main.replaceChildren(errorBox(e)); }
  const payable = s.shareStatus === 'PENDING' && s.bookingStatus === 'PENDING_PAYMENT';
  main.replaceChildren(h('div', { class: 'card stack', cls: 'u-8bf730' },
    h('h2', null, `${s.hostName} invited you to play`), h('p', { class: 'muted', cls: 'u-116966' }, `${s.venueName}, ${s.area}`), h('p', { cls: 'u-116966' }, fmtDateTime(s.startsAt)),
    h('div', { class: 'stat' }, h('b', null, rupees(s.amountPaise)), h('span', null, 'Your share')),
    !payable && h('div', { class: 'alert err' }, s.shareStatus === 'PAID' ? 'This share has already been paid.' : `This booking is ${s.bookingStatus.toLowerCase().replace('_', ' ')}, so it can’t be paid.`),
    payable && h('button', { class: 'btn', onclick: async (e) => {
      if (!state.user) { sessionStorage.setItem('fieldin_after', here()); toast('Log in or sign up to pay your share'); return go('/login'); }
      e.target.disabled = true;
      try { const { booking } = await payForShare(token); toast('Paid. You are in!'); go('/booking/' + booking.id); } catch (er) { toast(er.message, true); e.target.disabled = false; } } }, state.user ? 'Pay my share' : 'Log in to pay my share')));
}

// ---------- owner ----------
// Owner: the UPI ID that receives half-payment advances. Leaving it empty switches half payment off for that venue.
function upiBox(v) {
  const input = h('input', { name: 'upi', value: v.upiId || '', placeholder: 'yourname@bank', maxlength: 80, autocomplete: 'off', 'aria-label': 'UPI ID' });
  return h('div', { class: 'card flat stack' },
    h('b', null, 'Half payment (advance by UPI)'),
    h('p', { class: 'small muted', cls: 'u-116966' }, 'Add your UPI ID so players can pay half now and half at your venue. The advance comes straight to you; FieldIn never holds it. You confirm each advance once you see it in your UPI app. Leave empty to switch it off.'),
    h('div', { class: 'row' }, input, h('button', { class: 'btn outline sm', onclick: async () => { try { const r = await api(`/owner/venues/${v.id}/upi`, { method: 'PUT', body: { upiId: input.value.trim() || null } }); v.upiId = r.upiId; input.value = r.upiId || ''; toast(r.upiId ? 'Half payment is on' : 'Half payment is off'); } catch (e) { toast(e.message, true); } } }, 'Save')));
}
export async function owner(main) {
  if (!state.user) { sessionStorage.setItem('fieldin_after', '/owner'); return go('/register?as=owner'); }
  const sports = new Set();
  const f = (n, p = {}) => h('input', { name: n, ...p });
  const form = h('form', { class: 'card stack', onsubmit: async (e) => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(form));
    try {
      await api('/venues', { method: 'POST', body: { name: d.name, description: d.description, city: d.city, area: d.area, address: d.address, pricePerHourPaise: Math.round(+d.price * 100), openHour: +d.openHour, closeHour: +d.closeHour, amenities: [], imageUrl: null, sports: [...sports] } });
      toast('Submitted for review. We will notify you when it is live.'); state.user.role === 'PLAYER' && (state.user.role = 'VENUE_OWNER'); owner(main);
    } catch (er) { formErrors(er, form); }
  } },
    h('h3', null, 'List a new venue'), h('p', { class: 'muted small' }, 'An admin reviews every listing before it goes live.'),
    h('div', { class: 'form-grid' }, field('Venue name', f('name', { required: true, maxlength: 120 })), field('City', f('city', { required: true, value: state.user.city })), field('Area', f('area', { required: true, value: state.user.area })), field('Address', f('address', { required: true })),
      field('Price per hour (₹)', f('price', { type: 'number', min: 100, step: 50, required: true })), field('Opens (hour, 0-23)', f('openHour', { type: 'number', min: 0, max: 23, value: 6 })), field('Closes (hour, 1-24)', f('closeHour', { type: 'number', min: 1, max: 24, value: 23 }))),
    field('Sports offered', sportChips(sports)), h('p', { class: 'alert info small' }, 'After you submit, open “Photos, amenities and FAQs” on your venue card to upload photos and tick your amenities.'),
    field('Description', h('textarea', { name: 'description', rows: 3, maxlength: 1000 })),
    h('button', { class: 'btn ghost sm', type: 'button', onclick: async (ev) => {
      const d = Object.fromEntries(new FormData(form)); const btn = ev.currentTarget;
      if (!d.name || !d.area || !sports.size) return toast('Fill the venue name, area and pick a sport first', true);
      btn.disabled = true;
      try { const r = await api('/ai/venue-copy', { method: 'POST', body: { name: d.name, area: d.area, sports: [...sports], amenities: [], notes: (d.description || '').slice(0, 300) || undefined } }); form.elements.description.value = r.description; toast('Description written. Edit it if you like.'); }
      catch (er) { toast(er.message, true); } btn.disabled = false; } }, 'Write description with AI'),
    h('button', { class: 'btn', type: 'submit' }, 'Submit for approval'));
  const mine = h('div', { class: 'stack' }, spinner());
  const listing = h('div', { cls: 'u-2517a5' }, form);
  const isOwner = ['VENUE_OWNER', 'ADMIN'].includes(state.user.role);
  main.replaceChildren(h('div', { class: 'page-head' }, h('h1', null, isOwner ? 'Venue owner' : 'Refer a venue owner'), h('p', null, isOwner ? 'List your ground, watch bookings arrive and block time for maintenance.' : 'Know someone with a turf or court? Send them your link and earn coins.')), mine, listing);
  if (!isOwner) { listing.hidden = true; main.insertBefore(await referOwnerCard(() => { listing.hidden = false; }), listing); }
  if (!['VENUE_OWNER', 'ADMIN'].includes(state.user.role)) { mine.replaceChildren(); return; }
  try {
    const { venues: vs } = await api('/owner/venues');
    mine.replaceChildren(...(vs.length ? vs.map((v) => {
      const bookings = h('div');
      const blk = { date: istToday(1), hour: 6, hours: 2 };
      const loadB = async () => { try { const { bookings: bs } = await api(`/owner/venues/${v.id}/bookings`); bookings.replaceChildren(h('ul', { class: 'list' }, bs.length ? bs.map((b) => h('li', { class: 'row spread' }, h('span', null, `${fmtDateTime(b.startsAt)} · ${b.status === 'BLOCKED' ? 'Blocked' : b.hostName}`), h('span', { class: 'row' }, b.status !== 'BLOCKED' && h('span', null, rupees(b.totalPaise)), b.paymentOption === 'ADVANCE' && h('span', { class: 'small muted' }, 'Advance', ' ', rupees(b.advancePaise), ' · collect ', rupees(b.dueAtVenuePaise), ' at venue'), b.paymentOption === 'ADVANCE' && b.status === 'PENDING_PAYMENT' && [h('span', { class: 'small' }, b.claimed ? ['Player says they paid. Reference:', ' ', b.utr] : 'Waiting for the player to pay'), h('button', { class: 'btn sm', onclick: async () => { if (!confirm(`${tr('Confirm only if this amount has reached your UPI account:')} ${rupees(b.advancePaise)}. ${tr('Confirm this booking?')}`)) return; try { await api(`/owner/bookings/${b.id}/advance/confirm`, { method: 'POST' }); toast('Booking confirmed'); loadB(); } catch (e) { toast(e.message, true); } } }, 'Money received'), h('button', { class: 'btn ghost sm', onclick: async () => { if (!confirm(tr('Release this slot because the money has not arrived?'))) return; try { await api(`/owner/bookings/${b.id}/advance/reject`, { method: 'POST' }); toast('Slot released'); loadB(); } catch (e) { toast(e.message, true); } } }, 'Not received')], h('span', { class: 'pill' }, b.status.toLowerCase().replace('_', ' ')), b.status === 'BLOCKED' && h('button', { class: 'btn ghost sm', onclick: async () => { await api(`/owner/blocks/${b.id}`, { method: 'DELETE' }); loadB(); } }, 'Unblock')))) : h('li', { class: 'muted' }, 'No upcoming bookings yet.'))); } catch (e) { bookings.replaceChildren(errorBox(e)); } };
      if (v.status === 'APPROVED') loadB();
      return h('div', { class: 'card stack' }, h('div', { class: 'row spread' }, h('h3', { cls: 'u-116966' }, v.name), h('span', { class: 'pill ' + (v.status === 'APPROVED' ? 'green' : v.status === 'PENDING' ? 'amber' : 'red') }, v.status.toLowerCase())),
        upiBox(v),
        venueEditor(v),
        venueManager(v),
        liveSettings(v),
        v.status === 'REJECTED' && h('div', { class: 'alert err' }, v.rejectionReason),
        v.status === 'APPROVED' && [bookings, h('div', { class: 'row' }, h('input', { type: 'date', value: blk.date, min: istToday(), 'aria-label': 'Block date', cls: 'u-30e741', onchange: (e) => { blk.date = e.target.value; } }), h('input', { type: 'number', min: 0, max: 23, value: blk.hour, cls: 'u-581be4', 'aria-label': 'Start hour', onchange: (e) => { blk.hour = +e.target.value; } }), h('input', { type: 'number', min: 1, max: 12, value: blk.hours, cls: 'u-581be4', 'aria-label': 'Hours', onchange: (e) => { blk.hours = +e.target.value; } }),
          h('button', { class: 'btn outline sm', onclick: async () => { try { await api(`/owner/venues/${v.id}/blocks`, { method: 'POST', body: { date: blk.date, startHour: blk.hour, hours: blk.hours } }); toast('Time blocked'); loadB(); } catch (e) { toast(e.message, true); } } }, 'Block this time'))]);
    }) : [empty('No venues yet', 'Use the form below to submit your first one.')]));
  } catch (e) { mine.replaceChildren(errorBox(e)); }
}

export { ApiError };

// Players see a referral card; the listing form stays one tap away for someone who does own a venue.
async function referOwnerCard(showForm) {
  const own = h('button', { type: 'button', class: 'btn outline sm', onclick: showForm }, 'I own a venue');
  try {
    const w = await api('/rewards/wallet');
    const link = `${location.origin}/register?as=owner&ref=${w.referralCode}`;
    return h('div', { class: 'card stack' }, h('h3', null, 'Your owner invite link'),
      h('p', null, `When a venue owner signs up with this link and their first venue is approved, you get ${w.rates.referral} coins. Redeem coins in Rewards.`),
      h('p', { class: 'small' }, link),
      h('div', { class: 'row' }, h('a', { class: 'btn sm', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(`List your turf on FieldIn: ${link}`) }, 'Share on WhatsApp'),
        h('button', { type: 'button', class: 'btn outline sm', onclick: () => navigator.clipboard.writeText(link).then(() => toast('Link copied')) }, 'Copy link'), own));
  } catch (e) { return h('div', { class: 'card stack' }, h('p', null, e.message), own); }
}
