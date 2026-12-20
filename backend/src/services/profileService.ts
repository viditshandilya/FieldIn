import { pool } from '../config/db.js';
import { notFound } from '../utils/errors.js';
import { leaderboardPoints, trustScore } from '../domain/money.js';
import { ttlCache } from '../utils/cache.js';
import { badgesFor, decayedTrust, tierFor } from '../domain/engagement.js';

const leaderboardBase = ttlCache<any[]>(30_000, 4);
const onlineCache = ttlCache<any[]>(15_000, 200);
const resumeCache = ttlCache<Awaited<ReturnType<typeof getResumeUncached>>>(30_000, 5000);
const soloCache = ttlCache<any[]>(15_000, 300);

const ONLINE_WINDOW = `interval '5 minutes'`;

export async function statsFor(userId: string, q: { query: (sql: string, v?: any[]) => Promise<any> } = pool) {
  const r = await q.query(
    `SELECT COUNT(*) FILTER (WHERE a.status = 'ATTENDED')::int AS attended,
            COUNT(*) FILTER (WHERE a.status = 'NO_SHOW')::int AS no_shows,
            COALESCE(SUM(EXTRACT(EPOCH FROM (b.ends_at - b.starts_at)) / 3600) FILTER (WHERE a.status = 'ATTENDED'), 0) AS hours
     FROM attendance a JOIN bookings b ON b.id = a.booking_id WHERE a.user_id = $1`, [userId]);
  const x = r.rows[0];
  const hours = Number(x.hours);
  const t = trustScore(x.attended, x.no_shows);
  return { gamesPlayed: x.attended as number, noShows: x.no_shows as number, hoursPlayed: Math.round(hours * 10) / 10,
    trustScore: t.score, onTimeRate: t.onTimeRate, points: leaderboardPoints(x.attended, hours, x.no_shows) };
}

export function getResume(userId: string) {
  return resumeCache(userId, () => getResumeUncached(userId));
}
async function getResumeUncached(userId: string) {
  const u = await pool.query(
    `SELECT u.id, u.full_name, u.created_at, u.last_seen_at, p.city, p.area, p.skill_level, p.preferred_position, p.playing_style, p.bio,
            p.solo_available, p.solo_budget_paise,
            COALESCE((SELECT array_agg(s.name ORDER BY s.name) FROM profile_sports ps JOIN sports s ON s.id = ps.sport_id WHERE ps.user_id = u.id), '{}') AS sports
     FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1 AND u.status = 'ACTIVE'`, [userId]);
  const x = u.rows[0];
  if (!x) throw notFound('Player not found');
  const stats = await statsFor(userId);
  const bySport = await pool.query(
    `SELECT COALESCE(s.name, 'Other') AS sport, COUNT(*)::int AS games,
            SUM(EXTRACT(EPOCH FROM (b.ends_at - b.starts_at)) / 3600) AS hours
     FROM attendance a JOIN bookings b ON b.id = a.booking_id LEFT JOIN sports s ON s.id = b.sport_id
     WHERE a.user_id = $1 AND a.status = 'ATTENDED' GROUP BY 1 ORDER BY hours DESC`, [userId]);
  const recent = await pool.query(
    `SELECT b.id, b.starts_at, v.name AS venue, COALESCE(s.name, 'Other') AS sport
     FROM attendance a JOIN bookings b ON b.id = a.booking_id JOIN venues v ON v.id = b.venue_id LEFT JOIN sports s ON s.id = b.sport_id
     WHERE a.user_id = $1 AND a.status = 'ATTENDED' ORDER BY b.starts_at DESC LIMIT 10`, [userId]);
  // Last 6 calendar months in India time, zero-filled, so the profile chart always has 6 columns.
  const monthly = await pool.query(
    `SELECT to_char(m.mo, 'YYYY-MM') AS ym, COALESCE(c.games, 0)::int AS games, COALESCE(c.hours, 0) AS hours
     FROM generate_series(date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') - interval '5 months',
                          date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata'), interval '1 month') AS m(mo)
     LEFT JOIN (
       SELECT date_trunc('month', b.starts_at AT TIME ZONE 'Asia/Kolkata') AS mo, COUNT(*) AS games,
              SUM(EXTRACT(EPOCH FROM (b.ends_at - b.starts_at)) / 3600) AS hours
       FROM attendance a JOIN bookings b ON b.id = a.booking_id
       WHERE a.user_id = $1 AND a.status = 'ATTENDED' GROUP BY 1) c ON c.mo = m.mo
     ORDER BY m.mo`, [userId]);
  const venues = await pool.query(
    `SELECT COUNT(DISTINCT b.venue_id)::int AS n FROM attendance a JOIN bookings b ON b.id = a.booking_id WHERE a.user_id = $1 AND a.status = 'ATTENDED'`, [userId]);
  const extra = await pool.query(
    `SELECT (SELECT MAX(b.starts_at) FROM attendance a JOIN bookings b ON b.id = a.booking_id WHERE a.user_id = $1 AND a.status = 'ATTENDED') AS last_played,
            COALESCE((SELECT best_weekly FROM streaks WHERE user_id = $1), 0) AS best_weekly`, [userId]);
  const dec = decayedTrust(stats.trustScore, extra.rows[0].last_played ? new Date(extra.rows[0].last_played) : null);
  const badges = badgesFor({ games: stats.gamesPlayed, noShows: stats.noShows, venues: venues.rows[0].n, sports: bySport.rows.length, bestWeeklyStreak: Number(extra.rows[0].best_weekly) });
  return {
    id: x.id, fullName: x.full_name, city: x.city, area: x.area, skillLevel: x.skill_level, preferredPosition: x.preferred_position,
    playingStyle: x.playing_style, bio: x.bio, sports: x.sports as string[], memberSince: x.created_at,
    soloAvailable: x.solo_available, soloBudgetPaise: x.solo_budget_paise,
    online: !!x.last_seen_at && Date.now() - new Date(x.last_seen_at).getTime() < 5 * 60_000,
    ...stats, trustScore: dec.score, trustDecay: dec.decay, tier: tierFor(stats.points), badges, venuesPlayed: venues.rows[0].n,
    hoursBySport: bySport.rows.map((s) => ({ sport: s.sport, games: s.games, hours: Math.round(Number(s.hours) * 10) / 10 })),
    gamesByMonth: monthly.rows.map((m) => ({ month: m.ym as string, games: m.games as number, hours: Math.round(Number(m.hours) * 10) / 10 })),
    recentMatches: recent.rows.map((m) => ({ bookingId: m.id, date: m.starts_at, venue: m.venue, sport: m.sport })),
  };
}

export async function leaderboard(viewer: { userId: string; city?: string; area?: string } | undefined, scope: 'nearby' | 'all', limit: number) {
  // Viewer-independent ranking is computed once per 30s and shared by everyone.
  const base = await leaderboardBase('all', async () => {
    const r = await pool.query(
      `SELECT u.id, u.full_name, p.city, p.area, p.skill_level, u.last_seen_at,
              COALESCE(st.attended, 0)::int AS attended, COALESCE(st.no_shows, 0)::int AS no_shows, COALESCE(st.hours, 0) AS hours
       FROM users u JOIN profiles p ON p.user_id = u.id
       LEFT JOIN (SELECT a.user_id,
              COUNT(*) FILTER (WHERE a.status = 'ATTENDED') AS attended,
              COUNT(*) FILTER (WHERE a.status = 'NO_SHOW') AS no_shows,
              COALESCE(SUM(EXTRACT(EPOCH FROM (b.ends_at - b.starts_at)) / 3600) FILTER (WHERE a.status = 'ATTENDED'), 0) AS hours
            FROM attendance a JOIN bookings b ON b.id = a.booking_id GROUP BY a.user_id) st ON st.user_id = u.id
       WHERE u.status = 'ACTIVE' AND u.role <> 'ADMIN'`);
    const rows = r.rows.map((x) => ({ userId: x.id, name: x.full_name, city: x.city, area: x.area, skillLevel: x.skill_level,
      lastSeen: x.last_seen_at ? new Date(x.last_seen_at).getTime() : 0, attended: x.attended, noShows: x.no_shows, hours: Number(x.hours),
      points: leaderboardPoints(x.attended, Number(x.hours), x.no_shows) }));
    rows.sort((a, b) => b.points - a.points || b.attended - a.attended || a.name.localeCompare(b.name));
    return rows.map((x, i) => ({ ...x, globalRank: i + 1 }));
  });
  const city = viewer?.city?.toLowerCase();
  const list = scope === 'nearby' && city ? base.filter((x) => x.city.toLowerCase() === city) : base;
  const page = list.slice(0, limit);
  // Friend status is per-viewer, but we only look it up for the (<=100) rows actually returned.
  const fs = new Map<string, { status: string; iRequested: boolean }>();
  if (viewer && page.length) {
    const f = await pool.query(
      `SELECT requester_id, addressee_id, status FROM friendships
       WHERE (requester_id = $1 AND addressee_id = ANY($2::uuid[])) OR (addressee_id = $1 AND requester_id = ANY($2::uuid[]))`,
      [viewer.userId, page.map((x) => x.userId)]);
    for (const row of f.rows) {
      const other = row.requester_id === viewer.userId ? row.addressee_id : row.requester_id;
      fs.set(other, { status: row.status, iRequested: row.requester_id === viewer.userId });
    }
  }
  const now = Date.now();
  return { scope, total: list.length, entries: page.map((x, i) => {
    const f = fs.get(x.userId);
    return { userId: x.userId, name: x.name, city: x.city, area: x.area, skillLevel: x.skillLevel, points: x.points,
      gamesPlayed: x.attended, hoursPlayed: Math.round(x.hours * 10) / 10, trustScore: trustScore(x.attended, x.noShows).score,
      online: x.lastSeen > 0 && now - x.lastSeen < 5 * 60_000,
      friendStatus: f?.status === 'ACCEPTED' ? 'FRIEND' : f?.status === 'PENDING' ? (f.iRequested ? 'REQUESTED' : 'INCOMING') : 'NONE',
      isMe: x.userId === viewer?.userId, nearby: !!city && x.city.toLowerCase() === city,
      globalRank: x.globalRank, rank: scope === 'nearby' ? i + 1 : x.globalRank };
  }) };
}

export function onlineNow(city?: string) {
  return onlineCache(city?.toLowerCase() ?? '*', () => onlineNowQuery(city));
}
async function onlineNowQuery(city?: string) {
  const r = await pool.query(
    `SELECT u.id, u.full_name, p.area, p.city FROM users u JOIN profiles p ON p.user_id = u.id
     WHERE u.status = 'ACTIVE' AND u.last_seen_at > now() - ${ONLINE_WINDOW} ${city ? 'AND lower(p.city) = lower($1)' : ''} ORDER BY u.last_seen_at DESC LIMIT 20`, city ? [city] : []);
  return r.rows.map((x) => ({ userId: x.id, name: x.full_name, area: x.area, city: x.city }));
}

export async function soloPlayers(viewerId: string | undefined, f: { sport?: string; city?: string; area?: string; maxBudgetPaise?: number }) {
  // The list is the same for everyone except the viewer's own card, so cache it by filters and drop the viewer after.
  const all = await soloCache(JSON.stringify(f), () => soloPlayersQuery(f));
  return all.filter((c) => c.userId !== viewerId).slice(0, 40);
}
async function soloPlayersQuery(f: { sport?: string; city?: string; area?: string; maxBudgetPaise?: number }) {
  const viewerId: string | undefined = undefined;
  const where = [`u.status = 'ACTIVE'`, `p.solo_available`]; const vals: unknown[] = [viewerId ?? null];
  const add = (sql: string, v: unknown) => { vals.push(v); where.push(sql.replaceAll('?', `$${vals.length}`)); };
  where.push(`u.id IS DISTINCT FROM $1`);
  if (f.sport) add(`EXISTS (SELECT 1 FROM profile_sports ps JOIN sports s ON s.id = ps.sport_id WHERE ps.user_id = u.id AND s.slug = ?)`, f.sport.toLowerCase());
  if (f.city) add(`lower(p.city) = lower(?)`, f.city);
  if (f.area) add(`lower(p.area) = lower(?)`, f.area);
  if (f.maxBudgetPaise) add(`(p.solo_budget_paise IS NULL OR p.solo_budget_paise <= ?)`, f.maxBudgetPaise);
  const r = await pool.query(
    `SELECT u.id FROM users u JOIN profiles p ON p.user_id = u.id WHERE ${where.join(' AND ')} ORDER BY u.last_seen_at DESC NULLS LAST LIMIT 41`, vals);
  const cards = await Promise.all(r.rows.map(async (x) => {
    const p = await getResume(x.id);
    return { userId: p.id, name: p.fullName, city: p.city, area: p.area, skillLevel: p.skillLevel, sports: p.sports,
      preferredPosition: p.preferredPosition, budgetPaise: p.soloBudgetPaise, trustScore: p.trustScore, gamesPlayed: p.gamesPlayed, online: p.online };
  }));
  return cards;
}

export async function setSolo(userId: string, available: boolean, budgetPaise?: number | null) {
  await pool.query(`UPDATE profiles SET solo_available = $2, solo_budget_paise = COALESCE($3, solo_budget_paise) WHERE user_id = $1`,
    [userId, available, budgetPaise ?? null]);
  return { soloAvailable: available };
}
