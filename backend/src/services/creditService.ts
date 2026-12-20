import { pool } from '../config/db.js';

type Q = { query: (sql: string, v?: any[]) => Promise<any> };

/** Store credit balance in paise. Callers that spend credit must hold the user's row lock (SELECT ... FOR UPDATE) first. */
export const creditBalance = async (q: Q, userId: string): Promise<number> =>
  (await q.query(`SELECT COALESCE(SUM(delta_paise), 0)::int AS n FROM credit_ledger WHERE user_id = $1`, [userId])).rows[0].n;

/** Idempotent: the same (user, kind, ref) is recorded once. Returns whether a row was added. */
export async function addCredit(q: Q, userId: string, paise: number, kind: 'CANCEL_REFUND' | 'USE_RETURN' | 'ADMIN_GRANT', reason: string, ref: string): Promise<boolean> {
  if (!Number.isInteger(paise) || paise <= 0) return false;
  const r = await q.query(`INSERT INTO credit_ledger (user_id, delta_paise, kind, reason, ref) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id`, [userId, paise, kind, reason, ref]);
  return r.rowCount > 0;
}

export async function spendCredit(q: Q, userId: string, paise: number, reason: string, bookingId: string): Promise<void> {
  if (paise <= 0) return;
  await q.query(`INSERT INTO credit_ledger (user_id, delta_paise, kind, reason, ref) VALUES ($1,$2,'BOOKING_USE',$3,$4)`, [userId, -paise, reason, bookingId]);
}

export async function creditHistory(userId: string) {
  const r = await pool.query(`SELECT delta_paise, reason, created_at FROM credit_ledger WHERE user_id = $1 ORDER BY id DESC LIMIT 15`, [userId]);
  return r.rows.map((x: any) => ({ deltaPaise: x.delta_paise, reason: x.reason, at: x.created_at }));
}
