import { pool, tx } from '../config/db.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { requireVerifiedEmail } from './emailVerificationService.js';

export interface ClubInput { kind: 'CLUB' | 'SOCIETY'; name: string; sport?: string; city: string; area: string; description?: string }
const MAX_MEMBERS_SHOWN = 30;

const SELECT = `
  SELECT c.id, c.kind, c.name, c.city, c.area, c.description, c.owner_id, c.created_at, s.slug AS sport_slug, s.name AS sport_name,
         u.full_name AS owner_name, (SELECT count(*)::int FROM club_members m WHERE m.club_id = c.id) AS members
  FROM clubs c LEFT JOIN sports s ON s.id = c.sport_id JOIN users u ON u.id = c.owner_id`;
const shape = (r: any, userId?: string) => ({
  id: r.id, kind: r.kind, name: r.name, city: r.city, area: r.area, description: r.description, members: r.members, createdAt: r.created_at,
  sport: r.sport_slug ? { slug: r.sport_slug, name: r.sport_name } : null, ownerName: r.owner_name, isOwner: !!userId && r.owner_id === userId,
});

export async function createClub(userId: string, i: ClubInput) {
  await requireVerifiedEmail(userId);
  let sportId: number | null = null;
  if (i.sport) {
    const sp = await pool.query(`SELECT id FROM sports WHERE slug = $1 AND is_active`, [i.sport.toLowerCase()]);
    if (!sp.rowCount) throw badRequest('Unknown sport');
    sportId = sp.rows[0].id;
  }
  const id = await tx(async (c) => {
    // a person may own at most 5 active clubs, which stops spam
    const owned = (await c.query(`SELECT count(*)::int AS n FROM clubs WHERE owner_id = $1 AND is_active`, [userId])).rows[0].n;
    if (owned >= 5) throw conflict('You can run up to 5 clubs', 'CLUB_LIMIT');
    try {
      const r = await c.query(`INSERT INTO clubs (owner_id, kind, name, sport_id, city, area, description) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [userId, i.kind, i.name, sportId, i.city, i.area, i.description ?? null]);
      await c.query(`INSERT INTO club_members (club_id, user_id, role) VALUES ($1,$2,'OWNER')`, [r.rows[0].id, userId]);
      return r.rows[0].id as string;
    } catch (e: any) {
      if (e?.code === '23505') throw conflict('A club with that name already exists in this city', 'CLUB_NAME_TAKEN');
      throw e;
    }
  });
  return getClub(id, userId);
}

export async function listClubs(f: { sport?: string; city?: string; kind?: string; q?: string }, userId?: string) {
  const where = [`c.is_active`]; const args: unknown[] = [];
  if (f.sport) { args.push(f.sport.toLowerCase()); where.push(`s.slug = $${args.length}`); }
  if (f.city) { args.push(f.city); where.push(`lower(c.city) = lower($${args.length})`); }
  if (f.kind === 'CLUB' || f.kind === 'SOCIETY') { args.push(f.kind); where.push(`c.kind = $${args.length}`); }
  if (f.q) { args.push(`%${f.q.replace(/[%_\\]/g, '')}%`); where.push(`(c.name ILIKE $${args.length} OR c.area ILIKE $${args.length})`); }
  const r = await pool.query(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY members DESC, c.created_at DESC LIMIT 50`, args);
  const rows = r.rows.map((x) => ({ ...shape(x, userId), isMember: false }));
  if (userId && rows.length) {
    const mine = await pool.query(`SELECT club_id FROM club_members WHERE user_id = $1 AND club_id = ANY($2::uuid[])`, [userId, rows.map((x) => x.id)]);
    const set = new Set(mine.rows.map((m) => m.club_id)); rows.forEach((x) => { x.isMember = set.has(x.id); });
  }
  return rows;
}

export async function getClub(id: string, userId?: string) {
  const r = await pool.query(`${SELECT} WHERE c.id = $1 AND c.is_active`, [id]);
  if (!r.rowCount) throw notFound('Club not found');
  const m = await pool.query(`SELECT m.user_id, m.role, u.full_name FROM club_members m JOIN users u ON u.id = m.user_id WHERE m.club_id = $1 ORDER BY (m.role = 'OWNER') DESC, m.joined_at LIMIT ${MAX_MEMBERS_SHOWN}`, [id]);
  return { ...shape(r.rows[0], userId), isMember: !!userId && (await pool.query(`SELECT 1 FROM club_members WHERE club_id = $1 AND user_id = $2`, [id, userId])).rowCount === 1,
    memberList: m.rows.map((x) => ({ userId: x.user_id, name: x.full_name, role: x.role })) };
}

export async function joinClub(userId: string, id: string) {
  const c = await pool.query(`SELECT id FROM clubs WHERE id = $1 AND is_active`, [id]);
  if (!c.rowCount) throw notFound('Club not found');
  const r = await pool.query(`INSERT INTO club_members (club_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [id, userId]);
  if (!r.rowCount) throw conflict('You are already a member', 'ALREADY_MEMBER');
  return getClub(id, userId);
}

export async function leaveClub(userId: string, id: string) {
  const m = await pool.query(`SELECT role FROM club_members WHERE club_id = $1 AND user_id = $2`, [id, userId]);
  if (!m.rowCount) throw notFound('You are not a member of this club');
  if (m.rows[0].role === 'OWNER') throw conflict('The owner cannot leave. Close the club instead.', 'OWNER_CANNOT_LEAVE');
  await pool.query(`DELETE FROM club_members WHERE club_id = $1 AND user_id = $2`, [id, userId]);
  return getClub(id, userId);
}

export async function closeClub(userId: string, role: string, id: string) {
  const c = await pool.query(`SELECT owner_id FROM clubs WHERE id = $1 AND is_active`, [id]);
  if (!c.rowCount) throw notFound('Club not found');
  if (c.rows[0].owner_id !== userId && role !== 'ADMIN') throw forbidden('Only the owner can close this club');
  await pool.query(`UPDATE clubs SET is_active = false WHERE id = $1`, [id]);
  return { closed: true };
}
