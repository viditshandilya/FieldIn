import crypto from 'node:crypto';
import { pool, tx } from '../config/db.js';
import { env } from '../config/env.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { checkInTx } from './streakService.js';
import { DAILY_LIMIT, EXPIRE_HOURS, MAX_LEVEL, discountPct, generatePuzzle, minSecondsFor } from '../domain/puzzle.js';

type Q = { query: (sql: string, v?: any[]) => Promise<any> };
const seedFor = (attemptId: string) => crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update('puzzle:' + attemptId).digest('hex');
const clearedOf = async (q: Q, userId: string): Promise<number> =>
  (await q.query(`SELECT cleared FROM puzzle_progress WHERE user_id = $1`, [userId])).rows[0]?.cleared ?? 0;
const solvedToday = async (q: Q, userId: string): Promise<number> =>
  (await q.query(`SELECT COUNT(*)::int AS n FROM puzzle_attempts WHERE user_id = $1 AND solved_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')`, [userId])).rows[0].n;

/** The % off applied to every new booking by this player. */
export const puzzleDiscountFor = async (q: Q, userId: string) => discountPct(await clearedOf(q, userId));

export async function puzzleStatus(userId: string) {
  const [cleared, today] = await Promise.all([clearedOf(pool, userId), solvedToday(pool, userId)]);
  return {
    cleared, discountPct: discountPct(cleared), maxLevel: MAX_LEVEL, maxDiscountPct: MAX_LEVEL,
    nextLevel: cleared >= MAX_LEVEL ? null : cleared + 1, solvedToday: today, dailyLimit: DAILY_LIMIT,
    dailyLimitReached: today >= DAILY_LIMIT, allCleared: cleared >= MAX_LEVEL,
  };
}

export async function startPuzzle(userId: string) {
  const out = await tx(async (c) => {
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    const cleared = await clearedOf(c, userId);
    if (cleared >= MAX_LEVEL) throw conflict('You have cleared every level. Your 5% discount is locked in.', 'ALL_CLEARED');
    if ((await solvedToday(c, userId)) >= DAILY_LIMIT) throw conflict(`You have cleared ${DAILY_LIMIT} levels today. Come back tomorrow for the next one.`, 'DAILY_LIMIT');
    const level = cleared + 1;
    let a = (await c.query(`SELECT id, started_at FROM puzzle_attempts WHERE user_id = $1 AND level = $2 AND solved_at IS NULL AND started_at > now() - ($3 || ' hours')::interval ORDER BY started_at DESC LIMIT 1`, [userId, level, String(EXPIRE_HOURS)])).rows[0];
    if (!a) a = (await c.query(`INSERT INTO puzzle_attempts (user_id, level) VALUES ($1,$2) RETURNING id, started_at`, [userId, level])).rows[0];
    return { attemptId: a.id as string, level, startedAt: a.started_at as Date, cleared };
  });
  const { puzzle } = generatePuzzle(seedFor(out.attemptId), out.level);
  return { attemptId: out.attemptId, level: out.level, grid: puzzle, minSeconds: minSecondsFor(puzzle), startedAt: out.startedAt, discountPct: discountPct(out.cleared), nextDiscountPct: discountPct(out.level) };
}

export async function submitPuzzle(userId: string, attemptId: string, grid: number[]) {
  return tx(async (c) => {
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    const a = (await c.query(`SELECT * FROM puzzle_attempts WHERE id = $1 AND user_id = $2 FOR UPDATE`, [attemptId, userId])).rows[0];
    if (!a) throw notFound('Puzzle not found');
    if (a.solved_at) throw conflict('You already solved this level.', 'ALREADY_SOLVED');
    const cleared = await clearedOf(c, userId);
    if (a.level !== cleared + 1) throw conflict('That puzzle is not your current level.', 'WRONG_LEVEL');
    if (Date.now() - new Date(a.started_at).getTime() > EXPIRE_HOURS * 3600_000) throw badRequest('This puzzle expired. Start the level again.');
    if ((await solvedToday(c, userId)) >= DAILY_LIMIT) throw conflict('Daily level limit reached. Come back tomorrow.', 'DAILY_LIMIT');
    const { puzzle, solution } = generatePuzzle(seedFor(a.id), a.level);
    if (grid.some((v, i) => puzzle[i] !== 0 && v !== puzzle[i])) throw badRequest('The given numbers cannot be changed.');
    const seconds = (Date.now() - new Date(a.started_at).getTime()) / 1000;
    if (seconds < minSecondsFor(puzzle)) throw badRequest('That was too fast to be a real solve. Take your time and try again.', { code: 'TOO_FAST' });
    if (grid.some((v, i) => v !== solution[i])) return { correct: false, message: 'Not quite. Check the highlighted rules: every row, column and 3x3 box needs 1 to 9 once.', ...(await statusIn(c, userId)) };
    await c.query(`UPDATE puzzle_attempts SET solved_at = now() WHERE id = $1`, [a.id]);
    await c.query(`INSERT INTO puzzle_progress (user_id, cleared) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET cleared = EXCLUDED.cleared, updated_at = now()`, [userId, a.level]);
    await checkInTx(c, userId);
    return { correct: true, message: `Level ${a.level} cleared. You now get ${discountPct(a.level)}% off every booking.`, ...(await statusIn(c, userId)) };
  });
}
const statusIn = async (c: Q, userId: string) => {
  const cleared = await clearedOf(c, userId), today = await solvedToday(c, userId);
  return { cleared, discountPct: discountPct(cleared), nextLevel: cleared >= MAX_LEVEL ? null : cleared + 1, allCleared: cleared >= MAX_LEVEL, solvedToday: today, dailyLimit: DAILY_LIMIT, dailyLimitReached: today >= DAILY_LIMIT };
};
