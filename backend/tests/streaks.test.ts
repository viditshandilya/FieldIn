import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { checkInTx, recordPlayedTx, mondayOf } from '../src/services/streakService.js';
import { balanceOf } from '../src/services/rewardsService.js';

afterAll(async () => { await pool.end(); });
const day = (n: number) => new Date(Date.UTC(2031, 0, 1, 6, 0, 0) + n * 86400_000); // 11:30 IST
const coins = async (id: string) => balanceOf(pool, id);

describe('daily check-in streak', () => {
  it('counts once a day, pays 20 / 50 / 100 coins at 7 / 15 / 30 days, and restarts after a missed day', async () => {
    const u = await registerUser();
    for (let i = 0; i < 6; i++) await checkInTx(pool, u.user.id, day(i));
    expect(await coins(u.user.id)).toBe(0);
    expect((await checkInTx(pool, u.user.id, day(6)))).toMatchObject({ count: 7, bonus: 20 });
    expect((await checkInTx(pool, u.user.id, day(6)))).toMatchObject({ count: 7, already: true, bonus: 0 }); // same day again
    expect(await coins(u.user.id)).toBe(20);
    for (let i = 7; i < 15; i++) await checkInTx(pool, u.user.id, day(i));
    expect(await coins(u.user.id)).toBe(70); // + 50 at day 15
    for (let i = 15; i < 30; i++) await checkInTx(pool, u.user.id, day(i));
    expect(await coins(u.user.id)).toBe(170); // + 100 at day 30
    // skip a day: back to 1, and the same milestone can be earned again in the new run
    expect((await checkInTx(pool, u.user.id, day(32)))).toMatchObject({ count: 1 });
    for (let i = 33; i < 39; i++) await checkInTx(pool, u.user.id, day(i));
    expect(await coins(u.user.id)).toBe(190);
  });
  it('API: check-in once per day, status shows it', async () => {
    const u = await registerUser();
    const a = await api().post('/api/streak/checkin').set(bearer(u.accessToken));
    expect(a.status).toBe(200); expect(a.body.daily).toMatchObject({ count: 1, checkedInToday: true, next: { at: 7, coins: 20 } });
    const b = await api().post('/api/streak/checkin').set(bearer(u.accessToken));
    expect(b.body.already).toBe(true);
    expect((await api().get('/api/streak').set(bearer(u.accessToken))).body.daily.count).toBe(1);
    expect((await api().post('/api/streak/checkin')).status).toBe(401);
  });
});

describe('weekly play streak', () => {
  it('needs a played game each week; 4 weeks pays 60, 8 weeks pays 150; a missed week restarts it', async () => {
    const u = await registerUser();
    expect(mondayOf('2031-01-05')).toBe('2030-12-30'); // a Sunday belongs to the week that began on Monday
    expect(mondayOf('2031-01-06')).toBe('2031-01-06');
    for (let w = 0; w < 4; w++) { await recordPlayedTx(pool, u.user.id, day(w * 7)); await recordPlayedTx(pool, u.user.id, day(w * 7 + 1)); } // two games a week count once
    expect(await coins(u.user.id)).toBe(60);
    for (let w = 4; w < 8; w++) await recordPlayedTx(pool, u.user.id, day(w * 7));
    expect(await coins(u.user.id)).toBe(210);
    await recordPlayedTx(pool, u.user.id, day(10 * 7)); // skipped week 8 and 9
    const s = (await pool.query(`SELECT weekly_count, best_weekly FROM streaks WHERE user_id = $1`, [u.user.id])).rows[0];
    expect(s).toMatchObject({ weekly_count: 1, best_weekly: 8 });
  });
});
