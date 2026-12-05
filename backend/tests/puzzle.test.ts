import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, book, makeVenue, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { countSolutions, generatePuzzle, cluesForLevel, discountPct } from '../src/domain/puzzle.js';

afterAll(async () => { await pool.end(); });

describe('sudoku generator', () => {
  it('is deterministic, has exactly one solution, and gets harder with level', () => {
    for (const level of [1, 10, 20]) {
      const a = generatePuzzle('seed-' + level, level), b = generatePuzzle('seed-' + level, level);
      expect(a.puzzle).toEqual(b.puzzle);
      expect(countSolutions(a.puzzle, 2)).toBe(1);
      expect(a.puzzle.every((v, i) => v === 0 || v === a.solution[i])).toBe(true);
      expect(a.puzzle.filter(Boolean).length).toBeLessThanOrEqual(cluesForLevel(level) + 2);
    }
    expect(cluesForLevel(1)).toBeGreaterThan(cluesForLevel(20));
  });
  it('1% per level, capped at 5%', () => {
    expect([0, 1, 7, 20, 35, -3].map(discountPct)).toEqual([0, 1, 5, 5, 5, 0]);
  });
});

describe('puzzle API and booking discount', () => {
  const solve = async (token: string, backdate = true) => {
    const s = await api().post('/api/puzzle/start').set(bearer(token));
    if (s.status !== 200) return { s };
    if (backdate) await pool.query(`UPDATE puzzle_attempts SET started_at = now() - interval '1 hour' WHERE id = $1`, [s.body.attemptId]);
    return { s, solution: await solutionFor(s.body.attemptId, s.body.level) };
  };
  const solutionFor = async (attemptId: string, level: number) => {
    const { createHmac } = await import('node:crypto');
    const { env } = await import('../src/config/env.js');
    return generatePuzzle(createHmac('sha256', env.JWT_ACCESS_SECRET).update('puzzle:' + attemptId).digest('hex'), level).solution;
  };

  it('needs login, never leaks the solution, rejects bots and wrong answers, and awards level 1 = 1%', async () => {
    expect((await api().post('/api/puzzle/start')).status).toBe(401);
    const u = await registerUser();
    const fast = await solve(u.accessToken, false);
    expect(JSON.stringify(fast.s.body)).not.toContain('solution');
    expect(fast.s.body.level).toBe(1);
    const tooFast = await api().post('/api/puzzle/submit').set(bearer(u.accessToken)).send({ attemptId: fast.s.body.attemptId, grid: fast.solution });
    expect(tooFast.status).toBe(400);                                   // anti-bot time gate
    await pool.query(`UPDATE puzzle_attempts SET started_at = now() - interval '1 hour' WHERE id = $1`, [fast.s.body.attemptId]);
    const wrong = fast.solution!.slice(); const hole = fast.s.body.grid.indexOf(0); wrong[hole] = (wrong[hole]! % 9) + 1;
    expect((await api().post('/api/puzzle/submit').set(bearer(u.accessToken)).send({ attemptId: fast.s.body.attemptId, grid: wrong })).body.correct).toBe(false);
    const tamper = fast.solution!.slice(); const given = fast.s.body.grid.findIndex((v: number) => v); tamper[given] = (tamper[given]! % 9) + 1;
    expect((await api().post('/api/puzzle/submit').set(bearer(u.accessToken)).send({ attemptId: fast.s.body.attemptId, grid: tamper })).status).toBe(400);
    const ok = await api().post('/api/puzzle/submit').set(bearer(u.accessToken)).send({ attemptId: fast.s.body.attemptId, grid: fast.solution });
    expect(ok.body).toMatchObject({ correct: true, cleared: 1, discountPct: 1, nextLevel: 2 });
    expect((await api().post('/api/puzzle/submit').set(bearer(u.accessToken)).send({ attemptId: fast.s.body.attemptId, grid: fast.solution })).status).toBe(409); // no replay
  });

  it('refreshing the page reuses the same puzzle, and nobody can submit someone else\'s attempt', async () => {
    const a = await registerUser(), b = await registerUser();
    const s1 = (await api().post('/api/puzzle/start').set(bearer(a.accessToken))).body, s2 = (await api().post('/api/puzzle/start').set(bearer(a.accessToken))).body;
    expect(s2.attemptId).toBe(s1.attemptId); expect(s2.grid).toEqual(s1.grid);
    const steal = await api().post('/api/puzzle/submit').set(bearer(b.accessToken)).send({ attemptId: s1.attemptId, grid: Array(81).fill(1) });
    expect(steal.status).toBe(404);
  });

  it('caps at 5 levels per day, and every cleared level takes 1% off the next booking', async () => {
    const u = await registerUser(); const { venue } = await makeVenue();
    const before = (await book(u.accessToken, venue.id, { startHour: 17 })).body.booking;
    expect(before.puzzlePct).toBe(0);
    for (let lvl = 1; lvl <= 5; lvl++) {
      const { s, solution } = await solve(u.accessToken);
      const r = await api().post('/api/puzzle/submit').set(bearer(u.accessToken)).send({ attemptId: s.body.attemptId, grid: solution });
      expect(r.body.correct).toBe(true); expect(r.body.discountPct).toBe(lvl);
    }
    expect((await api().post('/api/puzzle/start').set(bearer(u.accessToken))).status).toBe(409); // daily limit
    const after = (await book(u.accessToken, venue.id, { startHour: 19 })).body.booking;
    expect(after.puzzlePct).toBe(5);
    expect(after.puzzleDiscountPaise).toBe(Math.round(after.basePaise * 0.05));
    expect(after.totalPaise).toBe(after.basePaise - after.offPeakSavingPaise - after.puzzleDiscountPaise - after.couponPaise);
    expect(after.shares.reduce((a: number, x: any) => a + x.amountPaise, 0)).toBe(after.totalPaise);
    // next day: the counter resets, the 5% is kept, and 5 is the top level
    await pool.query(`UPDATE puzzle_attempts SET solved_at = solved_at - interval '1 day' WHERE user_id = $1`, [u.user.id]);
    expect((await api().get('/api/puzzle/status').set(bearer(u.accessToken))).body).toMatchObject({ cleared: 5, solvedToday: 0, nextLevel: null, allCleared: true });
    expect((await api().post('/api/puzzle/start').set(bearer(u.accessToken))).body.error.code).toBe('ALL_CLEARED');
    expect((await book(u.accessToken, venue.id, { startHour: 21 })).body.booking.puzzlePct).toBe(5);
  });
});
