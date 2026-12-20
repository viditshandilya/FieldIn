import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, book, makeAdmin, makeVenue, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { sweepLapsed } from '../src/services/bookingService.js';

afterAll(async () => { await pool.end(); });

// Test venue price is Rs. 1000 (100000 paise) per hour; hour 16/18 is neither off-peak nor flash, so a 1-hour booking costs 100000.
const UPI = 'turfowner@okhdfc';
const wallet = async (t: string) => (await api().get('/api/rewards/wallet').set(bearer(t))).body;
async function advanceVenue() {
  const v = await makeVenue();
  const r = await api().put(`/api/owner/venues/${v.venue.id}/upi`).set(bearer(v.owner.accessToken)).send({ upiId: UPI });
  expect(r.status).toBe(200);
  return v;
}
const bookAdvance = (t: string, venueId: string, over: Record<string, unknown> = {}) => book(t, venueId, { paymentOption: 'ADVANCE', ...over });
const claim = (t: string, id: string, utr = 'UTR' + Math.random().toString(36).slice(2, 12).toUpperCase()) =>
  api().post(`/api/bookings/${id}/advance/claim`).set(bearer(t)).send({ utr });
const confirm = (t: string, id: string) => api().post(`/api/owner/bookings/${id}/advance/confirm`).set(bearer(t));

describe('half payment: advance to the venue, balance at the venue', () => {
  it('asks for exactly half now, shows the other half as due at the venue, and holds the slot', async () => {
    const { venue } = await advanceVenue(); const host = await registerUser();
    const res = await bookAdvance(host.accessToken, venue.id);
    expect(res.status).toBe(201);
    const b = res.body.booking;
    expect(b.status).toBe('PENDING_PAYMENT');
    expect(b.paymentOption).toBe('ADVANCE');
    expect(b.advance).toMatchObject({ amountPaise: 50000, dueAtVenuePaise: 50000, status: 'PENDING' });
    expect(b.totalPaise).toBe(100000);
  });

  it('refuses half payment at a venue that has not set a UPI ID', async () => {
    const { venue } = await makeVenue(); const host = await registerUser();
    const res = await bookAdvance(host.accessToken, venue.id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('ADVANCE_NOT_AVAILABLE');
  });

  it('gives the captain a UPI link and QR for the right amount and payee, and nobody else', async () => {
    const { venue } = await advanceVenue(); const host = await registerUser(); const other = await registerUser();
    const b = (await bookAdvance(host.accessToken, venue.id)).body.booking;
    const info = (await api().get(`/api/bookings/${b.id}/advance-pay`).set(bearer(host.accessToken))).body;
    expect(info.upiUrl.startsWith('upi://pay?pa=turfowner%40okhdfc')).toBe(true);
    expect(info.upiUrl).toContain('am=500.00');
    expect(info.upiUrl).toContain('cu=INR');
    expect(info.qrDataUrl.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(info.ownerWhatsappUrl.startsWith('https://wa.me/91')).toBe(true);
    expect((await api().get(`/api/bookings/${b.id}/advance-pay`).set(bearer(other.accessToken))).status).toBe(404);
  });

  it('does not show the UPI ID on the public venue page, only to the owner', async () => {
    const { venue, owner } = await advanceVenue();
    const pub = (await api().get(`/api/venues/${venue.id}`)).body.venue;
    expect(pub.advanceAvailable).toBe(true);
    expect(pub.upiId).toBeUndefined();
    expect((await api().get(`/api/venues/${venue.id}`).set(bearer(owner.accessToken))).body.venue.upiId).toBe(UPI);
  });

  it('cannot be marked paid by the player through the normal pay link (no free bookings)', async () => {
    const { venue } = await advanceVenue(); const host = await registerUser();
    const b = (await bookAdvance(host.accessToken, venue.id)).body.booking;
    const pay = await api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
    expect(pay.status).toBe(409);
    expect(pay.body.error.code).toBe('ADVANCE_VIA_VENUE');
    expect((await api().post(`/api/shares/${b.shares[0].token}/order`).set(bearer(host.accessToken))).status).toBe(409);
    const view = (await api().get(`/api/bookings/${b.id}`).set(bearer(host.accessToken))).body.booking;
    expect(view.status).toBe('PENDING_PAYMENT');
  });

  it('saying "I paid" does not confirm the booking; only the owner can', async () => {
    const { venue, owner } = await advanceVenue(); const host = await registerUser(); const stranger = await registerUser();
    const b = (await bookAdvance(host.accessToken, venue.id)).body.booking;
    const c = await claim(host.accessToken, b.id);
    expect(c.status).toBe(200);
    expect(c.body.booking.status).toBe('PENDING_PAYMENT');
    expect(c.body.booking.advance.claimed).toBe(true);
    expect((await confirm(host.accessToken, b.id)).status).toBe(403); // a player is not a venue owner
    const otherOwner = await makeVenue();
    expect((await confirm(otherOwner.owner.accessToken, b.id)).status).toBe(404); // another venue's owner cannot touch it
    expect((await claim(stranger.accessToken, b.id)).status).toBe(404);
    const ok = await confirm(owner.accessToken, b.id);
    expect(ok.status).toBe(200);
    expect(ok.body.booking.status).toBe('CONFIRMED');
    expect(ok.body.booking.shares[0].status).toBe('PAID');
    // repeating the confirmation is harmless and does not charge or pay out twice
    expect((await confirm(owner.accessToken, b.id)).status).toBe(200);
    const rows = await pool.query(`SELECT provider, amount_paise FROM payments WHERE booking_id = $1`, [b.id]);
    expect(rows.rows).toEqual([{ provider: 'venue_upi', amount_paise: 50000 }]);
  });

  it('stretches the hold when the player says they paid, so the owner has time to check', async () => {
    const { venue } = await advanceVenue(); const host = await registerUser();
    const b = (await bookAdvance(host.accessToken, venue.id)).body.booking;
    const before = new Date(b.expiresAt).getTime();
    const after = new Date((await claim(host.accessToken, b.id)).body.booking.expiresAt).getTime();
    expect(after).toBeGreaterThan(before + 60 * 60_000);
  });

  it('rejects a bad reference number and a reference reused on another booking', async () => {
    const { venue } = await advanceVenue(); const host = await registerUser();
    const b1 = (await bookAdvance(host.accessToken, venue.id, { startHour: 16 })).body.booking;
    const b2 = (await bookAdvance(host.accessToken, venue.id, { startHour: 18 })).body.booking;
    expect((await claim(host.accessToken, b1.id, 'abc')).status).toBe(400);
    expect((await claim(host.accessToken, b1.id, '412345678901')).status).toBe(200);
    const dup = await claim(host.accessToken, b2.id, '412345678901');
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('UTR_USED');
  });

  it('owner "not received" frees the slot, and gives back the coupon and credit the booking used', async () => {
    const { venue, owner } = await advanceVenue(); const host = await registerUser();
    await pool.query(`INSERT INTO credit_ledger (user_id, delta_paise, kind, reason, ref) VALUES ($1,20000,'ADMIN_GRANT','t','g1')`, [host.user.id]);
    const b = (await bookAdvance(host.accessToken, venue.id)).body.booking;
    expect(b.creditPaise).toBe(20000);
    const rej = await api().post(`/api/owner/bookings/${b.id}/advance/reject`).set(bearer(owner.accessToken));
    expect(rej.status).toBe(200);
    expect(rej.body.booking.status).toBe('CANCELLED');
    expect((await wallet(host.accessToken)).creditPaise).toBe(20000);
    // the slot is free again
    expect((await bookAdvance((await registerUser()).accessToken, venue.id)).status).toBe(201);
  });

  it('an unpaid advance lapses like any other hold and frees the slot', async () => {
    const { venue, owner } = await advanceVenue(); const host = await registerUser();
    const b = (await bookAdvance(host.accessToken, venue.id)).body.booking;
    await pool.query(`UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1`, [b.id]);
    await sweepLapsed();
    expect((await api().get(`/api/bookings/${b.id}`).set(bearer(host.accessToken))).body.booking.status).toBe('EXPIRED');
    expect((await confirm(owner.accessToken, b.id)).status).toBe(409); // too late: the owner must return the player's money directly
  });
});

describe('cancel or reschedule: the advance stays with the venue as venue credit', () => {
  async function confirmed(startHour = 16) {
    const { venue, owner } = await advanceVenue(); const host = await registerUser();
    const b = (await bookAdvance(host.accessToken, venue.id, { startHour })).body.booking;
    await claim(host.accessToken, b.id);
    await confirm(owner.accessToken, b.id);
    return { venue, owner, host, b };
  }

  it('cancelling 6+ hours ahead turns the advance into credit at THAT venue only, and nothing goes to a bank', async () => {
    const { venue, host, b } = await confirmed();
    const view = (await api().get(`/api/bookings/${b.id}`).set(bearer(host.accessToken))).body.booking;
    expect(view.cancelInfo).toMatchObject({ refundPercent: 100, returnPaise: 50000, returnsAs: 'VENUE_CREDIT' });
    const res = await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({ refundTo: 'BANK' });
    expect(res.status).toBe(200);
    const w = await wallet(host.accessToken);
    expect(w.venueCredits).toEqual([{ venueId: venue.id, venueName: venue.name, paise: 50000 }]);
    expect(w.creditPaise).toBe(0); // not usable anywhere else
    const rf = await pool.query(`SELECT provider, amount_paise FROM payments WHERE booking_id = $1 AND kind = 'REFUND'`, [b.id]);
    expect(rf.rows).toEqual([{ provider: 'venue_credit', amount_paise: 50000 }]);
  });

  it('rescheduling: the next booking at that venue uses the credit, so the player owes only the rest', async () => {
    const { venue, host, b } = await confirmed(16);
    await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({});
    // a new 1-hour slot costs 100000; credit 50000 pays the whole advance, so it confirms straight away with 50000 due at the venue
    const nb = (await bookAdvance(host.accessToken, venue.id, { startHour: 18 })).body.booking;
    expect(nb.venueCreditPaise).toBe(50000);
    expect(nb.status).toBe('CONFIRMED');
    expect(nb.advance).toMatchObject({ amountPaise: 0, dueAtVenuePaise: 50000 });
    expect(nb.totalPaise).toBe(50000);
    expect((await wallet(host.accessToken)).venueCredits).toEqual([]);
  });

  it('credit from one venue is not used at another venue', async () => {
    const { host, b } = await confirmed();
    await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({});
    const other = await makeVenue();
    const nb = (await book(host.accessToken, other.venue.id)).body.booking;
    expect(nb.venueCreditPaise).toBe(0);
    expect(nb.totalPaise).toBe(100000);
  });

  it('a bigger booking: credit covers part of the advance, the player pays the rest of the advance now', async () => {
    const { venue, host, b } = await confirmed(16);
    await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({});
    const nb = (await bookAdvance(host.accessToken, venue.id, { startHour: 8, hours: 3 })).body.booking; // 3 hours, off-peak rules may apply: read the numbers back
    const price = nb.totalPaise + nb.venueCreditPaise; // what the player faces after discounts
    expect(nb.venueCreditPaise).toBe(50000);
    expect(nb.advance.amountPaise + nb.advance.dueAtVenuePaise).toBe(nb.totalPaise);
    expect(nb.advance.amountPaise).toBe(Math.max(0, Math.ceil(price / 2) - 50000));
  });

  it('cancelling less than 6 hours before the start gives no refund, but the advance stays as credit at this venue only', async () => {
    const { venue, host, b } = await confirmed();
    await pool.query(`UPDATE bookings SET starts_at = now() + interval '2 hours', ends_at = now() + interval '3 hours' WHERE id = $1`, [b.id]);
    const res = await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({});
    expect(res.status).toBe(200);
    const vc = (await wallet(host.accessToken)).venueCredits;
    expect(vc).toHaveLength(1);
    expect(vc[0]).toMatchObject({ venueId: venue.id, paise: 50000 });
  });

  it('cancelling twice never creates the credit twice', async () => {
    const { host, b } = await confirmed();
    await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({});
    expect((await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({})).status).toBe(409);
    expect((await wallet(host.accessToken)).venueCredits[0].paise).toBe(50000);
  });

  it('two parallel bookings cannot spend the same venue credit twice', async () => {
    const { venue, host, b } = await confirmed();
    await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({});
    const [x, y] = await Promise.all([bookAdvance(host.accessToken, venue.id, { startHour: 8 }), bookAdvance(host.accessToken, venue.id, { startHour: 10 })]);
    const used = [x, y].filter((r) => r.status === 201).reduce((a, r) => a + r.body.booking.venueCreditPaise, 0);
    expect(used).toBeLessThanOrEqual(50000);
    const bal = await pool.query(`SELECT COALESCE(SUM(delta_paise),0)::int AS n FROM venue_credit_ledger WHERE user_id = $1`, [host.user.id]);
    expect(bal.rows[0].n).toBeGreaterThanOrEqual(0);
  });
});

describe('owner setup', () => {
  it('only the venue owner can set the UPI ID, and a malformed one is refused', async () => {
    const { venue, owner } = await makeVenue(); const other = await makeVenue(); const admin = await makeAdmin();
    const put = (t: string, upiId: unknown) => api().put(`/api/owner/venues/${venue.id}/upi`).set(bearer(t)).send({ upiId });
    expect((await put(other.owner.accessToken, 'xy@okhdfc')).status).toBe(403);
    expect((await put(owner.accessToken, 'not a upi id')).status).toBe(400);
    expect((await put(owner.accessToken, 'a@b@c')).status).toBe(400);
    expect((await put(owner.accessToken, 'Shop.Name-1@OKSBI')).body.upiId).toBe('shop.name-1@oksbi');
    expect((await put(owner.accessToken, null)).body.advanceAvailable).toBe(false);
    expect((await put(admin.accessToken, 'ok@paytm')).status).toBe(200);
  });

  it('the owner sees what to check and what the player pays at the venue', async () => {
    const { venue, owner } = await advanceVenue(); const host = await registerUser();
    const b = (await bookAdvance(host.accessToken, venue.id)).body.booking;
    await claim(host.accessToken, b.id, '987654321012');
    const list = (await api().get(`/api/owner/venues/${venue.id}/bookings`).set(bearer(owner.accessToken))).body.bookings;
    expect(list[0]).toMatchObject({ paymentOption: 'ADVANCE', advancePaise: 50000, dueAtVenuePaise: 50000, utr: '987654321012', claimed: true, status: 'PENDING_PAYMENT' });
  });
});
