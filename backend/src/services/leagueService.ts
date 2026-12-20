import { pool, tx } from '../config/db.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { requireVerifiedEmail } from './emailVerificationService.js';
import { istInstant, isValidDate } from '../utils/time.js';

export interface LeagueInput { sport: string; name: string; description?: string; city: string; area: string; startsOn: string; maxTeams: number }

/** Single round-robin by the circle method: returns rounds of [homeIndex, awayIndex] pairs. Odd team counts get a bye. */
export function roundRobin(n: number): [number, number][][] {
  const ids: (number | null)[] = Array.from({ length: n }, (_, i) => i); if (n % 2) ids.push(null);
  const m = ids.length, rounds: [number, number][][] = [];
  for (let r = 0; r < m - 1; r++) {
    const games: [number, number][] = [];
    for (let i = 0; i < m / 2; i++) { const a = ids[i], b = ids[m - 1 - i]; if (a !== null && b !== null) games.push(r % 2 ? [b, a] : [a, b]); }
    rounds.push(games); ids.splice(1, 0, ids.pop()!); // keep the first team fixed, rotate the rest
  }
  return rounds;
}

export interface Row { teamId: string; teamName: string; played: number; won: number; drawn: number; lost: number; gf: number; ga: number; gd: number; points: number }
export function standings(teams: { id: string; team_name: string }[], matches: any[]): Row[] {
  const t = new Map<string, Row>(teams.map((x) => [x.id, { teamId: x.id, teamName: x.team_name, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 }]));
  for (const m of matches) {
    if (!m.played) continue;
    const h = t.get(m.home_team_id), a = t.get(m.away_team_id); if (!h || !a) continue;
    h.played++; a.played++; h.gf += m.home_score; h.ga += m.away_score; a.gf += m.away_score; a.ga += m.home_score;
    if (m.home_score > m.away_score) { h.won++; h.points += 3; a.lost++; } else if (m.home_score < m.away_score) { a.won++; a.points += 3; h.lost++; } else { h.drawn++; a.drawn++; h.points++; a.points++; }
  }
  const rows = [...t.values()]; rows.forEach((r) => { r.gd = r.gf - r.ga; });
  return rows.sort((x, y) => y.points - x.points || y.gd - x.gd || y.gf - x.gf || x.teamName.localeCompare(y.teamName));
}

const SELECT = `SELECT l.*, s.slug AS sport_slug, s.name AS sport_name, u.full_name AS organizer_name,
  (SELECT count(*)::int FROM league_teams x WHERE x.league_id = l.id) AS teams
  FROM leagues l JOIN sports s ON s.id = l.sport_id JOIN users u ON u.id = l.organizer_id`;
const shape = (r: any, userId?: string) => ({ id: r.id, name: r.name, description: r.description, city: r.city, area: r.area, startsOn: r.starts_on instanceof Date ? r.starts_on.toISOString().slice(0, 10) : String(r.starts_on).slice(0, 10),
  maxTeams: r.max_teams, teamsRegistered: r.teams, slotsLeft: Math.max(0, r.max_teams - r.teams), status: r.status, sport: { slug: r.sport_slug, name: r.sport_name }, organizerName: r.organizer_name, isOrganizer: !!userId && r.organizer_id === userId });

export async function createLeague(userId: string, i: LeagueInput) {
  await requireVerifiedEmail(userId);
  if (!isValidDate(i.startsOn)) throw badRequest('startsOn must be YYYY-MM-DD');
  if (istInstant(i.startsOn, 23).getTime() <= Date.now()) throw badRequest('The start date has already passed');
  const sp = await pool.query(`SELECT id FROM sports WHERE slug = $1 AND is_active`, [i.sport.toLowerCase()]);
  if (!sp.rowCount) throw badRequest('Unknown sport');
  const r = await pool.query(`INSERT INTO leagues (organizer_id, sport_id, name, description, city, area, starts_on, max_teams) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [userId, sp.rows[0].id, i.name, i.description ?? null, i.city, i.area, i.startsOn, i.maxTeams]);
  return getLeague(r.rows[0].id, userId);
}

export async function listLeagues(f: { sport?: string; city?: string }, userId?: string) {
  const where = [`l.status IN ('OPEN','ACTIVE')`]; const args: unknown[] = [];
  if (f.sport) { args.push(f.sport.toLowerCase()); where.push(`s.slug = $${args.length}`); }
  if (f.city) { args.push(f.city); where.push(`lower(l.city) = lower($${args.length})`); }
  const r = await pool.query(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY l.starts_on ASC LIMIT 50`, args);
  return r.rows.map((x) => shape(x, userId));
}

export async function getLeague(id: string, userId?: string) {
  const r = await pool.query(`${SELECT} WHERE l.id = $1`, [id]);
  if (!r.rowCount) throw notFound('League not found');
  const teams = (await pool.query(`SELECT id, team_name, captain_id FROM league_teams WHERE league_id = $1 ORDER BY created_at`, [id])).rows;
  const ms = (await pool.query(`SELECT * FROM league_matches WHERE league_id = $1 ORDER BY round, id`, [id])).rows;
  const name = new Map(teams.map((t) => [t.id, t.team_name]));
  return { ...shape(r.rows[0], userId), myTeam: teams.find((t) => t.captain_id === userId)?.team_name ?? null, teams: teams.map((t) => ({ id: t.id, teamName: t.team_name })),
    table: standings(teams, ms), matches: ms.map((m) => ({ id: m.id, round: m.round, home: name.get(m.home_team_id), away: name.get(m.away_team_id), homeScore: m.home_score, awayScore: m.away_score, played: m.played })) };
}

export async function registerTeam(userId: string, id: string, teamName: string) {
  await tx(async (c) => {
    const l = (await c.query(`SELECT status, max_teams FROM leagues WHERE id = $1 FOR UPDATE`, [id])).rows[0]; // lock: serialises sign-ups
    if (!l) throw notFound('League not found');
    if (l.status !== 'OPEN') throw conflict('Registration is closed for this league', 'LEAGUE_CLOSED');
    if ((await c.query(`SELECT count(*)::int AS n FROM league_teams WHERE league_id = $1`, [id])).rows[0].n >= l.max_teams) throw conflict('This league is full', 'LEAGUE_FULL');
    try { await c.query(`INSERT INTO league_teams (league_id, captain_id, team_name) VALUES ($1,$2,$3)`, [id, userId, teamName]); }
    catch (e: any) {
      if (e?.code === '23505') { if (String(e.constraint).includes('captain')) throw conflict('You have already registered a team here', 'ALREADY_REGISTERED'); throw conflict('That team name is already taken in this league', 'TEAM_NAME_TAKEN'); }
      throw e;
    }
  });
  return getLeague(id, userId);
}

export async function withdrawTeam(userId: string, id: string) {
  await tx(async (c) => {
    const l = (await c.query(`SELECT status FROM leagues WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!l) throw notFound('League not found');
    if (l.status !== 'OPEN') throw conflict('Fixtures are already made, so you cannot withdraw. Ask the organiser.', 'LEAGUE_CLOSED');
    if (!(await c.query(`DELETE FROM league_teams WHERE league_id = $1 AND captain_id = $2`, [id, userId])).rowCount) throw notFound('You have no team in this league');
  });
  return getLeague(id, userId);
}

async function organiserLeague(c: { query: typeof pool.query }, userId: string, role: string, id: string) {
  const l = (await c.query(`SELECT organizer_id, status FROM leagues WHERE id = $1 FOR UPDATE`, [id])).rows[0];
  if (!l) throw notFound('League not found');
  if (l.organizer_id !== userId && role !== 'ADMIN') throw forbidden('Only the organiser can do this');
  return l;
}

export async function startLeague(userId: string, role: string, id: string) {
  await tx(async (c) => {
    const l = await organiserLeague(c as any, userId, role, id);
    if (l.status !== 'OPEN') throw conflict('This league has already started or ended', 'LEAGUE_CLOSED');
    const teams = (await c.query(`SELECT id FROM league_teams WHERE league_id = $1 ORDER BY created_at`, [id])).rows;
    if (teams.length < 2) throw conflict('You need at least 2 teams to start', 'NOT_ENOUGH_TEAMS');
    const rounds = roundRobin(teams.length);
    for (let r = 0; r < rounds.length; r++) for (const [a, b] of rounds[r]) await c.query(`INSERT INTO league_matches (league_id, round, home_team_id, away_team_id) VALUES ($1,$2,$3,$4)`, [id, r + 1, teams[a].id, teams[b].id]);
    await c.query(`UPDATE leagues SET status = 'ACTIVE' WHERE id = $1`, [id]);
  });
  return getLeague(id, userId);
}

export async function recordResult(userId: string, role: string, leagueId: string, matchId: string, homeScore: number, awayScore: number) {
  await tx(async (c) => {
    const l = await organiserLeague(c as any, userId, role, leagueId);
    if (l.status !== 'ACTIVE') throw conflict('Results can only be entered while the league is running', 'LEAGUE_CLOSED');
    const u = await c.query(`UPDATE league_matches SET home_score = $3, away_score = $4, played = true WHERE id = $2 AND league_id = $1`, [leagueId, matchId, homeScore, awayScore]);
    if (!u.rowCount) throw notFound('Match not found');
    if (!(await c.query(`SELECT 1 FROM league_matches WHERE league_id = $1 AND NOT played LIMIT 1`, [leagueId])).rowCount) await c.query(`UPDATE leagues SET status = 'FINISHED' WHERE id = $1`, [leagueId]);
  });
  return getLeague(leagueId, userId);
}

export async function cancelLeague(userId: string, role: string, id: string) {
  await tx(async (c) => {
    const l = await organiserLeague(c as any, userId, role, id);
    if (l.status === 'FINISHED' || l.status === 'CANCELLED') throw conflict('This league has already ended', 'LEAGUE_CLOSED');
    await c.query(`UPDATE leagues SET status = 'CANCELLED' WHERE id = $1`, [id]);
  });
  return getLeague(id, userId);
}
