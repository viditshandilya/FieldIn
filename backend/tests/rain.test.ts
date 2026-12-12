import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, makeVenue, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { setWeatherFetcher } from '../src/services/weatherService.js';
afterAll(() => setWeatherFetcher(null));
describe('rain cancel', () => {
  it('needs an outdoor venue, a near start and a rainy forecast', async () => {
    const { venue } = await makeVenue();
    await pool.query('UPDATE venues SET lat = 26.9, lng = 75.8 WHERE id = $1', [venue.id]);
    const u = await registerUser();
    const b = (await pool.query(
      `INSERT INTO bookings (venue_id, host_id, starts_at, ends_at, status, base_paise, total_paise)
       VALUES ($1,$2, now() + interval '2 hours', now() + interval '3 hours', 'CONFIRMED', 100000, 100000) RETURNING id`, [venue.id, u.user.id])).rows[0];
    const go = () => api().post(`/api/bookings/${b.id}/rain-cancel`).set(bearer(u.accessToken));
    setWeatherFetcher(async () => ({ code: 1, tempC: 30, rainChancePct: 10, precipMm: 0 }));
    expect((await go()).status).toBe(409);
    await pool.query('UPDATE venues SET lat = 27.9 WHERE id = $1', [venue.id]); // new square, so the cached forecast is not reused
    setWeatherFetcher(async () => ({ code: 65, tempC: 26, rainChancePct: 90, precipMm: 4 }));
    const ok = await go();
    expect(ok.status).toBe(200);
    expect(ok.body.booking.status).toBe('CANCELLED');
  });
});
