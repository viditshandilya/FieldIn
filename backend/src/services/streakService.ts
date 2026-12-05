import { pool, tx } from '../config/db.js';
import { istDate } from '../utils/time.js';
import { credit } from './rewardsService.js';

type Q = { query: (sql: string, v?: any[]) => Promise<any> };

/** Coins paid when a run reaches this length. Small on purpose: FieldIn pays for these, so they must stay cheap. */
export const DAILY_MILESTONES: Record<number, number> = { 7: 20, 15: 50, 30: 100 };
export const WEEKLY_MILESTONES: Record<number, number> = { 4: 60, 8: 150 };

const addDays = (d: string, n: number) => new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
/** Monday (IST calendar) of the week that contains `d`. */
export const mondayOf = (d: string) => { const dow = new Date(`${d}T12:00:00Z`).getUTCDay(); return addDays(d, -((dow + 6) % 7)); };
const dstr = (v: any) => (v ? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)) : null);

async function load(c: Q, userId: string) {
  await c.query(`INSERT INTO streaks (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [userId]);
  return (await c.query(`SELECT * FROM streaks WHERE user_id = $1 FOR UPDATE`, [userId])).rows[0];
}

/** One check-in per IST day. Solving a Sudoku level counts as a check-in too. Safe to call many times a day. */
export async function checkInTx(c: Q, userId: string, now = new Date()) {
  const today = istDate(now), s = await load(c, userId);
  const last = dstr(s.daily_last);
  if (last === today) return { count: s.daily_count as number, bonus: 0, already: true };
  const count = last === addDays(today, -1) ? s.daily_count + 1 : 1;
  await c.query(`UPDATE streaks SET daily_count = $2, daily_last = $3, best_daily = GREATEST(best_daily, $2), updated_at = now() WHERE user_id = $1`, [userId, count, today]);
  const bonus = DAILY_MILESTONES[count] ?? 0;
  if (bonus) await credit(c, userId, bonus, 'STREAK', `${count}-day streak`, `daily-${count}-${addDays(today, -(count - 1))}`);
  return { count, bonus, already: false };
}
export const checkIn = (userId: string) => tx(async (c) => ({ ...(await checkInTx(c, userId)), ...(await statusIn(c, userId)) }));

/** Called when a player is marked as having attended a real game. Counts each week once. */
export async function recordPlayedTx(c: Q, userId: string, now = new Date()) {
  const week = mondayOf(istDate(now)), s = await load(c, userId);
  const last = dstr(s.weekly_last);
  if (last === week) return;
  const count = last === addDays(week, -7) ? s.weekly_count + 1 : 1;
  await c.query(`UPDATE streaks SET weekly_count = $2, weekly_last = $3, best_weekly = GREATEST(best_weekly, $2), updated_at = now() WHERE user_id = $1`, [userId, count, week]);
  const bonus = WEEKLY_MILESTONES[count] ?? 0;
  if (bonus) await credit(c, userId, bonus, 'STREAK', `${count}-week play streak`, `weekly-${count}-${addDays(week, -7 * (count - 1))}`);
}

async function statusIn(c: Q, userId: string, now = new Date()) {
  const today = istDate(now), week = mondayOf(today);
  const s = (await c.query(`SELECT * FROM streaks WHERE user_id = $1`, [userId])).rows[0];
  const dLast = dstr(s?.daily_last), wLast = dstr(s?.weekly_last);
  // A run that missed yesterday is already broken: show 0 (it restarts at 1 on the next check-in).
  const dailyAlive = dLast === today || dLast === addDays(today, -1);
  const weeklyAlive = wLast === week || wLast === addDays(week, -7);
  const daily = dailyAlive ? s.daily_count : 0, weekly = weeklyAlive ? s.weekly_count : 0;
  const next = (n: number, m: Record<number, number>) => { const k = Object.keys(m).map(Number).sort((a, b) => a - b).find((x) => x > n); return k ? { at: k, coins: m[k]! } : null; };
  return {
    daily: { count: daily, best: s?.best_daily ?? 0, checkedInToday: dLast === today, next: next(daily, DAILY_MILESTONES) },
    weekly: { count: weekly, best: s?.best_weekly ?? 0, playedThisWeek: wLast === week, next: next(weekly, WEEKLY_MILESTONES) },
  };
}
export const streakStatus = (userId: string) => statusIn(pool, userId);
