import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool, tx } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { requireVerifiedEmail } from './emailVerificationService.js';
import { badRequest, conflict, forbidden, notFound, tooMany, AppError } from '../utils/errors.js';
import { istInstant, isValidDate, istDate } from '../utils/time.js';
import { addCredit, creditBalance, spendCredit } from './creditService.js';
import { addVenueCredit, spendVenueCredit, venueCreditBalance } from './venueCreditService.js';
import QRCode from 'qrcode';
import { COINS, couponValue, flashApplies, formatINR, hourPrice, promoRoomPaise, refundPercent, splitAmount, whatsappLink } from '../domain/money.js';
import { credit, releaseReferral } from './rewardsService.js';
import { recordPlayedTx } from './streakService.js';
import { puzzleDiscountFor } from './puzzleService.js';
import { getProvider, type PaymentProof } from '../providers/payments.js';
import { notify } from './notify.js';

export interface CreateBookingInput {
  venueId: string; date: string; startHour: number; hours: number; sport?: string;
  paymentOption: 'PAY_ALL' | 'SPLIT' | 'ADVANCE'; people?: number; note?: string; couponCode?: string;
}

const LIVE = `('PENDING_PAYMENT','CONFIRMED','COMPLETED','BLOCKED')`;
export const MAX_OPEN_HOLDS = 3;

/**
 * A hold that lapses is released AND every share already paid is refunded in full (a split booking that
 * never fills up must not keep anyone's money). Coupons go back to their owner.
 */
export async function expireBookings(c: PoolClient, ids: string[]) {
  const provider = getProvider();
  for (const id of ids) {
    const b = (await c.query(`SELECT id, venue_id, coupon_id, host_id, credit_paise, venue_credit_paise FROM bookings WHERE id = $1 AND status = 'PENDING_PAYMENT' FOR UPDATE`, [id])).rows[0];
    if (!b) continue;
    const paid = await c.query(`SELECT s.id, s.amount_paise, s.user_id, p.provider_ref FROM booking_shares s JOIN payments p ON p.share_id = s.id AND p.kind = 'CHARGE' WHERE s.booking_id = $1 AND s.status = 'PAID'`, [id]);
    for (const s of paid.rows) {
      const rf = await provider.refund({ providerRef: s.provider_ref, amountPaise: s.amount_paise });
      await c.query(`INSERT INTO payments (share_id, booking_id, user_id, provider, provider_ref, amount_paise, kind) VALUES ($1,$2,$3,$4,$5,$6,'REFUND')`, [s.id, id, s.user_id, provider.name, rf.providerRef, s.amount_paise]);
      await c.query(`UPDATE booking_shares SET status = 'REFUNDED' WHERE id = $1`, [s.id]);
      await notify(c, s.user_id, 'BOOKING_EXPIRED', 'Booking expired, payment refunded', 'Not everyone paid in time, so your share is being refunded in full.', { bookingId: id });
    }
    await c.query(`UPDATE booking_shares SET status = 'VOID' WHERE booking_id = $1 AND status = 'PENDING'`, [id]);
    await c.query(`UPDATE bookings SET status = 'EXPIRED' WHERE id = $1`, [id]);
    if (b.coupon_id) await c.query(`UPDATE coupons SET used_at = NULL WHERE id = $1`, [b.coupon_id]);
    await addCredit(c, b.host_id, b.credit_paise, 'USE_RETURN', 'Credit returned: booking expired', b.id);
    await addVenueCredit(c, b.host_id, b.venue_id, b.venue_credit_paise, 'USE_RETURN', 'Venue credit returned: booking expired', b.id);
  }
}
// Bounded batches. A refund is a network call to the payment gateway made while rows are locked, and after an outage
// thousands of holds can lapse at once: one giant transaction would lock them all for minutes.
const EXPIRE_BATCH = 25;
export async function expireLapsed(c: PoolClient, venueId?: string) {
  const ids = (await c.query(`SELECT id FROM bookings WHERE status = 'PENDING_PAYMENT' AND expires_at < now() ${venueId ? 'AND venue_id = $1' : ''} ORDER BY id LIMIT ${EXPIRE_BATCH}`, venueId ? [venueId] : [])).rows.map((r) => r.id as string);
  await expireBookings(c, ids);
  return ids.length;
}
/** Background sweep so abandoned split bookings are refunded even if nobody opens the app again. */
export async function sweepLapsed() {
  let total = 0;
  for (let i = 0; i < 40; i++) { // each round is its own short transaction
    const n = await tx((c) => expireLapsed(c));
    total += n;
    if (n < EXPIRE_BATCH) break;
  }
  return total;
}

export async function createBooking(hostId: string, i: CreateBookingInput) {
  await requireVerifiedEmail(hostId);
  if (!isValidDate(i.date)) throw badRequest('date must be YYYY-MM-DD');
  const people = i.paymentOption === 'SPLIT' ? (i.people ?? 0) : 1; // ADVANCE is always one payer: the captain
  if (i.paymentOption === 'SPLIT' && (people < 2 || people > 30)) throw badRequest('Split payments need 2 to 30 people');

  const id = await tx(async (c) => {
    // Free up this venue's lapsed holds first so they never block real customers.
    await expireLapsed(c, i.venueId);

    // Anti-hoarding: unpaid holds block a slot for everybody else, so one account may keep only a few at a time.
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [hostId]); // serialises a burst of parallel requests from one user
    const open = (await c.query(`SELECT COUNT(*)::int AS n FROM bookings WHERE host_id = $1 AND status = 'PENDING_PAYMENT' AND expires_at > now()`, [hostId])).rows[0].n;
    if (open >= MAX_OPEN_HOLDS) throw tooMany(`You already have ${MAX_OPEN_HOLDS} bookings waiting for payment. Pay for them or cancel one first.`, 'TOO_MANY_HOLDS');

    const v = await c.query(`SELECT id, name, price_paise, open_hour, close_hour, status, upi_id, women_hours FROM venues WHERE id = $1`, [i.venueId]);
    const venue = v.rows[0];
    if (!venue || venue.status !== 'APPROVED') throw notFound('Venue not found');
    if (i.startHour < venue.open_hour || i.startHour + i.hours > venue.close_hour) {
      throw badRequest(`This venue is open ${venue.open_hour}:00 to ${venue.close_hour}:00`);
    }
    if (i.paymentOption === 'ADVANCE' && !venue.upi_id) throw new AppError(400, 'ADVANCE_NOT_AVAILABLE', 'This venue does not take half-payment bookings yet. Choose another payment option.');
    if (Array.from({ length: i.hours }, (_, k) => i.startHour + k).some((hr) => venue.women_hours.includes(hr))) {
      const g = (await c.query(`SELECT gender FROM profiles WHERE user_id = $1`, [hostId])).rows[0]?.gender;
      if (g !== 'FEMALE') throw new AppError(403, 'WOMEN_ONLY', 'This is a women-only slot. Set Gender to Female on your profile to book it');
    }
    let sportId: number | null = null;
    if (i.sport) {
      const s = await c.query(`SELECT s.id FROM sports s JOIN venue_sports vs ON vs.sport_id = s.id WHERE s.slug = $1 AND vs.venue_id = $2`, [i.sport.toLowerCase(), i.venueId]);
      if (!s.rowCount) throw badRequest('This venue does not offer that sport');
      sportId = s.rows[0].id;
    }
    const starts = istInstant(i.date, i.startHour), ends = new Date(starts.getTime() + i.hours * 3600_000);
    if (starts.getTime() <= Date.now()) throw badRequest('That time has already passed');
    if (starts.getTime() > Date.now() + 60 * 86400_000) throw badRequest('You can book up to 60 days ahead');

    // Price each hour (off-peak hours are 20% cheaper), then apply an optional coupon.
    let list = 0, base = 0, allOff = true;
    for (let k = 0; k < i.hours; k++) {
      list += venue.price_paise;
      const hp = hourPrice(venue.price_paise, i.date, i.startHour + k, flashApplies(istInstant(i.date, i.startHour + k).getTime(), Date.now()));
      base += hp.pricePaise; if (!hp.offPeak) allOff = false;
    }
    // FieldIn-funded rewards (Sudoku %, coupon) share one room: never below 65% of list price, and never past this month's budget.
    const spent = (await c.query(`SELECT COALESCE(SUM(puzzle_paise + coupon_paise), 0)::bigint AS s FROM bookings WHERE status IN ('PENDING_PAYMENT','CONFIRMED','COMPLETED') AND created_at >= (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`)).rows[0].s;
    const room = Math.min(promoRoomPaise(list, base), Math.max(0, env.PROMO_BUDGET_PAISE - Number(spent)));
    const puzzlePct = await puzzleDiscountFor(c, hostId);
    const puzzlePaise = Math.min(Math.round((base * puzzlePct) / 100), room);
    const afterPuzzle = base - puzzlePaise;
    let couponId: string | null = null, couponPaise = 0;
    if (i.couponCode) {
      const cp = (await c.query(`SELECT id, item_id FROM coupons WHERE code = $1 AND user_id = $2 AND used_at IS NULL FOR UPDATE`, [i.couponCode.toUpperCase(), hostId])).rows[0];
      if (!cp) throw badRequest('That coupon is not available');
      couponPaise = Math.min(couponValue(cp.item_id, afterPuzzle, allOff), room - puzzlePaise);
      if (couponPaise <= 0) throw badRequest(cp.item_id === 'free400' && !allOff ? 'This coupon only works when every selected hour is off-peak' : 'This slot is already at its maximum discount. Your coupon is kept for another booking');
      couponId = cp.id;
    }
    // Store credit (from cancelled bookings) pays first. The user's row is already locked above, so the balance cannot change under us.
    // Venue credit (an advance the player already paid to THIS venue and kept after a cancel) is used first, then general FieldIn credit.
    const afterCoupon = afterPuzzle - couponPaise;
    const venueCreditPaise = Math.min(await venueCreditBalance(c, hostId, i.venueId), afterCoupon);
    const creditPaise = Math.min(await creditBalance(c, hostId), afterCoupon - venueCreditPaise);
    const total = afterCoupon - venueCreditPaise - creditPaise;
    const offpeakPaise = list - base;
    // Half payment: the advance is half of the price the player faces (after discounts), less whatever credit already covers.
    const advancePaise = i.paymentOption === 'ADVANCE' ? Math.min(total, Math.max(0, Math.ceil(afterCoupon / 2) - venueCreditPaise - creditPaise)) : 0;
    const dueAtVenue = i.paymentOption === 'ADVANCE' ? total - advancePaise : 0;
    const holdMin = i.paymentOption === 'SPLIT' ? env.SPLIT_HOLD_MIN : i.paymentOption === 'ADVANCE' ? env.ADVANCE_HOLD_MIN : env.BOOKING_HOLD_MIN;

    let bookingId: string;
    try {
      const b = await c.query(
        `INSERT INTO bookings (venue_id, sport_id, host_id, starts_at, ends_at, payment_option, base_paise, offpeak_paise, coupon_id, coupon_paise, total_paise, expires_at, note, puzzle_pct, puzzle_paise, credit_paise, venue_credit_paise, due_at_venue_paise)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now() + ($12 || ' minutes')::interval, $13, $14, $15, $16, $17, $18) RETURNING id`,
        [i.venueId, sportId, hostId, starts, ends, i.paymentOption, list, offpeakPaise, couponId, couponPaise, total, String(holdMin), i.note ?? null, puzzlePct, puzzlePaise, creditPaise, venueCreditPaise, dueAtVenue]);
      if (couponId) await c.query(`UPDATE coupons SET used_at = now() WHERE id = $1`, [couponId]);
      bookingId = b.rows[0].id;
      await spendCredit(c, hostId, creditPaise, 'Used on a booking', bookingId);
      await spendVenueCredit(c, hostId, i.venueId, venueCreditPaise, 'Used on a booking at this venue', bookingId);
    } catch (e: any) {
      if (e.code === '23P01') throw conflict('Sorry, that slot was just taken. Please pick another time.', 'SLOT_TAKEN');
      throw e;
    }
    const amounts = i.paymentOption === 'ADVANCE' ? [advancePaise] : splitAmount(total, people);
    for (let n = 0; n < amounts.length; n++) {
      await c.query(`INSERT INTO booking_shares (booking_id, seq, amount_paise, token) VALUES ($1,$2,$3,$4)`,
        [bookingId, n + 1, amounts[n], crypto.randomBytes(12).toString('hex')]);
    }
    await c.query(`INSERT INTO booking_participants (booking_id, user_id, is_host) VALUES ($1,$2,true)`, [bookingId, hostId]);
    // Credit already covers the whole advance: nothing to pay online, the slot is confirmed straight away.
    if (i.paymentOption === 'ADVANCE' && advancePaise === 0) {
      const bk = (await c.query(`SELECT * FROM bookings WHERE id = $1 FOR UPDATE`, [bookingId])).rows[0];
      const sh = (await c.query(`SELECT * FROM booking_shares WHERE booking_id = $1 AND seq = 1 FOR UPDATE`, [bookingId])).rows[0];
      await settleAdvance(c, bk, sh, 'free_credit_' + bookingId.slice(0, 8));
    }
    return bookingId;
  });
  return getBooking(id, hostId, 'PLAYER');
}

/**
 * Loads many bookings with THREE queries total (bookings, participants, shares) instead of 3 per booking.
 * A player with 100 bookings used to cost ~300 queries per page view.
 */
async function loadMany(ids: string[]) {
  if (!ids.length) return [];
  const [b, part, sh] = await Promise.all([
    pool.query(
      `SELECT b.*, v.name AS venue_name, v.area, v.city, v.owner_id, v.upi_id, s.slug AS sport, s.name AS sport_name, u.full_name AS host_name
       FROM bookings b JOIN venues v ON v.id = b.venue_id JOIN users u ON u.id = b.host_id
       LEFT JOIN sports s ON s.id = b.sport_id WHERE b.id = ANY($1::uuid[])`, [ids]),
    pool.query(
      `SELECT bp.booking_id, bp.user_id, bp.is_host, bp.position, u.full_name FROM booking_participants bp JOIN users u ON u.id = bp.user_id
       WHERE bp.booking_id = ANY($1::uuid[]) ORDER BY bp.is_host DESC, bp.joined_at`, [ids]),
    pool.query(`SELECT booking_id, id, seq, amount_paise, token, status, user_id, paid_at FROM booking_shares WHERE booking_id = ANY($1::uuid[]) ORDER BY seq`, [ids]),
  ]);
  const partBy = new Map<string, any[]>(), shBy = new Map<string, any[]>();
  for (const p of part.rows) (partBy.get(p.booking_id) ?? partBy.set(p.booking_id, []).get(p.booking_id)!).push(p);
  for (const x of sh.rows) (shBy.get(x.booking_id) ?? shBy.set(x.booking_id, []).get(x.booking_id)!).push(x);
  return b.rows.map((row) => ({ b: row, part: partBy.get(row.id) ?? [], sh: shBy.get(row.id) ?? [] }));
}

/** Builds the API view of one booking, or null when this user may not see it. */
function present({ b, part, sh }: { b: any; part: any[]; sh: any[] }, userId: string, role: string) {
  const isHost = b.host_id === userId;
  const allowed = isHost || role === 'ADMIN' || b.owner_id === userId || part.some((p) => p.user_id === userId);
  if (!allowed) return null;
  const when = new Date(b.starts_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const shares = sh.map((x) => ({
    seq: x.seq, amountPaise: x.amount_paise, status: x.status, paidAt: x.paid_at, paidByMe: x.user_id === userId,
    ...(isHost ? {
      token: x.token, payPath: `/pay/${x.token}`,
      whatsappUrl: whatsappLink(`Join my game at ${b.venue_name} on ${when}. Your share is ${formatINR(x.amount_paise)}. Pay here: ${env.PUBLIC_URL}/pay/${x.token}`),
    } : {}),
  }));
  const paid = sh.filter((x) => x.status === 'PAID').reduce((a, x) => a + x.amount_paise, 0);
  return {
    id: b.id, venueId: b.venue_id, venueName: b.venue_name, area: b.area, city: b.city, sport: b.sport, sportName: b.sport_name,
    hostId: b.host_id, hostName: b.host_name, startsAt: b.starts_at, endsAt: b.ends_at, status: b.status,
    paymentOption: b.payment_option, basePaise: b.base_paise, offPeakSavingPaise: b.offpeak_paise, couponPaise: b.coupon_paise, puzzlePct: b.puzzle_pct, puzzleDiscountPaise: b.puzzle_paise, creditPaise: b.credit_paise, venueCreditPaise: b.venue_credit_paise, dueAtVenuePaise: b.due_at_venue_paise, totalPaise: b.total_paise,
    paidPaise: paid, expiresAt: b.expires_at, note: b.note, shares,
    // What cancelling would return right now, so the person sees it BEFORE confirming (host only).
    cancelInfo: isHost && ['PENDING_PAYMENT', 'CONFIRMED'].includes(b.status) ? (() => { const pct = refundPercent(new Date(b.starts_at)); const adv = b.payment_option === 'ADVANCE'; return { refundPercent: pct, returnPaise: pct === 100 ? paid + b.credit_paise + b.venue_credit_paise : paid, mode: adv || pct !== 100 ? 'CREDIT_ONLY' : env.CANCEL_REFUND_MODE, returnsAs: adv || pct !== 100 ? 'VENUE_CREDIT' : 'CREDIT' }; })() : undefined,
    // Half payment: what to pay now (to the venue's UPI), and what is left to pay at the venue.
    advance: b.payment_option === 'ADVANCE' ? { amountPaise: sh[0]?.amount_paise ?? 0, status: sh[0]?.status, dueAtVenuePaise: b.due_at_venue_paise, claimed: !!b.advance_claimed_at, ...(isHost ? { utr: b.advance_utr } : {}) } : undefined,
    participants: part.map((p) => ({ userId: p.user_id, name: p.full_name, isHost: p.is_host, position: p.position })),
    whatsappUrl: whatsappLink(`I booked ${b.venue_name} on ${when}. Come play! ${env.PUBLIC_URL}`),
  };
}

export async function getBooking(id: string, userId: string, role: string) {
  const [row] = await loadMany([id]);
  if (!row) throw notFound('Booking not found');
  const out = present(row, userId, role);
  if (!out) throw notFound('Booking not found');
  return out;
}

export async function myBookings(userId: string) {
  const r = await pool.query(
    `SELECT b.id FROM bookings b JOIN booking_participants bp ON bp.booking_id = b.id
     WHERE bp.user_id = $1 AND b.status NOT IN ('EXPIRED','BLOCKED') ORDER BY b.starts_at DESC LIMIT 100`, [userId]);
  const rows = await loadMany(r.rows.map((x) => x.id));
  const order = new Map(r.rows.map((x, i) => [x.id as string, i]));
  return rows.map((x) => present(x, userId, 'PLAYER')).filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

/** Public, token-based view so a friend can see what they're paying for before logging in. */
export async function shareByToken(token: string) {
  const r = await pool.query(
    `SELECT s.seq, s.amount_paise, s.status, b.id AS booking_id, b.status AS booking_status, b.starts_at, b.ends_at, b.expires_at,
            v.name AS venue_name, v.area, u.full_name AS host_name
     FROM booking_shares s JOIN bookings b ON b.id = s.booking_id JOIN venues v ON v.id = b.venue_id JOIN users u ON u.id = b.host_id
     WHERE s.token = $1`, [token]);
  const x = r.rows[0];
  if (!x) throw notFound('This payment link is not valid');
  const expired = x.booking_status === 'EXPIRED' || (x.booking_status === 'PENDING_PAYMENT' && new Date(x.expires_at) < new Date());
  return { venueName: x.venue_name, area: x.area, hostName: x.host_name, startsAt: x.starts_at, endsAt: x.ends_at,
    amountPaise: x.amount_paise, shareStatus: x.status, bookingStatus: expired ? 'EXPIRED' : x.booking_status, expiresAt: x.expires_at };
}

/** 10 coins per booked hour, credited once when the booking is fully paid. */
async function awardBookingCoins(c: PoolClient, b: any) {
  const hrs = Math.round((new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime()) / 3600_000);
  if (await credit(c, b.host_id, hrs * COINS.PER_BOOKED_HOUR, 'BOOKING', `Booked ${hrs} hour${hrs > 1 ? 's' : ''}`, b.id)) {
    await c.query(`UPDATE bookings SET coins_awarded = true WHERE id = $1`, [b.id]);
  }
}

/** Step 1 of a card/UPI payment: the server creates a gateway order for exactly this share and this payer. */
export async function createPaymentOrder(userId: string, token: string) {
  const provider = getProvider();
  const s = (await pool.query(
    `SELECT s.id, s.seq, s.amount_paise, s.status, b.status AS bstatus, b.payment_option AS popt, b.expires_at, b.host_id
     FROM booking_shares s JOIN bookings b ON b.id = s.booking_id WHERE s.token = $1`, [token])).rows[0];
  if (!s) throw notFound('This payment link is not valid');
  if (s.status === 'PAID') throw conflict('This share has already been paid', 'ALREADY_PAID');
  if (s.popt === 'ADVANCE') throw conflict('Half-payment bookings are paid to the venue by UPI and confirmed by the venue.', 'ADVANCE_VIA_VENUE');
  if (s.bstatus !== 'PENDING_PAYMENT' || new Date(s.expires_at) < new Date()) throw new AppError(410, 'BOOKING_EXPIRED', 'This booking hold has expired. Please book the slot again.');
  if (s.seq === 1 && s.host_id !== userId) throw forbidden('This is the captain\'s share');
  if (!provider.createOrder || s.amount_paise === 0) return { provider: provider.name, free: s.amount_paise === 0 };
  const prior = (await pool.query(`SELECT order_id FROM payment_orders WHERE share_id = $1 AND user_id = $2 AND amount_paise = $3 ORDER BY created_at DESC LIMIT 1`, [s.id, userId, s.amount_paise])).rows[0];
  const orderId = prior?.order_id ?? (await provider.createOrder({ amountPaise: s.amount_paise, receipt: s.id })).orderId;
  if (!prior) await pool.query(`INSERT INTO payment_orders (order_id, share_id, user_id, amount_paise) VALUES ($1,$2,$3,$4)`, [orderId, s.id, userId, s.amount_paise]);
  return { provider: provider.name, orderId, keyId: env.RAZORPAY_KEY_ID, amountPaise: s.amount_paise, currency: 'INR' };
}

/** Webhook safety net: money was captured but the browser never reported back (tab closed). Settle it, or refund it if the hold expired. */
export async function settleFromWebhook(orderId: string, paymentId: string, amountPaise: number): Promise<string> {
  const o = (await pool.query(`SELECT o.user_id, o.amount_paise, s.token, s.status AS share_status FROM payment_orders o JOIN booking_shares s ON s.id = o.share_id WHERE o.order_id = $1`, [orderId])).rows[0];
  if (!o) return 'unknown_order';
  if (o.amount_paise !== amountPaise) { logger.error({ orderId, paymentId, amountPaise }, 'webhook amount does not match order'); return 'amount_mismatch'; }
  if (o.share_status === 'PAID') return 'already_paid'; // the browser callback got there first, or Razorpay retried the webhook
  try {
    await payShare(o.user_id, o.token, `rzp_${paymentId}`, { orderId, paymentId, webhookVerified: true });
    return 'settled';
  } catch (e: any) {
    if (e?.code === 'ALREADY_PAID') return 'already_paid';
    if (e?.code === 'BOOKING_EXPIRED' || e?.code === 'BOOKING_NOT_PAYABLE') {
      await getProvider().refund({ providerRef: paymentId, amountPaise });
      logger.warn({ orderId, paymentId }, 'payment arrived after the hold expired; refunded');
      return 'refunded_late';
    }
    throw e;
  }
}

export async function payShare(userId: string, token: string, idempotencyKey?: string, proof?: PaymentProof) {
  const out = await tx(async (c) => {
    const ref = await c.query(`SELECT b.id FROM booking_shares s JOIN bookings b ON b.id = s.booking_id WHERE s.token = $1`, [token]);
    if (!ref.rowCount) throw notFound('This payment link is not valid');
    // Lock order is always booking -> share, so concurrent payers queue up instead of deadlocking.
    const b = (await c.query(`SELECT * FROM bookings WHERE id = $1 FOR UPDATE`, [ref.rows[0].id])).rows[0];
    const s = (await c.query(`SELECT * FROM booking_shares WHERE token = $1 FOR UPDATE`, [token])).rows[0];

    if (idempotencyKey) {
      const prior = await c.query(`SELECT 1 FROM payments WHERE user_id = $1 AND idempotency_key = $2`, [userId, idempotencyKey]);
      if (prior.rowCount) return { bookingId: b.id, replay: true };
    }
    if (s.status === 'PAID') {
      if (s.user_id === userId) return { bookingId: b.id, replay: true };
      throw conflict('This share has already been paid', 'ALREADY_PAID');
    }
    if (b.status === 'PENDING_PAYMENT' && new Date(b.expires_at) < new Date()) {
      await expireBookings(c, [b.id]);
      return { bookingId: b.id, expired: true };
    }
    if (b.status !== 'PENDING_PAYMENT') throw conflict(`This booking is ${b.status.toLowerCase().replace('_', ' ')}`, 'BOOKING_NOT_PAYABLE');
    if (b.payment_option === 'ADVANCE') throw conflict('Half-payment bookings are paid to the venue by UPI and confirmed by the venue.', 'ADVANCE_VIA_VENUE');
    if (s.seq === 1 && b.host_id !== userId) throw forbidden('This is the captain\'s share');
    const dup = await c.query(`SELECT 1 FROM booking_shares WHERE booking_id = $1 AND user_id = $2 AND status = 'PAID'`, [b.id, userId]);
    if (dup.rowCount) throw conflict('You have already paid your share of this booking', 'ALREADY_PAID');

    const provider = getProvider();
    if (provider.name === 'razorpay' && s.amount_paise > 0) {
      // The proof must belong to an order we created for THIS share, THIS payer and THIS amount.
      const o = proof ? (await c.query(`SELECT amount_paise FROM payment_orders WHERE order_id = $1 AND share_id = $2 AND user_id = $3`, [proof.orderId, s.id, userId])).rows[0] : null;
      if (!o || o.amount_paise !== s.amount_paise) throw new AppError(400, 'PAYMENT_ORDER_MISMATCH', 'This payment does not match your share');
    }
    const charge = await provider.charge({ amountPaise: s.amount_paise, reference: s.id, payerId: userId, proof });
    await c.query(
      `INSERT INTO payments (share_id, booking_id, user_id, provider, provider_ref, amount_paise, idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`, [s.id, b.id, userId, provider.name, charge.providerRef, s.amount_paise, idempotencyKey ?? null]);
    await c.query(`UPDATE booking_shares SET status = 'PAID', user_id = $2, paid_at = now() WHERE id = $1`, [s.id, userId]);
    await c.query(`INSERT INTO booking_participants (booking_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [b.id, userId]);

    const left = await c.query(`SELECT COUNT(*)::int AS n FROM booking_shares WHERE booking_id = $1 AND status <> 'PAID'`, [b.id]);
    let confirmed = false;
    if (left.rows[0].n === 0) {
      await c.query(`UPDATE bookings SET status = 'CONFIRMED', expires_at = NULL WHERE id = $1`, [b.id]);
      confirmed = true;
      await awardBookingCoins(c, b);
      const parts = await c.query(`SELECT user_id FROM booking_participants WHERE booking_id = $1`, [b.id]);
      for (const p of parts.rows) await notify(c, p.user_id, 'BOOKING_CONFIRMED', 'Booking confirmed', 'Everyone has paid. See you on the field!', { bookingId: b.id });
      await notifyOwnerBooked(c, b.id);
    } else if (userId !== b.host_id) {
      await notify(c, b.host_id, 'SHARE_PAID', 'A friend paid their share', `${left.rows[0].n} share(s) still pending.`, { bookingId: b.id });
    }
    return { bookingId: b.id, confirmed };
  });
  if ((out as any).expired) throw new AppError(410, 'BOOKING_EXPIRED', 'This booking hold has expired. Please book the slot again.');
  return getBooking(out.bookingId, userId, 'PLAYER');
}

/**
 * Cancelling 6+ hours ahead returns the money. By default it becomes FieldIn credit for each person who paid (used automatically on their next
 * booking). With CANCEL_REFUND_MODE=CHOICE the host may ask for a refund to the original payment method instead.
 * Credit the booking itself used is always handed back as credit.
 */
export async function cancelBooking(userId: string, role: string, id: string, refundTo: 'CREDIT' | 'BANK' = 'CREDIT', rained = false) {
  const toCredit = env.CANCEL_REFUND_MODE === 'CREDIT_ONLY' || refundTo !== 'BANK';
  await tx(async (c) => {
    const b = (await c.query(`SELECT * FROM bookings WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!b) throw notFound('Booking not found');
    const isAdvance = b.payment_option === 'ADVANCE';
    if (b.host_id !== userId && role !== 'ADMIN') throw forbidden('Only the host can cancel');
    if (!['PENDING_PAYMENT', 'CONFIRMED'].includes(b.status)) throw conflict('This booking cannot be cancelled', 'NOT_CANCELLABLE');
    if (new Date(b.starts_at) <= new Date()) throw conflict('This game has already started', 'NOT_CANCELLABLE');
    const pct = rained ? 100 : refundPercent(new Date(b.starts_at)); // rained is set only by the weather-checked route
    const paid = await c.query(`SELECT s.id, s.amount_paise, s.user_id, p.provider_ref FROM booking_shares s JOIN payments p ON p.share_id = s.id AND p.kind = 'CHARGE' WHERE s.booking_id = $1 AND s.status = 'PAID'`, [id]);
    const provider = getProvider();
    for (const s of paid.rows) {
      if (pct === 100) {
        // Either way the money is accounted for as a REFUND row; provider 'credit' marks money kept as FieldIn credit (nothing sent to a bank).
        // A half-payment advance went straight to the venue's UPI, so FieldIn cannot refund it: it stays with the venue as credit for this player.
        if (isAdvance) {
          await c.query(`INSERT INTO payments (share_id, booking_id, user_id, provider, provider_ref, amount_paise, kind) VALUES ($1,$2,$3,'venue_credit',$4,$5,'REFUND')`, [s.id, id, s.user_id, 'vcredit_' + s.id, s.amount_paise]);
          await addVenueCredit(c, s.user_id, b.venue_id, s.amount_paise, 'ADVANCE_KEPT', 'Advance kept with the venue after a cancel', s.id);
          await c.query(`UPDATE booking_shares SET status = 'REFUNDED' WHERE id = $1`, [s.id]);
          continue;
        }
        const rf = toCredit ? { providerRef: 'credit_' + s.id } : await provider.refund({ providerRef: s.provider_ref, amountPaise: s.amount_paise });
        await c.query(`INSERT INTO payments (share_id, booking_id, user_id, provider, provider_ref, amount_paise, kind) VALUES ($1,$2,$3,$4,$5,$6,'REFUND')`,
          [s.id, id, s.user_id, toCredit ? 'credit' : provider.name, rf.providerRef, s.amount_paise]);
        if (toCredit) await addCredit(c, s.user_id, s.amount_paise, 'CANCEL_REFUND', 'Refund from a cancelled booking', s.id);
        await c.query(`UPDATE booking_shares SET status = 'REFUNDED' WHERE id = $1`, [s.id]);
      } else if (s.amount_paise > 0) {
        // Late cancel (under 6 hours): no refund, but the money is not lost. It stays as credit at THIS venue only,
        // so the owner is not out of pocket and the player is not out of pocket either.
        await c.query(`INSERT INTO payments (share_id, booking_id, user_id, provider, provider_ref, amount_paise, kind) VALUES ($1,$2,$3,'venue_credit',$4,$5,'REFUND')`, [s.id, id, s.user_id, 'vcredit_' + s.id, s.amount_paise]);
        await addVenueCredit(c, s.user_id, b.venue_id, s.amount_paise, 'ADVANCE_KEPT', 'Late cancel: kept as credit at this venue', s.id);
        await c.query(`UPDATE booking_shares SET status = 'REFUNDED' WHERE id = $1`, [s.id]);
      }
    }
    await c.query(`UPDATE booking_shares SET status = 'VOID' WHERE booking_id = $1 AND status = 'PENDING'`, [id]);
    await c.query(`UPDATE bookings SET status = 'CANCELLED', cancelled_at = now(), expires_at = NULL WHERE id = $1`, [id]);
    if (b.coupon_id) await c.query(`UPDATE coupons SET used_at = NULL WHERE id = $1`, [b.coupon_id]);
    if (pct === 100) await addCredit(c, b.host_id, b.credit_paise, 'USE_RETURN', 'Credit returned: booking cancelled', b.id);
    if (pct === 100) await addVenueCredit(c, b.host_id, b.venue_id, b.venue_credit_paise, 'USE_RETURN', 'Venue credit returned: booking cancelled', b.id);
    if (b.coins_awarded) {
      const hrs = Math.round((new Date(b.ends_at).getTime() - new Date(b.starts_at).getTime()) / 3600_000);
      await credit(c, b.host_id, -hrs * COINS.PER_BOOKED_HOUR, 'REVERSAL', 'Booking cancelled', b.id);
    }
    if (b.status === 'CONFIRMED') await notifyOwner(c, id, 'OWNER_BOOKING_CANCELLED', 'Booking cancelled', 'is free again');
    const parts = await c.query(`SELECT user_id FROM booking_participants WHERE booking_id = $1 AND user_id <> $2`, [id, b.host_id]);
    for (const p of parts.rows) await notify(c, p.user_id, 'BOOKING_CANCELLED', 'Game cancelled', pct === 100 ? (toCredit ? 'Your payment is now FieldIn credit and will be used on your next booking.' : 'Your payment will be refunded.') : 'The host cancelled this game.', { bookingId: id });
  });
  return getBooking(id, userId, role);
}

// ---------- half payment: advance to the venue's UPI, balance at the venue ----------

/** Tells the venue owner a slot was just taken online, so the register on their dashboard never goes stale. */
async function notifyOwnerBooked(c: PoolClient, bookingId: string) { await notifyOwner(c, bookingId, 'OWNER_NEW_BOOKING', 'New online booking', 'is now booked. It is on your dashboard.'); }
async function notifyOwner(c: PoolClient, bookingId: string, type: string, title: string, tail: string) {
  const r = (await c.query(
    `SELECT v.owner_id, v.name, b.starts_at FROM bookings b JOIN venues v ON v.id = b.venue_id WHERE b.id = $1`, [bookingId])).rows[0];
  if (!r) return;
  const when = new Date(r.starts_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  await notify(c, r.owner_id, type, title, `${r.name}: ${when} ${tail}`, { bookingId });
}

/** Marks the advance as received and confirms the booking. Caller holds the booking and share row locks. */
async function settleAdvance(c: PoolClient, b: any, share: any, ref: string) {
  await c.query(`INSERT INTO payments (share_id, booking_id, user_id, provider, provider_ref, amount_paise) VALUES ($1,$2,$3,'venue_upi',$4,$5)`, [share.id, b.id, b.host_id, ref.slice(0, 80), share.amount_paise]);
  await c.query(`UPDATE booking_shares SET status = 'PAID', user_id = $2, paid_at = now() WHERE id = $1`, [share.id, b.host_id]);
  await c.query(`UPDATE bookings SET status = 'CONFIRMED', expires_at = NULL WHERE id = $1`, [b.id]);
  await awardBookingCoins(c, b);
  const due = b.due_at_venue_paise;
  await notifyOwnerBooked(c, b.id);
  await notify(c, b.host_id, 'BOOKING_CONFIRMED', 'Booking confirmed', due > 0 ? `Your slot is confirmed. Pay ${formatINR(due)} at the venue.` : 'Your slot is confirmed. See you on the field!', { bookingId: b.id });
}

const UTR = /^[A-Za-z0-9]{8,22}$/;

/** What the captain needs to pay the advance: UPI deep link, QR picture and a WhatsApp message to the owner. */
export async function advancePayInfo(userId: string, bookingId: string) {
  const r = (await pool.query(
    `SELECT b.id, b.host_id, b.status, b.payment_option, b.starts_at, b.due_at_venue_paise, v.name AS venue_name, v.upi_id, ou.mobile AS owner_mobile, s.amount_paise
     FROM bookings b JOIN venues v ON v.id = b.venue_id JOIN users ou ON ou.id = v.owner_id JOIN booking_shares s ON s.booking_id = b.id AND s.seq = 1
     WHERE b.id = $1`, [bookingId])).rows[0];
  if (!r || r.host_id !== userId) throw notFound('Booking not found');
  if (r.payment_option !== 'ADVANCE') throw badRequest('This is not a half-payment booking');
  if (r.status !== 'PENDING_PAYMENT') throw conflict('This booking is not waiting for an advance', 'NOT_PAYABLE');
  const rupees = (r.amount_paise / 100).toFixed(2);
  const upiUrl = `upi://pay?pa=${encodeURIComponent(r.upi_id)}&pn=${encodeURIComponent(String(r.venue_name).slice(0, 40))}&am=${rupees}&cu=INR&tn=${encodeURIComponent('FieldIn ' + r.id.slice(0, 8))}`;
  const svg = await QRCode.toString(upiUrl, { type: 'svg', margin: 1, width: 240, errorCorrectionLevel: 'M' });
  const when = new Date(r.starts_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  return {
    amountPaise: r.amount_paise, dueAtVenuePaise: r.due_at_venue_paise, upiId: r.upi_id, payeeName: r.venue_name, upiUrl,
    qrDataUrl: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
    ownerWhatsappUrl: `https://wa.me/91${r.owner_mobile}?text=${encodeURIComponent(`Hi, I paid ${formatINR(r.amount_paise)} advance for ${r.venue_name} on ${when} (FieldIn booking ${r.id.slice(0, 8)}). Please confirm.`)}`,
  };
}

/** The captain says "I paid" and types the UPI reference. This does NOT confirm anything: the owner checks their bank and confirms. */
export async function claimAdvance(userId: string, bookingId: string, utrRaw: string) {
  const utr = (utrRaw ?? '').trim();
  if (!UTR.test(utr)) throw new AppError(400, 'BAD_UTR', 'Type the UPI reference number from your payment app (8 to 22 letters or digits).');
  await tx(async (c) => {
    const b = (await c.query(`SELECT b.*, v.owner_id, v.name AS venue_name FROM bookings b JOIN venues v ON v.id = b.venue_id WHERE b.id = $1 FOR UPDATE OF b`, [bookingId])).rows[0];
    if (!b || b.host_id !== userId) throw notFound('Booking not found');
    if (b.payment_option !== 'ADVANCE') throw badRequest('This is not a half-payment booking');
    if (b.status !== 'PENDING_PAYMENT') throw conflict('This booking is not waiting for an advance', 'NOT_PAYABLE');
    try {
      // Give the owner time to check their bank: the hold is stretched (never past the start time, at most 3 hours from now).
      await c.query(`UPDATE bookings SET advance_utr = $2, advance_claimed_at = now(), expires_at = GREATEST(expires_at, LEAST(starts_at, now() + interval '3 hours')) WHERE id = $1`, [bookingId, utr]);
    } catch (e: any) {
      if (e.code === '23505') throw conflict('That reference number was already used for another booking.', 'UTR_USED');
      throw e;
    }
    const first = !b.advance_claimed_at;
    await notify(c, b.owner_id, 'ADVANCE_CLAIMED', 'Advance payment to check', `A player says they paid the advance for ${b.venue_name}. Check your UPI app, then confirm in FieldIn.`, { bookingId });
    return first;
  });
  return getBooking(bookingId, userId, 'PLAYER');
}

async function ownerBooking(c: PoolClient, ownerId: string, role: string, bookingId: string) {
  const b = (await c.query(`SELECT b.*, v.owner_id, v.name AS venue_name FROM bookings b JOIN venues v ON v.id = b.venue_id WHERE b.id = $1 FOR UPDATE OF b`, [bookingId])).rows[0];
  if (!b || (b.owner_id !== ownerId && role !== 'ADMIN')) throw notFound('Booking not found');
  if (b.payment_option !== 'ADVANCE') throw badRequest('This is not a half-payment booking');
  return b;
}

/** The venue owner saw the money arrive in their UPI app: the booking is confirmed. Safe to repeat. */
export async function confirmAdvance(ownerId: string, role: string, bookingId: string) {
  await tx(async (c) => {
    const b = await ownerBooking(c, ownerId, role, bookingId);
    if (b.status === 'CONFIRMED' || b.status === 'COMPLETED') return;
    if (b.status !== 'PENDING_PAYMENT') throw conflict(`This booking is ${b.status.toLowerCase().replace('_', ' ')}. If the player already paid, return their money directly.`, 'BOOKING_NOT_PAYABLE');
    const share = (await c.query(`SELECT * FROM booking_shares WHERE booking_id = $1 AND seq = 1 FOR UPDATE`, [bookingId])).rows[0];
    if (share.status !== 'PENDING') throw conflict('This advance is already settled', 'ALREADY_PAID');
    await settleAdvance(c, b, share, 'upi_' + (b.advance_utr ?? 'owner_confirmed_' + crypto.randomBytes(4).toString('hex')));
  });
  return getBooking(bookingId, ownerId, role);
}

/** The owner did not receive the money: the hold is released and every discount or credit the booking used goes back. */
export async function rejectAdvance(ownerId: string, role: string, bookingId: string) {
  await tx(async (c) => {
    const b = await ownerBooking(c, ownerId, role, bookingId);
    if (b.status !== 'PENDING_PAYMENT') throw conflict('This booking is no longer waiting for an advance', 'BOOKING_NOT_PAYABLE');
    await c.query(`UPDATE booking_shares SET status = 'VOID' WHERE booking_id = $1 AND status = 'PENDING'`, [bookingId]);
    await c.query(`UPDATE bookings SET status = 'CANCELLED', cancelled_at = now(), expires_at = NULL, advance_utr = NULL WHERE id = $1`, [bookingId]);
    if (b.coupon_id) await c.query(`UPDATE coupons SET used_at = NULL WHERE id = $1`, [b.coupon_id]);
    await addCredit(c, b.host_id, b.credit_paise, 'USE_RETURN', 'Credit returned: advance not received', b.id);
    await addVenueCredit(c, b.host_id, b.venue_id, b.venue_credit_paise, 'USE_RETURN', 'Venue credit returned: advance not received', b.id);
    await notify(c, b.host_id, 'BOOKING_CANCELLED', 'Advance not received', `${b.venue_name} could not find your advance payment, so the slot was released. Book again and pay to the UPI ID shown.`, { bookingId });
  });
  return getBooking(bookingId, ownerId, role);
}

/** A confirmed booking whose end time has passed becomes COMPLETED (host is marked as attended). */
async function finishIfEnded(c: PoolClient, b: any) {
  if (b.status === 'COMPLETED') return;
  if (b.status !== 'CONFIRMED') throw conflict('Only confirmed bookings can be completed', 'NOT_COMPLETABLE');
  if (new Date(b.ends_at) > new Date()) throw conflict('The game has not finished yet', 'NOT_FINISHED');
  await c.query(`UPDATE bookings SET status = 'COMPLETED' WHERE id = $1`, [b.id]);
  await c.query(`INSERT INTO attendance (booking_id, user_id, status, marked_by) VALUES ($1,$2,'ATTENDED',$2) ON CONFLICT DO NOTHING`, [b.id, b.host_id]);
  await credit(c, b.host_id, COINS.PER_GAME, 'GAME', 'Played a game', b.id);
  await releaseReferral(c, b.host_id);
  await recordPlayedTx(c, b.host_id);
}

export async function completeBooking(userId: string, role: string, id: string) {
  await tx(async (c) => {
    const b = (await c.query(`SELECT * FROM bookings WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!b) throw notFound('Booking not found');
    if (b.host_id !== userId && role !== 'ADMIN') throw forbidden('Only the host can do that');
    await finishIfEnded(c, b);
  });
  return getBooking(id, userId, role);
}

/** Captain marks who showed up. No-shows lower that player's trust score automatically. */
export async function markAttendance(userId: string, role: string, id: string, marks: { userId: string; status: 'ATTENDED' | 'NO_SHOW' }[]) {
  await tx(async (c) => {
    const b = (await c.query(`SELECT * FROM bookings WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!b) throw notFound('Booking not found');
    if (b.host_id !== userId && role !== 'ADMIN') throw forbidden('Only the captain can mark attendance');
    await finishIfEnded(c, b);
    const parts = new Set((await c.query(`SELECT user_id FROM booking_participants WHERE booking_id = $1`, [id])).rows.map((x) => x.user_id));
    for (const m of marks) {
      if (!parts.has(m.userId)) throw badRequest('That player is not part of this booking');
      if (m.userId === b.host_id && m.status === 'NO_SHOW') throw badRequest('The captain cannot be marked as a no-show');
      await c.query(
        `INSERT INTO attendance (booking_id, user_id, status, marked_by) VALUES ($1,$2,$3,$4)
         ON CONFLICT (booking_id, user_id) DO UPDATE SET status = EXCLUDED.status, marked_by = EXCLUDED.marked_by, marked_at = now()`,
        [id, m.userId, m.status, userId]);
      if (m.status === 'ATTENDED') { await credit(c, m.userId, COINS.PER_GAME, 'GAME', 'Played a game', id); await releaseReferral(c, m.userId); await recordPlayedTx(c, m.userId); }
      if (m.status === 'NO_SHOW') await notify(c, m.userId, 'NO_SHOW', 'Marked as a no-show', 'Your trust score has dropped. Show up to rebuild it.', { bookingId: id });
    }
  });
  const r = await pool.query(`SELECT a.user_id, u.full_name, a.status FROM attendance a JOIN users u ON u.id = a.user_id WHERE a.booking_id = $1`, [id]);
  return { bookingId: id, attendance: r.rows.map((x) => ({ userId: x.user_id, name: x.full_name, status: x.status })) };
}

export { istDate };
