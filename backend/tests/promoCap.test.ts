import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, book, makeAdmin, makeVenue, registerUser, futureDate } from './helpers.js';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { promoRoomPaise } from '../src/domain/money.js';

afterAll(async () => { await pool.end(); });
const nextMonday = () => { let d = new Date(Date.now() + 86400_000 * 3); while (d.getUTCDay() !== 1) d = new Date(d.getTime() + 86400_000); return d.toISOString().slice(0, 10); };
const giveCoupon = async (u: any, item: string, cost: number) => {
  await pool.query(`INSERT INTO wallet_ledger (user_id, delta, kind, reason) VALUES ($1, $2, 'GAME', 'seed')`, [u.user.id, cost]);
  return (await api().post('/api/rewards/redeem').set(bearer(u.accessToken)).send({ itemId: item })).body.coupons[0].code as string;
};

describe('FieldIn-funded discounts have a ceiling', () => {
  it('room under the cap is 35% of list minus what the venue-approved price already took off', () => {
    expect(promoRoomPaise(100000, 100000)).toBe(35000);
    expect(promoRoomPaise(100000, 80000)).toBe(15000);   // off-peak
    expect(promoRoomPaise(100000, 75000)).toBe(10000);   // flash
    expect(promoRoomPaise(100000, 60000)).toBe(0);
  });
  it('Sudoku 5% + big coupon + off-peak can never take a booking below 65% of list price', async () => {
    const { venue } = await makeVenue(); const u = await registerUser();
    await pool.query(`INSERT INTO puzzle_progress (user_id, cleared) VALUES ($1, 5)`, [u.user.id]);
    const code = await giveCoupon(u, 'free400', 400);
    const r = await book(u.accessToken, venue.id, { date: nextMonday(), startHour: 7, couponCode: code });
    expect(r.status).toBe(201);
    const b = r.body.booking;
    expect(b.offPeakSavingPaise).toBe(20000); expect(b.puzzleDiscountPaise).toBe(4000); expect(b.couponPaise).toBe(11000);
    expect(b.totalPaise).toBe(65000);
  });
  it('when this month\'s FieldIn budget is used up, Sudoku % and coupons pause but normal booking still works', async () => {
    const { venue } = await makeVenue(); const u = await registerUser();
    await pool.query(`INSERT INTO puzzle_progress (user_id, cleared) VALUES ($1, 5)`, [u.user.id]);
    const code = await giveCoupon(u, 'off50', 100);
    const was = env.PROMO_BUDGET_PAISE; (env as any).PROMO_BUDGET_PAISE = 0;
    try {
      const r = await book(u.accessToken, venue.id, { date: futureDate(3), startHour: 19 });
      expect(r.status).toBe(201); expect(r.body.booking.puzzleDiscountPaise).toBe(0); expect(r.body.booking.totalPaise).toBe(100000);
      const c = await book(u.accessToken, venue.id, { date: futureDate(4), startHour: 19, couponCode: code });
      expect(c.status).toBe(400);
      expect((await pool.query(`SELECT used_at FROM coupons WHERE code = $1`, [code])).rows[0].used_at).toBeNull();
    } finally { (env as any).PROMO_BUDGET_PAISE = was; }
  });
});

describe('settlement: what FieldIn owes venues', () => {
  it('sums the Sudoku % and coupon money of confirmed games per venue, and only for admins', async () => {
    const { venue } = await makeVenue(); const u = await registerUser(); const admin = await makeAdmin();
    await pool.query(`INSERT INTO puzzle_progress (user_id, cleared) VALUES ($1, 5)`, [u.user.id]);
    const date = futureDate(5);
    const r = await book(u.accessToken, venue.id, { date, startHour: 19 });
    expect(r.status).toBe(201);
    await pool.query(`UPDATE bookings SET status = 'CONFIRMED' WHERE id = $1`, [r.body.booking.id]);
    const res = await api().get('/api/admin/settlement').query({ month: date.slice(0, 7) }).set(bearer(admin.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.venues.find((x: any) => x.venueId === venue.id)).toMatchObject({ bookings: 1, puzzlePaise: 5000, couponPaise: 0, owedPaise: 5000 });
    expect((await api().get('/api/admin/settlement').set(bearer(u.accessToken))).status).toBe(403);
    expect((await api().get('/api/admin/settlement').query({ month: 'nope' }).set(bearer(admin.accessToken))).status).toBe(400);
  });
});
