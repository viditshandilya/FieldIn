import type { PoolClient } from 'pg';
import { pool, tx } from '../config/db.js';
import { AppError, badRequest, conflict, forbidden, notFound, tooMany } from '../utils/errors.js';
import { notify } from './notify.js';
import { balanceTeams, clampRating, eloDelta, MIN_RATED_PLAYERS, START_RATING } from '../domain/rating.js';

export const MAX_OPEN_GAMES_PER_HOST = 3;

const gameSelect = `
  SELECT g.id, g.host_id, g.title, g.place_name, g.city, g.area, g.lat, g.lng, g.starts_at, g.max_players, g.notes, g.status, g.result, g.women_only,
         s.slug AS sport_slug, s.name AS sport_name, u.full_name AS host_name,
         (SELECT COUNT(*)::int FROM pickup_players pp WHERE pp.game_id = g.id) AS players,
         COALESCE((SELECT ROUND(AVG(COALESCE(r.rating, ${START_RATING})))::int FROM pickup_players pp
                   LEFT JOIN player_ratings r ON r.user_id = pp.user_id AND r.sport_id = g.sport_id WHERE pp.game_id = g.id), ${START_RATING}) AS avg_rating
  FROM pickup_games g JOIN sports s ON s.id = g.sport_id JOIN users u ON u.id = g.host_id`;

const mapGame = (x: any, viewerId?: string, joined?: Set<string>) => ({
  id: x.id, title: x.title, placeName: x.place_name, city: x.city, area: x.area,
  lat: x.lat === null ? null : Number(x.lat), lng: x.lng === null ? null : Number(x.lng),
  startsAt: x.starts_at, maxPlayers: x.max_players, players: x.players, spotsLeft: Math.max(0, x.max_players - x.players),
  notes: x.notes, status: x.status, result: x.result, avgRating: x.avg_rating, womenOnly: !!x.women_only,
  sport: { slug: x.sport_slug, name: x.sport_name }, hostId: x.host_id, hostName: x.host_name,
  isHost: viewerId === x.host_id, joined: !!joined?.has(x.id),
});

export interface PickupFilter { sport?: string; city?: string; area?: string }

/** Upcoming open games. A game stays listed until 1 hour after it starts (people turn up late to walk-in games). */
export async function listPickup(f: PickupFilter, viewerId?: string) {
  const where = [`g.status = 'OPEN'`, `g.starts_at > now() - interval '1 hour'`]; const vals: unknown[] = [];
  const add = (sql: string, v: unknown) => { vals.push(v); where.push(sql.replace('?', `$${vals.length}`)); };
  if (f.sport) add(`s.slug = ?`, f.sport.toLowerCase());
  if (f.city) add(`lower(g.city) = lower(?)`, f.city);
  if (f.area) add(`lower(g.area) = lower(?)`, f.area);
  const r = await pool.query(`${gameSelect} WHERE ${where.join(' AND ')} ORDER BY g.starts_at LIMIT 60`, vals);
  let joined: Set<string> | undefined;
  if (viewerId && r.rows.length) {
    const j = await pool.query(`SELECT game_id FROM pickup_players WHERE user_id = $1 AND game_id = ANY($2::uuid[])`, [viewerId, r.rows.map((x: any) => x.id)]);
    joined = new Set(j.rows.map((x: any) => x.game_id));
  }
  return r.rows.map((x: any) => mapGame(x, viewerId, joined));
}

export async function getPickup(id: string, viewerId?: string) {
  const r = await pool.query(`${gameSelect} WHERE g.id = $1`, [id]);
  const x = r.rows[0]; if (!x) throw notFound('Game not found');
  const p = await pool.query(
    `SELECT pp.user_id, pp.team, u.full_name, COALESCE(r.rating, ${START_RATING}) AS rating, COALESCE(r.games, 0) AS games
     FROM pickup_players pp JOIN users u ON u.id = pp.user_id
     LEFT JOIN player_ratings r ON r.user_id = pp.user_id AND r.sport_id = (SELECT sport_id FROM pickup_games WHERE id = $1)
     WHERE pp.game_id = $1 ORDER BY rating DESC, pp.joined_at`, [id]);
  const players = p.rows.map((q: any) => ({ userId: q.user_id, name: q.full_name, rating: q.rating, ratedGames: q.games, team: q.team as 'A' | 'B' | null }));
  const joined = new Set(viewerId && players.some((q: any) => q.userId === viewerId) ? [id] : []);
  return { ...mapGame(x, viewerId, joined), roster: players };
}

export interface NewPickup { sport: string; title: string; placeName: string; city: string; area: string; lat?: number | null; lng?: number | null; startsAt: string; maxPlayers: number; notes?: string; womenOnly?: boolean }

/** Women-only games rely on the player's own profile setting. It is self-declared, not identity-verified. */
const isFemaleProfile = async (c: { query: (s: string, v?: any[]) => Promise<any> }, userId: string) => (await c.query(`SELECT gender FROM profiles WHERE user_id = $1`, [userId])).rows[0]?.gender === 'FEMALE';

export async function createPickup(hostId: string, i: NewPickup) {
  const when = new Date(i.startsAt);
  if (Number.isNaN(when.getTime())) throw badRequest('Choose a valid start time');
  if (when.getTime() < Date.now() + 10 * 60_000) throw badRequest('Start time must be at least 10 minutes from now');
  if (when.getTime() > Date.now() + 14 * 86400_000) throw badRequest('You can post a game up to 14 days ahead');
  return tx(async (c) => {
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [hostId]); // one host's posts are counted one at a time
    const open = (await c.query(`SELECT COUNT(*)::int AS n FROM pickup_games WHERE host_id = $1 AND status = 'OPEN' AND starts_at > now() - interval '1 hour'`, [hostId])).rows[0].n;
    if (open >= MAX_OPEN_GAMES_PER_HOST) throw tooMany(`You can have ${MAX_OPEN_GAMES_PER_HOST} open games at a time. Cancel one first`, 'PICKUP_LIMIT');
    const sport = (await c.query(`SELECT id FROM sports WHERE slug = $1 AND is_active`, [i.sport.toLowerCase()])).rows[0];
    if (!sport) throw badRequest('Unknown sport');
    if (i.womenOnly && !(await isFemaleProfile(c, hostId))) throw new AppError(403, 'WOMEN_ONLY', 'To host a women-only game, set Gender to Female on your profile first');
    const g = (await c.query(
      `INSERT INTO pickup_games (host_id, sport_id, title, place_name, city, area, lat, lng, starts_at, max_players, notes, women_only)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`,
      [hostId, sport.id, i.title, i.placeName, i.city, i.area, i.lat ?? null, i.lng ?? null, when, i.maxPlayers, i.notes || null, !!i.womenOnly])).rows[0];
    await c.query(`INSERT INTO pickup_players (game_id, user_id) VALUES ($1,$2)`, [g.id, hostId]); // the host plays too
    return g.id as string;
  }).then((id) => getPickup(id, hostId));
}

export async function joinPickup(userId: string, gameId: string) {
  await tx(async (c) => {
    const g = (await c.query(`SELECT host_id, status, starts_at, max_players, title, women_only FROM pickup_games WHERE id = $1 FOR UPDATE`, [gameId])).rows[0];
    if (!g) throw notFound('Game not found');
    if (g.women_only && !(await isFemaleProfile(c, userId))) throw new AppError(403, 'WOMEN_ONLY', 'This is a women-only game. Set Gender to Female on your profile to join');
    if (g.status !== 'OPEN') throw conflict('This game is no longer open', 'PICKUP_CLOSED');
    if (new Date(g.starts_at).getTime() < Date.now() - 3600_000) throw conflict('This game has already started', 'PICKUP_CLOSED');
    if ((await c.query(`SELECT 1 FROM pickup_players WHERE game_id = $1 AND user_id = $2`, [gameId, userId])).rowCount) throw conflict('You have already joined this game', 'PICKUP_JOINED');
    const n = (await c.query(`SELECT COUNT(*)::int AS n FROM pickup_players WHERE game_id = $1`, [gameId])).rows[0].n;
    if (n >= g.max_players) throw conflict('This game is full', 'PICKUP_FULL');
    await c.query(`INSERT INTO pickup_players (game_id, user_id) VALUES ($1,$2)`, [gameId, userId]);
    await c.query(`UPDATE pickup_players SET team = NULL WHERE game_id = $1`, [gameId]); // a new person means the old team split is stale
    const who = (await c.query(`SELECT full_name FROM users WHERE id = $1`, [userId])).rows[0].full_name;
    await notify(c, g.host_id, 'PICKUP_JOINED', 'Someone joined your game', `${who} joined "${g.title}"`, { gameId });
  });
  return getPickup(gameId, userId);
}

export async function leavePickup(userId: string, gameId: string) {
  await tx(async (c) => {
    const g = (await c.query(`SELECT host_id, status FROM pickup_games WHERE id = $1 FOR UPDATE`, [gameId])).rows[0];
    if (!g) throw notFound('Game not found');
    if (g.host_id === userId) throw badRequest('The host cannot leave. Cancel the game instead');
    if (g.status !== 'OPEN') throw conflict('This game is no longer open', 'PICKUP_CLOSED');
    const r = await c.query(`DELETE FROM pickup_players WHERE game_id = $1 AND user_id = $2`, [gameId, userId]);
    if (!r.rowCount) throw notFound('You have not joined this game');
    await c.query(`UPDATE pickup_players SET team = NULL WHERE game_id = $1`, [gameId]);
  });
  return getPickup(gameId, userId);
}

async function hostGame(c: PoolClient, hostId: string, gameId: string) {
  const g = (await c.query(`SELECT host_id, status, starts_at, title, sport_id FROM pickup_games WHERE id = $1 FOR UPDATE`, [gameId])).rows[0];
  if (!g) throw notFound('Game not found');
  if (g.host_id !== hostId) throw forbidden('Only the host can do that');
  return g;
}

export async function cancelPickup(hostId: string, gameId: string) {
  await tx(async (c) => {
    const g = await hostGame(c, hostId, gameId);
    if (g.status !== 'OPEN') throw conflict('This game is no longer open', 'PICKUP_CLOSED');
    await c.query(`UPDATE pickup_games SET status = 'CANCELLED' WHERE id = $1`, [gameId]);
    const ps = await c.query(`SELECT user_id FROM pickup_players WHERE game_id = $1 AND user_id <> $2`, [gameId, hostId]);
    for (const p of ps.rows) await notify(c, p.user_id, 'PICKUP_CANCELLED', 'Game cancelled', `The host cancelled "${g.title}"`, { gameId });
  });
  return getPickup(gameId, hostId);
}

/** Host taps "Balance teams": players are split into two fair teams by their rating in this sport. */
export async function balancePickup(hostId: string, gameId: string) {
  await tx(async (c) => {
    const g = await hostGame(c, hostId, gameId);
    if (g.status !== 'OPEN') throw conflict('This game is no longer open', 'PICKUP_CLOSED');
    const ps = await c.query(
      `SELECT pp.user_id AS id, COALESCE(r.rating, ${START_RATING}) AS rating FROM pickup_players pp
       LEFT JOIN player_ratings r ON r.user_id = pp.user_id AND r.sport_id = $2 WHERE pp.game_id = $1`, [gameId, g.sport_id]);
    if (ps.rows.length < 2) throw badRequest('Need at least 2 players to make teams');
    const { a, b } = balanceTeams(ps.rows.map((x: any) => ({ id: x.id, rating: Number(x.rating) })));
    await c.query(`UPDATE pickup_players SET team = 'A' WHERE game_id = $1 AND user_id = ANY($2::uuid[])`, [gameId, a.map((x) => x.id)]);
    await c.query(`UPDATE pickup_players SET team = 'B' WHERE game_id = $1 AND user_id = ANY($2::uuid[])`, [gameId, b.map((x) => x.id)]);
  });
  return getPickup(gameId, hostId);
}

/**
 * Host records who won. Ratings move only when: teams were balanced, the game has started, and at least 4 people played
 * (so two friends cannot farm points). One result per game, ever: the status flip is the lock.
 */
export async function recordResult(hostId: string, gameId: string, result: 'A' | 'B' | 'D') {
  const changes: { userId: string; before: number; after: number }[] = [];
  await tx(async (c) => {
    const g = await hostGame(c, hostId, gameId);
    if (g.status === 'DONE') throw conflict('The result is already recorded', 'PICKUP_DONE');
    if (g.status !== 'OPEN') throw conflict('This game was cancelled', 'PICKUP_CLOSED');
    if (new Date(g.starts_at).getTime() > Date.now()) throw badRequest('The game has not started yet');
    const ps = (await c.query(
      `SELECT pp.user_id AS id, pp.team, COALESCE(r.rating, ${START_RATING}) AS rating, COALESCE(r.games, 0) AS games
       FROM pickup_players pp LEFT JOIN player_ratings r ON r.user_id = pp.user_id AND r.sport_id = $2 WHERE pp.game_id = $1`, [gameId, g.sport_id])).rows;
    if (ps.length < MIN_RATED_PLAYERS) throw badRequest(`Ratings need at least ${MIN_RATED_PLAYERS} players`);
    if (ps.some((p: any) => !p.team)) throw badRequest('Balance the teams first');
    const A = ps.filter((p: any) => p.team === 'A'), B = ps.filter((p: any) => p.team === 'B');
    const avg = (t: any[]) => t.reduce((s, p) => s + Number(p.rating), 0) / t.length;
    const ra = avg(A), rb = avg(B);
    const scoreA = result === 'A' ? 1 : result === 'B' ? 0 : 0.5;
    await c.query(`UPDATE pickup_games SET status = 'DONE', result = $2 WHERE id = $1`, [gameId, result]);
    for (const p of ps) {
      const mine = p.team === 'A';
      const delta = eloDelta(Number(p.rating), Number(p.games), mine ? ra : rb, mine ? rb : ra, (mine ? scoreA : 1 - scoreA) as 0 | 0.5 | 1);
      const after = clampRating(Number(p.rating) + delta);
      await c.query(
        `INSERT INTO player_ratings (user_id, sport_id, rating, games) VALUES ($1,$2,$3,1)
         ON CONFLICT (user_id, sport_id) DO UPDATE SET rating = $3, games = player_ratings.games + 1, updated_at = now()`, [p.id, g.sport_id, after]);
      changes.push({ userId: p.id, before: Number(p.rating), after });
      await notify(c, p.id, 'RATING_CHANGED', 'Your rating changed', `${Number(p.rating)} to ${after} after "${g.title}"`, { gameId });
    }
  });
  return { ...(await getPickup(gameId, hostId)), ratingChanges: changes };
}

export async function ratingsFor(userId: string) {
  const r = await pool.query(
    `SELECT s.slug, s.name, r.rating, r.games FROM player_ratings r JOIN sports s ON s.id = r.sport_id WHERE r.user_id = $1 ORDER BY r.games DESC, s.name`, [userId]);
  return { ratings: r.rows.map((x: any) => ({ sport: { slug: x.slug, name: x.name }, rating: x.rating, games: x.games, provisional: x.games < 10 })) };
}
