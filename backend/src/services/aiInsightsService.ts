import { pool } from '../config/db.js';
import { forbidden, notFound } from '../utils/errors.js';
import { buildInsights, type HourRow } from '../domain/aiOwner.js';

/** Read-only analytics for one venue the person owns (admins may see any). Counts every booked hour in IST, even for multi-hour bookings. */
export async function ownerInsights(userId: string, role: string, venueId: string) {
  const v = await pool.query(`SELECT id, name, owner_id, open_hour, close_hour, price_per_hour_paise FROM venues WHERE id = $1`, [venueId]);
  const venue = v.rows[0];
  if (!venue) throw notFound('Venue not found');
  if (venue.owner_id !== userId && role !== 'ADMIN') throw forbidden();

  const hourly = await pool.query(
    `SELECT EXTRACT(DOW FROM g.t AT TIME ZONE 'Asia/Kolkata')::int AS dow, EXTRACT(HOUR FROM g.t AT TIME ZONE 'Asia/Kolkata')::int AS hour,
            count(*)::int AS n,
            COALESCE(sum(b.total_paise / GREATEST(1, ceil(EXTRACT(EPOCH FROM (b.ends_at - b.starts_at)) / 3600))), 0)::bigint AS rev
       FROM bookings b
       CROSS JOIN LATERAL generate_series(b.starts_at, b.ends_at - interval '1 minute', interval '1 hour') AS g(t)
      WHERE b.venue_id = $1 AND b.status IN ('CONFIRMED', 'COMPLETED') AND b.starts_at >= now() - interval '28 days' AND b.starts_at < now()
      GROUP BY 1, 2`, [venueId]);
  const trend = await pool.query(
    `SELECT count(*) FILTER (WHERE starts_at >= now() - interval '14 days')::int AS b1, COALESCE(sum(total_paise) FILTER (WHERE starts_at >= now() - interval '14 days'), 0)::bigint AS r1,
            count(*) FILTER (WHERE starts_at < now() - interval '14 days')::int AS b0, COALESCE(sum(total_paise) FILTER (WHERE starts_at < now() - interval '14 days'), 0)::bigint AS r0
       FROM bookings WHERE venue_id = $1 AND status IN ('CONFIRMED', 'COMPLETED') AND starts_at >= now() - interval '28 days' AND starts_at < now()`, [venueId]);
  const t = trend.rows[0];
  const rows: HourRow[] = hourly.rows.map((r) => ({ dow: r.dow, hour: r.hour, n: r.n, revenuePaise: Number(r.rev) }));
  const insights = buildInsights({
    openHour: venue.open_hour, closeHour: venue.close_hour, pricePerHourPaise: venue.price_per_hour_paise, weeks: 4, rows,
    last14: { bookings: t.b1, revenuePaise: Number(t.r1) }, prev14: { bookings: t.b0, revenuePaise: Number(t.r0) },
  });
  return { venue: { id: venue.id, name: venue.name }, windowDays: 28, ...insights };
}
