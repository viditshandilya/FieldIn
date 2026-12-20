import crypto from 'node:crypto';
import { pool, tx } from '../config/db.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { COINS, STORE } from '../domain/money.js';
import { creditBalance, creditHistory } from './creditService.js';
import { venueCreditsFor } from './venueCreditService.js';

type Q = { query: (sql: string, v?: any[]) => Promise<any> };

/** Idempotent: the same (user, kind, ref) can only be credited once. Returns whether coins were added. */
export async function credit(q: Q, userId: string, coins: number, kind: string, reason: string, ref?: string): Promise<boolean> {
  if (coins === 0) return false;
  const r = await q.query(`INSERT INTO wallet_ledger (user_id, delta, kind, reason, ref) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`, [userId, coins, kind, reason, ref ?? null]);
  return r.rowCount > 0;
}
export const balanceOf = async (q: Q, userId: string): Promise<number> =>
  (await q.query(`SELECT COALESCE(SUM(delta), 0)::int AS c FROM wallet_ledger WHERE user_id = $1`, [userId])).rows[0].c;

export async function getWallet(userId: string) {
  const [coins, led, me, refs, cps, creditPaise, creditLedger, venueCredits] = await Promise.all([
    balanceOf(pool, userId),
    pool.query(`SELECT delta, reason, created_at FROM wallet_ledger WHERE user_id = $1 ORDER BY id DESC LIMIT 15`, [userId]),
    pool.query(`SELECT referral_code, referred_by FROM users WHERE id = $1`, [userId]),
    pool.query(`SELECT COUNT(*)::int AS n FROM users WHERE referred_by = $1`, [userId]),
    pool.query(`SELECT id, code, item_id, used_at, created_at FROM coupons WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`, [userId]),
    creditBalance(pool, userId),
    creditHistory(userId),
    venueCreditsFor(userId),
  ]);
  return {
    coins, creditPaise, creditLedger, venueCredits, referralCode: me.rows[0].referral_code, referralUsed: !!me.rows[0].referred_by, referrals: refs.rows[0].n,
    rates: { perBookedHour: COINS.PER_BOOKED_HOUR, perGame: COINS.PER_GAME, referral: COINS.REFERRAL },
    store: STORE,
    coupons: cps.rows.map((c) => { const it = STORE.find((s) => s.id === c.item_id)!; return { id: c.id, code: c.code, itemId: c.item_id, name: it.name, kind: it.kind, used: !!c.used_at, createdAt: c.created_at }; }),
    ledger: led.rows.map((x) => ({ delta: x.delta, reason: x.reason, at: x.created_at })),
  };
}

export async function redeemItem(userId: string, itemId: string) {
  const item = STORE.find((s) => s.id === itemId);
  if (!item) throw badRequest('Unknown reward');
  await tx(async (c) => {
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [userId]); // serialises concurrent spends by one user
    if ((await balanceOf(c, userId)) < item.cost) throw conflict('Not enough coins yet', 'INSUFFICIENT_COINS');
    const code = 'FI-' + crypto.randomBytes(4).toString('hex').toUpperCase(); // 32 bits: 5 hex chars (20 bits) would start colliding around 1,000 coupons
    await c.query(`INSERT INTO coupons (user_id, code, item_id, cost_coins) VALUES ($1,$2,$3,$4)`, [userId, code, item.id, item.cost]);
    await c.query(`INSERT INTO wallet_ledger (user_id, delta, kind, reason) VALUES ($1,$2,'REDEEM',$3)`, [userId, -item.cost, `Redeemed ${item.name}`]);
  });
  return getWallet(userId);
}

/** Referral: enter a friend's code; both of you get coins once you have played your first game. Only once per account. */
export async function useReferral(userId: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  await tx(async (c) => {
    const me = (await c.query(`SELECT id, referral_code, referred_by FROM users WHERE id = $1 FOR UPDATE`, [userId])).rows[0];
    if (me.referred_by) throw conflict('You have already used a referral code', 'REFERRAL_USED');
    if (me.referral_code === code) throw badRequest('You cannot use your own code');
    const ref = (await c.query(`SELECT id FROM users WHERE referral_code = $1 AND status = 'ACTIVE'`, [code])).rows[0];
    if (!ref) throw badRequest('That referral code is not valid');
    await applyReferralTx(c, userId, ref.id);
  });
  return getWallet(userId);
}
/**
 * The bonus is NOT paid at sign-up. Anyone can register ten fake accounts in a minute, and coins turn into real discounts,
 * so the reward is held until the referred player completes their first real game (see releaseReferral).
 */
async function applyReferralTx(c: Q, newUserId: string, referrerId: string) {
  await c.query(`UPDATE users SET referred_by = $2 WHERE id = $1`, [newUserId, referrerId]);
}
export const MAX_REWARDED_REFERRALS = 20;
/** Called when a player is marked as having played a game. Pays both sides once (credit() is idempotent per ref). */
export async function releaseReferral(c: Q, userId: string) {
  const r = (await c.query(`SELECT referred_by FROM users WHERE id = $1`, [userId])).rows[0];
  if (!r?.referred_by) return;
  const ref = (await c.query(`SELECT status FROM users WHERE id = $1`, [r.referred_by])).rows[0];
  if (!ref || ref.status !== 'ACTIVE') return;
  const done = (await c.query(`SELECT COUNT(*)::int AS n FROM wallet_ledger WHERE user_id = $1 AND kind = 'REFERRAL' AND ref LIKE 'from-%'`, [r.referred_by])).rows[0].n;
  if (done < MAX_REWARDED_REFERRALS) await credit(c, r.referred_by, COINS.REFERRAL, 'REFERRAL', 'Your friend played their first game', `from-${userId}`);
  await credit(c, userId, COINS.REFERRAL, 'REFERRAL', 'Referral bonus: your first game', `used-${r.referred_by}`);
}
/** Called inside the registration transaction. */
export async function applyReferral(c: Q, newUserId: string, code: string) {
  const r = await c.query(`SELECT id FROM users WHERE referral_code = $1 AND status = 'ACTIVE'`, [code.trim().toUpperCase()]);
  if (!r.rows[0] || r.rows[0].id === newUserId) throw badRequest('That referral code is not valid');
  await applyReferralTx(c, newUserId, r.rows[0].id);
}

/** A referred owner's first approved venue pays the person who invited them. Admin approval is the fraud check. */
export async function rewardOwnerReferral(q: Q, ownerId: string) {
  const r = (await q.query(`SELECT referred_by FROM users WHERE id = $1`, [ownerId])).rows[0];
  if (r?.referred_by) await credit(q, r.referred_by, COINS.REFERRAL, 'REFERRAL', 'A venue owner you invited is now live', `owner-${ownerId}`);
}
