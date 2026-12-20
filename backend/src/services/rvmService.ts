import crypto from 'node:crypto';
import { pool, tx } from '../config/db.js';
import { badRequest, conflict, tooMany } from '../utils/errors.js';
import { credit, getWallet } from './rewardsService.js';

/** Most codes one person can redeem in any 24 hours. Stops one person draining a printed batch. */
export const RVM_DAILY_LIMIT = 5;
export const RVM_DEFAULT_COINS = 25;

/** Upper-case and remove spaces so "rvm-7kq2-m9xa " and "RVM-7KQ2-M9XA" are the same code. */
export const normaliseRvmCode = (raw: string) => raw.toUpperCase().replace(/\s+/g, '');

/** 32 symbols (no 0/O/1/I) and 256 % 32 === 0, so every symbol is equally likely: 8 symbols = 40 bits, not guessable. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newRvmCode(): string {
  let s = '';
  for (const b of crypto.randomBytes(8)) s += ALPHABET[b % 32];
  return `RVM-${s.slice(0, 4)}-${s.slice(4)}`;
}

/**
 * Redeem one code. The single UPDATE ... WHERE redeemed_at IS NULL is the whole safety: two people (or two taps) racing for
 * the same code cannot both win, because only one UPDATE can flip the row. Coins are credited in the same transaction, and
 * credit() is idempotent per (user, kind, ref), so even a retry can never pay twice.
 */
export async function redeemRvmCode(userId: string, raw: string) {
  const code = normaliseRvmCode(raw);
  let coinsAdded = 0;
  await tx(async (c) => {
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [userId]); // one person's redemptions are counted one at a time
    const recent = (await c.query(
      `SELECT COUNT(*)::int AS n FROM rvm_codes WHERE redeemed_by = $1 AND redeemed_at > now() - interval '24 hours'`, [userId])).rows[0].n;
    if (recent >= RVM_DAILY_LIMIT) throw tooMany(`You can redeem up to ${RVM_DAILY_LIMIT} machine codes a day. Try again tomorrow`, 'RVM_DAILY_LIMIT');
    const r = await c.query(
      `UPDATE rvm_codes SET redeemed_by = $1, redeemed_at = now() WHERE code = $2 AND redeemed_at IS NULL RETURNING coins`, [userId, code]);
    if (r.rowCount === 0) {
      const exists = (await c.query(`SELECT 1 FROM rvm_codes WHERE code = $1`, [code])).rowCount;
      throw exists ? conflict('This machine code has already been used', 'RVM_USED') : badRequest('That machine code is not valid. Check the receipt from the machine');
    }
    coinsAdded = r.rows[0].coins;
    await credit(c, userId, coinsAdded, 'RECYCLE', 'Recycled at a public machine', `rvm-${code}`);
  });
  return { ...(await getWallet(userId)), coinsAdded };
}

/** Admin: print a batch. Returns the new codes (they are shown once; keep the list). */
export async function generateRvmCodes(adminId: string | null, count: number, coins = RVM_DEFAULT_COINS, batch?: string) {
  if (!Number.isInteger(count) || count < 1 || count > 500) throw badRequest('Choose between 1 and 500 codes');
  if (!Number.isInteger(coins) || coins < 1 || coins > 500) throw badRequest('Coins per code must be between 1 and 500');
  const made: string[] = [];
  for (let round = 0; round < 5 && made.length < count; round++) {
    const want = Array.from({ length: count - made.length }, newRvmCode);
    const r = await pool.query(
      `INSERT INTO rvm_codes (code, coins, batch, created_by) SELECT unnest($1::text[]), $2::smallint, $3::text, $4::uuid ON CONFLICT DO NOTHING RETURNING code`,
      [want, coins, batch?.slice(0, 40) ?? null, adminId]);
    made.push(...r.rows.map((x: any) => x.code as string));
  }
  return { codes: made, coins, batch: batch ?? null };
}

export async function rvmStats() {
  const r = (await pool.query(
    `SELECT COUNT(*)::int AS total, COUNT(redeemed_at)::int AS redeemed, COALESCE(SUM(coins) FILTER (WHERE redeemed_at IS NOT NULL), 0)::int AS coins_given FROM rvm_codes`)).rows[0];
  return { total: r.total, redeemed: r.redeemed, unused: r.total - r.redeemed, coinsGiven: r.coins_given };
}
