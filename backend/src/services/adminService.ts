import { pool, tx } from '../config/db.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import { invalidateAuthCache } from '../middleware/auth.js';

export async function stats() {
  const q = async (sql: string) => (await pool.query(sql)).rows[0];
  const [u, v, b, p] = await Promise.all([
    q(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS week FROM users`),
    q(`SELECT COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved, COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending FROM venues`),
    q(`SELECT COUNT(*) FILTER (WHERE status IN ('CONFIRMED','COMPLETED'))::int AS confirmed, COUNT(*) FILTER (WHERE status = 'PENDING_PAYMENT')::int AS pending FROM bookings`),
    q(`SELECT COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'CHARGE'), 0)::bigint AS charged, COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'REFUND'), 0)::bigint AS refunded FROM payments`),
  ]);
  return { users: u, venues: v, bookings: b, payments: { chargedPaise: Number(p.charged), refundedPaise: Number(p.refunded) } };
}

export async function listUsers(search?: string) {
  const r = await pool.query(
    `SELECT u.id, u.full_name, u.email, u.mobile, u.role, u.status, u.created_at, p.city, p.area FROM users u LEFT JOIN profiles p ON p.user_id = u.id
     ${search ? `WHERE u.full_name ILIKE $1 OR u.email ILIKE $1 OR u.mobile LIKE $1` : ''} ORDER BY u.created_at DESC LIMIT 100`,
    search ? [`%${search.replace(/[%_]/g, '')}%`] : []);
  return r.rows.map((x) => ({ id: x.id, fullName: x.full_name, email: x.email, mobile: x.mobile, role: x.role, status: x.status, city: x.city, area: x.area, createdAt: x.created_at }));
}

export async function setUserStatus(adminId: string, userId: string, status: 'ACTIVE' | 'SUSPENDED') {
  if (adminId === userId) throw badRequest('You cannot change your own status');
  await tx(async (c) => {
    const t = await c.query(`SELECT role FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    if (!t.rows[0]) throw notFound('User not found');
    if (t.rows[0].role === 'ADMIN') throw forbidden('Admins cannot be suspended here');
    await c.query(`UPDATE users SET status = $2 WHERE id = $1`, [userId, status]);
    if (status === 'SUSPENDED') await c.query(`UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE user_id = $1`, [userId]);
    await c.query(`INSERT INTO admin_actions (admin_id, action, target_type, target_id) VALUES ($1,$2,'user',$3)`, [adminId, status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REACTIVATED', userId]);
  });
  invalidateAuthCache(userId); // takes effect on this server immediately
}

/**
 * What FieldIn owes each venue for a month (YYYY-MM, IST, by game date): the Sudoku % and coupon money that players did not pay.
 * Off-peak and flash prices are venue-approved, so they are NOT in here. Pay this to the owner's UPI at month end.
 */
export async function settlement(month?: string) {
  const m = month ?? new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) throw badRequest('Use YYYY-MM');
  const r = await pool.query(
    `SELECT v.id AS venue_id, v.name, v.area, v.upi_id, COUNT(*)::int AS bookings,
            SUM(b.puzzle_paise)::bigint AS puzzle_paise, SUM(b.coupon_paise)::bigint AS coupon_paise,
            SUM(b.puzzle_paise + b.coupon_paise)::bigint AS owed_paise
       FROM bookings b JOIN venues v ON v.id = b.venue_id
      WHERE b.status IN ('CONFIRMED','COMPLETED') AND (b.puzzle_paise + b.coupon_paise) > 0
        AND to_char(b.starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = $1
      GROUP BY v.id ORDER BY owed_paise DESC`, [m]);
  const rows = r.rows.map((x: any) => ({ venueId: x.venue_id, name: x.name, area: x.area, upiId: x.upi_id, bookings: x.bookings, puzzlePaise: Number(x.puzzle_paise), couponPaise: Number(x.coupon_paise), owedPaise: Number(x.owed_paise) }));
  return { month: m, totalOwedPaise: rows.reduce((a: number, x: any) => a + x.owedPaise, 0), venues: rows };
}
