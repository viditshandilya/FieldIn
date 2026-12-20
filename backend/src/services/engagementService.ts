import { pool } from '../config/db.js';

/** Venues a player is likely to want, from their own play history: sports they play, in their city, not tried yet. */
export async function recommendVenues(userId: string, limit = 6) {
  const r = await pool.query(
    `WITH mine AS (SELECT lower(p.city) AS city FROM profiles p WHERE p.user_id = $1),
          played AS (SELECT b.sport_id, COUNT(*) AS n FROM attendance a JOIN bookings b ON b.id = a.booking_id
                     WHERE a.user_id = $1 AND a.status = 'ATTENDED' AND b.sport_id IS NOT NULL GROUP BY b.sport_id),
          fav AS (SELECT sport_id, n FROM played UNION ALL SELECT ps.sport_id, 1 FROM profile_sports ps WHERE ps.user_id = $1
                  AND NOT EXISTS (SELECT 1 FROM played)),
          seen AS (SELECT DISTINCT b.venue_id FROM attendance a JOIN bookings b ON b.id = a.booking_id WHERE a.user_id = $1)
     SELECT v.id, v.name, v.area, v.price_paise, v.image_url, SUM(f.n)::int AS score,
            array_agg(DISTINCT s.name) AS sports
       FROM venues v JOIN venue_sports vs ON vs.venue_id = v.id JOIN fav f ON f.sport_id = vs.sport_id JOIN sports s ON s.id = vs.sport_id
      WHERE v.status = 'APPROVED' AND lower(v.city) = (SELECT city FROM mine) AND v.id NOT IN (SELECT venue_id FROM seen)
      GROUP BY v.id ORDER BY score DESC, v.name LIMIT $2`, [userId, limit]);
  return r.rows.map((x) => ({ id: x.id, name: x.name, area: x.area, pricePaise: x.price_paise, imageUrl: x.image_url, sports: x.sports as string[],
    reason: `You play ${(x.sports as string[]).slice(0, 2).join(' and ')}` }));
}

/** Admin view: where bookings are high but venues are few, per area (last 60 days). "gap" is bookings per live venue. */
export async function demandHeatmap() {
  const r = await pool.query(
    `SELECT v.area, v.city, COUNT(DISTINCT v.id)::int AS venues,
            COUNT(b.id) FILTER (WHERE b.status IN ('CONFIRMED','COMPLETED') AND b.starts_at > now() - interval '60 days')::int AS bookings
       FROM venues v LEFT JOIN bookings b ON b.venue_id = v.id
      WHERE v.status = 'APPROVED' GROUP BY v.area, v.city ORDER BY 4 DESC LIMIT 30`);
  return { days: 60, areas: r.rows.map((x) => ({ area: x.area, city: x.city, venues: x.venues, bookings: x.bookings,
    gap: Math.round((x.bookings / Math.max(1, x.venues)) * 10) / 10 })).sort((a, b) => b.gap - a.gap) };
}
