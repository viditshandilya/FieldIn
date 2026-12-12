import { pool, tx } from '../config/db.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { notify } from './notify.js';
import { requireVerifiedEmail } from './emailVerificationService.js';
import { istInstant, isValidDate } from '../utils/time.js';

export interface TournamentInput {
  sport: string; name: string; description?: string; city: string; area: string;
  date: string; hour: number; maxTeams: number; entryFeePaise: number;
}

const SELECT = `
  SELECT t.id, t.name, t.description, t.city, t.area, t.starts_at, t.max_teams, t.entry_fee_paise, t.status, t.organizer_id,
         s.slug AS sport_slug, s.name AS sport_name, u.full_name AS organizer_name,
         (SELECT count(*)::int FROM tournament_teams x WHERE x.tournament_id = t.id) AS teams
  FROM tournaments t JOIN sports s ON s.id = t.sport_id JOIN users u ON u.id = t.organizer_id`;

const shape = (r: any) => ({
  id: r.id, name: r.name, description: r.description, city: r.city, area: r.area, startsAt: r.starts_at,
  maxTeams: r.max_teams, teamsRegistered: r.teams, slotsLeft: Math.max(0, r.max_teams - r.teams),
  entryFeePaise: r.entry_fee_paise, status: r.status, sport: { slug: r.sport_slug, name: r.sport_name }, organizerName: r.organizer_name,
});

export async function createTournament(organizerId: string, i: TournamentInput) {
  await requireVerifiedEmail(organizerId);
  if (!isValidDate(i.date)) throw badRequest('date must be YYYY-MM-DD');
  if (istInstant(i.date, i.hour).getTime() <= Date.now()) throw badRequest('That time has already passed');
  const sp = await pool.query(`SELECT id FROM sports WHERE slug = $1 AND is_active`, [i.sport.toLowerCase()]);
  if (!sp.rowCount) throw badRequest('Unknown sport');
  const r = await pool.query(
    `INSERT INTO tournaments (organizer_id, sport_id, name, description, city, area, starts_at, max_teams, entry_fee_paise)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [organizerId, sp.rows[0].id, i.name, i.description ?? null, i.city, i.area, istInstant(i.date, i.hour), i.maxTeams, i.entryFeePaise]);
  return getTournament(r.rows[0].id, organizerId);
}

export async function listTournaments(f: { sport?: string; city?: string; area?: string }, userId?: string) {
  const where = [`t.status = 'OPEN'`, `t.starts_at > now()`]; const args: unknown[] = [];
  if (f.sport) { args.push(f.sport.toLowerCase()); where.push(`s.slug = $${args.length}`); }
  if (f.city) { args.push(f.city); where.push(`lower(t.city) = lower($${args.length})`); }
  if (f.area) { args.push(`%${f.area}%`); where.push(`t.area ILIKE $${args.length}`); }
  const r = await pool.query(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY t.starts_at ASC LIMIT 50`, args);
  const rows = r.rows.map((x) => ({ ...shape(x), isOrganizer: x.organizer_id === userId, myTeam: null as string | null }));
  if (userId && rows.length) {
    const mine = await pool.query(`SELECT tournament_id, team_name FROM tournament_teams WHERE captain_id = $1 AND tournament_id = ANY($2::uuid[])`, [userId, rows.map((x) => x.id)]);
    for (const m of mine.rows) { const row = rows.find((x) => x.id === m.tournament_id); if (row) row.myTeam = m.team_name; }
  }
  return rows;
}

export async function getTournament(id: string, userId?: string) {
  const r = await pool.query(`${SELECT} WHERE t.id = $1`, [id]);
  if (!r.rowCount) throw notFound('Tournament not found');
  const teams = await pool.query(`SELECT team_name, captain_id FROM tournament_teams WHERE tournament_id = $1 ORDER BY created_at`, [id]);
  const mine = userId ? teams.rows.find((t) => t.captain_id === userId) : undefined;
  return { ...shape(r.rows[0]), teams: teams.rows.map((t) => ({ teamName: t.team_name })), myTeam: mine?.team_name ?? null, isOrganizer: userId === r.rows[0].organizer_id };
}

export async function registerTeam(userId: string, id: string, teamName: string) {
  await tx(async (c) => {
    const t = (await c.query(`SELECT id, status, starts_at, max_teams FROM tournaments WHERE id = $1 FOR UPDATE`, [id])).rows[0]; // lock: serialises concurrent sign-ups
    if (!t) throw notFound('Tournament not found');
    if (t.status !== 'OPEN') throw conflict('This tournament has been cancelled', 'TOURNAMENT_CLOSED');
    if (new Date(t.starts_at).getTime() <= Date.now()) throw conflict('Registration has closed: this tournament has started', 'TOURNAMENT_CLOSED');
    const n = (await c.query(`SELECT count(*)::int AS n FROM tournament_teams WHERE tournament_id = $1`, [id])).rows[0].n;
    if (n >= t.max_teams) throw conflict('This tournament is full', 'TOURNAMENT_FULL');
    try {
      await c.query(`INSERT INTO tournament_teams (tournament_id, captain_id, team_name) VALUES ($1,$2,$3)`, [id, userId, teamName]);
    } catch (e: any) {
      if (e?.code === '23505') {
        if (String(e.constraint).includes('captain')) throw conflict('You have already registered a team here', 'ALREADY_REGISTERED');
        throw conflict('That team name is already taken in this tournament', 'TEAM_NAME_TAKEN');
      }
      throw e;
    }
  });
  return getTournament(id, userId);
}

export async function withdrawTeam(userId: string, id: string) {
  const t = (await pool.query(`SELECT starts_at FROM tournaments WHERE id = $1`, [id])).rows[0];
  if (!t) throw notFound('Tournament not found');
  if (new Date(t.starts_at).getTime() <= Date.now()) throw conflict('This tournament has already started', 'TOURNAMENT_CLOSED');
  const r = await pool.query(`DELETE FROM tournament_teams WHERE tournament_id = $1 AND captain_id = $2`, [id, userId]);
  if (!r.rowCount) throw notFound('You are not registered in this tournament');
  return getTournament(id, userId);
}

export async function cancelTournament(userId: string, role: string, id: string) {
  await tx(async (c) => {
    const t = (await c.query(`SELECT organizer_id, name, status FROM tournaments WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!t) throw notFound('Tournament not found');
    if (t.organizer_id !== userId && role !== 'ADMIN') throw forbidden('Only the organiser can cancel this tournament');
    if (t.status === 'CANCELLED') return;
    await c.query(`UPDATE tournaments SET status = 'CANCELLED' WHERE id = $1`, [id]);
    const caps = await c.query(`SELECT captain_id FROM tournament_teams WHERE tournament_id = $1`, [id]);
    for (const row of caps.rows) await notify(c, row.captain_id, 'TOURNAMENT_CANCELLED', 'Tournament cancelled', `${t.name} was cancelled by the organiser.`, { tournamentId: id });
  });
  return getTournament(id, userId);
}
