import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, book, makeVenue, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { sweepLapsed } from '../src/services/bookingService.js';

afterAll(async () => { await pool.end(); });

// Venue price in the test helper is Rs. 1000 (100000 paise) per hour; hour 16/18 is neither off-peak nor flash.
const wallet = async (token: string) => (await api().get('/api/rewards/wallet').set(bearer(token))).body;
const grant = (userId: string, paise: number, ref: string) =>
  pool.query(`INSERT INTO credit_ledger (user_id, delta_paise, kind, reason, ref) VALUES ($1,$2,'ADMIN_GRANT','test grant',$3)`, [userId, paise, ref]);
async function paidBooking(startHour = 16) {
  const { venue } = await makeVenue();
  const host = await registerUser();
  const b = (await book(host.accessToken, venue.id, { startHour })).body.booking;
  await api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
  return { venue, host, b };
}

describe('store credit from cancelled bookings', () => {
  it('keeps the money as FieldIn credit when cancelled 6+ hours ahead, and sends nothing to the bank', async () => {
    const { host, b } = await paidBooking();
    const res = await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.booking.shares[0].status).toBe('REFUNDED');
    expect((await wallet(host.accessToken)).creditPaise).toBe(100000);
    const rf = await pool.query(`SELECT provider, amount_paise FROM payments WHERE booking_id = $1 AND kind = 'REFUND'`, [b.id]);
    expect(rf.rows).toEqual([{ provider: 'credit', amount_paise: 100000 }]);
  });

  it('tells the host what cancelling returns before they confirm', async () => {
    const { host, b } = await paidBooking();
    const view = (await api().get(`/api/bookings/${b.id}`).set(bearer(host.accessToken))).body.booking;
    expect(view.cancelInfo).toMatchObject({ refundPercent: 100, returnPaise: 100000, mode: 'CREDIT_ONLY' });
  });

  it('takes credit off the next booking and charges only the balance', async () => {
    const { venue } = await makeVenue(); const host = await registerUser();
    await grant(host.user.id, 30000, 'g-partial');
    const res = await book(host.accessToken, venue.id, { startHour: 16 });
    expect(res.status).toBe(201);
    expect(res.body.booking.creditPaise).toBe(30000);
    expect(res.body.booking.totalPaise).toBe(70000);
    expect(res.body.booking.shares[0].amountPaise).toBe(70000);
    expect((await wallet(host.accessToken)).creditPaise).toBe(0);
  });

  it('uses only what the booking costs when the credit is bigger, and keeps the rest', async () => {
    const { venue } = await makeVenue(); const host = await registerUser();
    await grant(host.user.id, 150000, 'g-big');
    const res = await book(host.accessToken, venue.id, { startHour: 16 });
    expect(res.body.booking.creditPaise).toBe(100000);
    expect(res.body.booking.totalPaise).toBe(0);
    expect((await wallet(host.accessToken)).creditPaise).toBe(50000);
  });

  it('never lets the same credit be spent twice', async () => {
    const { venue } = await makeVenue(); const host = await registerUser();
    await grant(host.user.id, 100000, 'g-once');
    const first = await book(host.accessToken, venue.id, { startHour: 16 });
    const second = await book(host.accessToken, venue.id, { startHour: 18 });
    expect(first.body.booking.creditPaise).toBe(100000);
    expect(second.body.booking.creditPaise).toBe(0);
    expect(second.body.booking.totalPaise).toBe(100000);
  });

  it('hands back credit a booking used when it is cancelled in time', async () => {
    const { venue } = await makeVenue(); const host = await registerUser();
    await grant(host.user.id, 30000, 'g-return');
    const b = (await book(host.accessToken, venue.id, { startHour: 16 })).body.booking;
    expect((await wallet(host.accessToken)).creditPaise).toBe(0);
    expect((await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken))).status).toBe(200);
    expect((await wallet(host.accessToken)).creditPaise).toBe(30000);
  });

  it('hands back credit when an unpaid hold lapses', async () => {
    const { venue } = await makeVenue(); const host = await registerUser();
    await grant(host.user.id, 30000, 'g-expire');
    const b = (await book(host.accessToken, venue.id, { startHour: 16 })).body.booking;
    await pool.query(`UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1`, [b.id]);
    await sweepLapsed(); await sweepLapsed(); // the second sweep must not return it twice
    expect((await wallet(host.accessToken)).creditPaise).toBe(30000);
  });

  it('gives nothing back inside the 6 hour window, not even credit the booking used', async () => {
    const { venue } = await makeVenue(); const host = await registerUser();
    await grant(host.user.id, 30000, 'g-late');
    const b = (await book(host.accessToken, venue.id, { startHour: 16 })).body.booking;
    await pool.query(`UPDATE bookings SET starts_at = now() + interval '2 hours', ends_at = now() + interval '3 hours' WHERE id = $1`, [b.id]);
    expect((await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken))).status).toBe(200);
    expect((await wallet(host.accessToken)).creditPaise).toBe(0);
  });

  it('credits every person who paid a split share, each with their own amount', async () => {
    const { venue } = await makeVenue(); const host = await registerUser(); const friend = await registerUser();
    const b = (await book(host.accessToken, venue.id, { startHour: 16, paymentOption: 'SPLIT', people: 2 })).body.booking;
    await api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
    await api().post(`/api/shares/${b.shares[1].token}/pay`).set(bearer(friend.accessToken)).send({});
    await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken));
    expect((await wallet(host.accessToken)).creditPaise).toBe(50000);
    expect((await wallet(friend.accessToken)).creditPaise).toBe(50000);
  });

  it('with CANCEL_REFUND_MODE=CHOICE the host can ask for a refund to the bank instead', async () => {
    const was = env.CANCEL_REFUND_MODE; (env as any).CANCEL_REFUND_MODE = 'CHOICE';
    try {
      const { host, b } = await paidBooking();
      const res = await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({ refundTo: 'BANK' });
      expect(res.status).toBe(200);
      expect((await wallet(host.accessToken)).creditPaise).toBe(0);
      const rf = await pool.query(`SELECT provider FROM payments WHERE booking_id = $1 AND kind = 'REFUND'`, [b.id]);
      expect(rf.rows[0].provider).not.toBe('credit');
    } finally { (env as any).CANCEL_REFUND_MODE = was; }
  });

  it('ignores a bank-refund request while the site is in CREDIT_ONLY mode', async () => {
    const { host, b } = await paidBooking();
    await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken)).send({ refundTo: 'BANK' });
    expect((await wallet(host.accessToken)).creditPaise).toBe(100000);
  });
});
