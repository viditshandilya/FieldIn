import { pool } from '../config/db.js';

type Q = { query: (sql: string, v?: any[]) => Promise<any> };

/**
 * Venue credit = an advance the player already paid to a venue owner, kept for them after a cancel/reschedule.
 * It is NOT real money in FieldIn's hands: it can only be used at the same venue. Callers that spend it must hold the user's row lock.
 */
export const venueCreditBalance = async (q: Q, userId: string, venueId: string): Promise<number> =>
  (await q.query(`SELECT COALESCE(SUM(delta_paise), 0)::int AS n FROM venue_credit_ledger WHERE user_id = $1 AND venue_id = $2`, [userId, venueId])).rows[0].n;

/** Idempotent: the same (user, kind, ref) is recorded once. */
export async function addVenueCredit(q: Q, userId: string, venueId: string, paise: number, kind: 'ADVANCE_KEPT' | 'USE_RETURN', reason: string, ref: string): Promise<boolean> {
  if (!Number.isInteger(paise) || paise <= 0) return false;
  const r = await q.query(`INSERT INTO venue_credit_ledger (user_id, venue_id, delta_paise, kind, reason, ref) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`, [userId, venueId, paise, kind, reason, ref]);
  return r.rowCount > 0;
}

export async function spendVenueCredit(q: Q, userId: string, venueId: string, paise: number, reason: string, bookingId: string): Promise<void> {
  if (paise <= 0) return;
  await q.query(`INSERT INTO venue_credit_ledger (user_id, venue_id, delta_paise, kind, reason, ref) VALUES ($1,$2,$3,'BOOKING_USE',$4,$5)`, [userId, venueId, -paise, reason, bookingId]);
}

/** Every venue where this player has credit left, for the wallet and the booking screen. */
export async function venueCreditsFor(userId: string) {
  const r = await pool.query(
    `SELECT l.venue_id, v.name, SUM(l.delta_paise)::int AS paise FROM venue_credit_ledger l JOIN venues v ON v.id = l.venue_id
     WHERE l.user_id = $1 GROUP BY l.venue_id, v.name HAVING SUM(l.delta_paise) > 0 ORDER BY v.name`, [userId]);
  return r.rows.map((x: any) => ({ venueId: x.venue_id, venueName: x.name, paise: x.paise }));
}
