import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, book, makeVenue, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { sweepLapsed } from '../src/services/bookingService.js';

afterAll(async () => { await pool.end(); });

describe('expired split bookings', () => {
  it('refund every share that was already paid, release the slot, and never refund twice', async () => {
    const { venue } = await makeVenue();
    const host = await registerUser();
    const bk = (await book(host.accessToken, venue.id, { startHour: 18, paymentOption: 'SPLIT', people: 3 })).body.booking;
    await api().post(`/api/shares/${bk.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
    const friend = await registerUser();
    await api().post(`/api/shares/${bk.shares[1].token}/pay`).set(bearer(friend.accessToken)).send({});
    await pool.query(`UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1`, [bk.id]);

    await sweepLapsed(); await sweepLapsed();                                       // second sweep must be a no-op
    const b = (await pool.query(`SELECT status FROM bookings WHERE id = $1`, [bk.id])).rows[0];
    expect(b.status).toBe('EXPIRED');
    const sh = (await pool.query(`SELECT status FROM booking_shares WHERE booking_id = $1 ORDER BY seq`, [bk.id])).rows.map((r) => r.status);
    expect(sh).toEqual(['REFUNDED', 'REFUNDED', 'VOID']);
    const refunds = (await pool.query(`SELECT COALESCE(SUM(amount_paise),0)::int AS n, COUNT(*)::int AS c FROM payments WHERE booking_id = $1 AND kind = 'REFUND'`, [bk.id])).rows[0];
    const charged = (await pool.query(`SELECT COALESCE(SUM(amount_paise),0)::int AS n FROM payments WHERE booking_id = $1 AND kind = 'CHARGE'`, [bk.id])).rows[0].n;
    expect(refunds.c).toBe(2); expect(refunds.n).toBe(charged);                       // every rupee that came in goes back out
    // the slot is free again
    expect((await book(host.accessToken, venue.id, { startHour: 18 })).status).toBe(201);
  });
});
