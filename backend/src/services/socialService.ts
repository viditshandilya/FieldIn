import { pool, tx } from '../config/db.js';
import { badRequest, conflict, forbidden, notFound, tooMany } from '../utils/errors.js';
import { notify } from './notify.js';
import { getResume, statsFor } from './profileService.js';
import { istInstant, isValidDate } from '../utils/time.js';

type Position = { name: string; needed: number; filled: number };

// ---------------- squads ----------------
export interface SquadInput {
  sport: string; title: string; city: string; area: string; date: string; hour: number;
  bookingId?: string; positions: { name: string; needed: number }[];
}

const mapSquad = (x: any) => {
  const positions = x.positions as Position[];
  return {
    id: x.id, captainId: x.captain_id, captainName: x.captain_name, sport: x.sport, sportName: x.sport_name, title: x.title,
    city: x.city, area: x.area, startsAt: x.starts_at, status: x.status, bookingId: x.booking_id,
    positions: positions.map((p) => ({ ...p, open: p.needed - p.filled })),
    openSpots: positions.reduce((a, p) => a + (p.needed - p.filled), 0),
  };
};
const squadSelect = `SELECT sp.*, s.slug AS sport, s.name AS sport_name, u.full_name AS captain_name
  FROM squad_posts sp JOIN sports s ON s.id = sp.sport_id JOIN users u ON u.id = sp.captain_id`;

export async function createSquad(captainId: string, i: SquadInput) {
  if (!isValidDate(i.date)) throw badRequest('date must be YYYY-MM-DD');
  const starts = istInstant(i.date, i.hour);
  if (starts.getTime() <= Date.now()) throw badRequest('That time has already passed');
  const names = i.positions.map((p) => p.name.toLowerCase());
  if (new Set(names).size !== names.length) throw badRequest('Each position can only be listed once');
  const sp = await pool.query(`SELECT id FROM sports WHERE slug = $1 AND is_active`, [i.sport.toLowerCase()]);
  if (!sp.rowCount) throw badRequest('Unknown sport');
  const openSquads = (await pool.query(`SELECT COUNT(*)::int AS n FROM squad_posts WHERE captain_id = $1 AND status = 'OPEN' AND starts_at > now()`, [captainId])).rows[0].n;
  if (openSquads >= MAX_OPEN_SQUADS) throw tooMany(`You already have ${MAX_OPEN_SQUADS} open squads. Close one before posting another.`);
  if (i.bookingId) {
    const b = await pool.query(`SELECT 1 FROM bookings WHERE id = $1 AND host_id = $2 AND status IN ('PENDING_PAYMENT','CONFIRMED')`, [i.bookingId, captainId]);
    if (!b.rowCount) throw badRequest('You can only attach your own active booking');
  }
  const r = await pool.query(
    `INSERT INTO squad_posts (captain_id, booking_id, sport_id, title, city, area, starts_at, positions)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [captainId, i.bookingId ?? null, sp.rows[0].id, i.title, i.city, i.area, starts,
     JSON.stringify(i.positions.map((p) => ({ name: p.name, needed: p.needed, filled: 0 })))]);
  return getSquad(r.rows[0].id, captainId);
}

export async function listSquads(f: { sport?: string; city?: string; area?: string }) {
  const where = [`sp.status = 'OPEN'`, `sp.starts_at > now()`]; const vals: unknown[] = [];
  const add = (sql: string, v: unknown) => { vals.push(v); where.push(sql.replaceAll('?', `$${vals.length}`)); };
  if (f.sport) add(`s.slug = ?`, f.sport.toLowerCase());
  if (f.city) add(`lower(sp.city) = lower(?)`, f.city);
  if (f.area) add(`lower(sp.area) = lower(?)`, f.area);
  const r = await pool.query(`${squadSelect} WHERE ${where.join(' AND ')} ORDER BY sp.starts_at LIMIT 60`, vals);
  return r.rows.map(mapSquad);
}

export async function getSquad(id: string, viewerId: string) {
  const r = await pool.query(`${squadSelect} WHERE sp.id = $1`, [id]);
  if (!r.rows[0]) throw notFound('Squad not found');
  const squad = mapSquad(r.rows[0]);
  const members = await pool.query(`SELECT sm.user_id, sm.position, u.full_name FROM squad_members sm JOIN users u ON u.id = sm.user_id WHERE sm.post_id = $1 ORDER BY sm.joined_at`, [id]);
  const out: any = { ...squad, members: members.rows.map((m) => ({ userId: m.user_id, name: m.full_name, position: m.position })) };
  const mine = await pool.query(`SELECT id, kind, position, status FROM squad_requests WHERE post_id = $1 AND user_id = $2`, [id, viewerId]);
  out.myRequest = mine.rows[0] ?? null;
  if (squad.captainId === viewerId) {
    // The captain sees each requester's full resume before deciding.
    const reqs = await pool.query(`SELECT id, user_id, kind, position, message, status FROM squad_requests WHERE post_id = $1 AND status = 'PENDING' ORDER BY created_at`, [id]);
    out.requests = await Promise.all(reqs.rows.map(async (q) => ({
      id: q.id, kind: q.kind, position: q.position, message: q.message, status: q.status, player: await getResume(q.user_id),
    })));
  }
  return out;
}

export async function requestToJoin(userId: string, postId: string, position: string, message?: string) {
  const reqId = await tx(async (c) => {
    const p = (await c.query(`${squadSelect} WHERE sp.id = $1 FOR UPDATE OF sp`, [postId])).rows[0];
    if (!p) throw notFound('Squad not found');
    if (p.captain_id === userId) throw badRequest('You are the captain of this squad');
    if (p.status !== 'OPEN' || new Date(p.starts_at) <= new Date()) throw conflict('This squad is no longer open', 'SQUAD_CLOSED');
    const pos = (p.positions as Position[]).find((x) => x.name.toLowerCase() === position.toLowerCase());
    if (!pos) throw badRequest('That position is not listed for this squad');
    if (pos.filled >= pos.needed) throw conflict('That position is already filled', 'POSITION_FILLED');
    const plays = await c.query(`SELECT 1 FROM profile_sports ps WHERE ps.user_id = $1 AND ps.sport_id = $2`, [userId, p.sport_id]);
    if (!plays.rowCount) throw forbidden(`Add ${p.sport_name} to your profile sports before requesting to join`);
    const member = await c.query(`SELECT 1 FROM squad_members WHERE post_id = $1 AND user_id = $2`, [postId, userId]);
    if (member.rowCount) throw conflict('You are already in this squad', 'ALREADY_MEMBER');
    const r = await c.query(
      `INSERT INTO squad_requests (post_id, user_id, kind, position, message) VALUES ($1,$2,'REQUEST',$3,$4)
       ON CONFLICT (post_id, user_id) DO UPDATE SET position = EXCLUDED.position, message = EXCLUDED.message, status = 'PENDING', kind = 'REQUEST'
         WHERE squad_requests.status IN ('REJECTED','CANCELLED') RETURNING id`, [postId, userId, pos.name, message ?? null]);
    if (!r.rowCount) throw conflict('You already have a request for this squad', 'REQUEST_EXISTS');
    const u = await c.query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    await notify(c, p.captain_id, 'SQUAD_REQUEST', `${u.rows[0].full_name} wants to join as ${pos.name}`, p.title, { postId, requestId: r.rows[0].id, userId });
    return r.rows[0].id as string;
  });
  return { requestId: reqId, status: 'PENDING' };
}

export const MAX_OPEN_SQUADS = 10;
export const MAX_PENDING_FRIEND_REQUESTS = 50;

/** Adds the player to the squad (row-locked so positions can never be over-filled). */
async function admit(c: any, post: any, userId: string, position: string) {
  const positions = post.positions as Position[];
  const pos = positions.find((x) => x.name.toLowerCase() === position.toLowerCase());
  if (!pos || pos.filled >= pos.needed) throw conflict('That position has just been filled', 'POSITION_FILLED');
  pos.filled += 1;
  const full = positions.every((x) => x.filled >= x.needed);
  await c.query(`UPDATE squad_posts SET positions = $2, status = $3 WHERE id = $1`, [post.id, JSON.stringify(positions), full ? 'FULL' : 'OPEN']);
  await c.query(`INSERT INTO squad_members (post_id, user_id, position) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [post.id, userId, pos.name]);
  if (post.booking_id) {
    await c.query(`INSERT INTO booking_participants (booking_id, user_id, position)
      SELECT $1,$2,$3 WHERE EXISTS (SELECT 1 FROM bookings WHERE id = $1 AND status IN ('PENDING_PAYMENT','CONFIRMED')) ON CONFLICT DO NOTHING`, [post.booking_id, userId, pos.name]);
  }
  // Tell everyone already in the squad who just joined, with their resume headline.
  // Uses THIS transaction's connection: asking the pool for a second one while holding one can deadlock when the pool is busy.
  const who = (await c.query(`SELECT u.full_name, p.skill_level FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [userId])).rows[0];
  const st = await statsFor(userId, c);
  const others = await c.query(`SELECT user_id FROM squad_members WHERE post_id = $1 AND user_id <> $2`, [post.id, userId]);
  const headline = `${who.skill_level} · ${st.gamesPlayed} games · trust ${st.trustScore}`;
  for (const o of [{ user_id: post.captain_id }, ...others.rows]) {
    if (o.user_id !== userId) await notify(c, o.user_id, 'SQUAD_JOINED', `${who.full_name} joined as ${pos.name}`, headline, { postId: post.id, userId });
  }
}

export async function decideRequest(captainId: string, requestId: string, accept: boolean) {
  await tx(async (c) => {
    const q = (await c.query(`SELECT * FROM squad_requests WHERE id = $1 FOR UPDATE`, [requestId])).rows[0];
    if (!q || q.kind !== 'REQUEST') throw notFound('Request not found');
    const post = (await c.query(`SELECT * FROM squad_posts WHERE id = $1 FOR UPDATE`, [q.post_id])).rows[0];
    if (post.captain_id !== captainId) throw forbidden('Only the captain can decide');
    if (q.status !== 'PENDING') throw conflict('This request was already handled', 'ALREADY_DECIDED');
    if (accept) {
      await admit(c, post, q.user_id, q.position);
      await c.query(`UPDATE squad_requests SET status = 'ACCEPTED' WHERE id = $1`, [requestId]);
      await notify(c, q.user_id, 'REQUEST_ACCEPTED', `You're in: ${post.title}`, `Position: ${q.position}`, { postId: post.id });
    } else {
      await c.query(`UPDATE squad_requests SET status = 'REJECTED' WHERE id = $1`, [requestId]);
      await notify(c, q.user_id, 'REQUEST_DECLINED', `Request declined: ${post.title}`, '', { postId: post.id });
    }
  });
  return { status: accept ? 'ACCEPTED' : 'REJECTED' };
}

export async function invitePlayer(captainId: string, postId: string, userId: string, position: string) {
  await tx(async (c) => {
    const post = (await c.query(`SELECT * FROM squad_posts WHERE id = $1 FOR UPDATE`, [postId])).rows[0];
    if (!post) throw notFound('Squad not found');
    if (post.captain_id !== captainId) throw forbidden('Only the captain can invite');
    if (post.status !== 'OPEN') throw conflict('This squad is no longer open', 'SQUAD_CLOSED');
    const pos = (post.positions as Position[]).find((x) => x.name.toLowerCase() === position.toLowerCase());
    if (!pos || pos.filled >= pos.needed) throw badRequest('That position is not open');
    const u = await c.query(`SELECT 1 FROM users WHERE id = $1 AND status = 'ACTIVE'`, [userId]);
    if (!u.rowCount || userId === captainId) throw badRequest('Invalid player');
    const r = await c.query(
      `INSERT INTO squad_requests (post_id, user_id, kind, position) VALUES ($1,$2,'INVITE',$3)
       ON CONFLICT (post_id, user_id) DO UPDATE SET position = EXCLUDED.position, status = 'PENDING', kind = 'INVITE'
         WHERE squad_requests.status IN ('REJECTED','CANCELLED') RETURNING id`, [postId, userId, pos.name]);
    if (!r.rowCount) throw conflict('This player already has a pending request or invite', 'REQUEST_EXISTS');
    const cap = await c.query(`SELECT full_name FROM users WHERE id = $1`, [captainId]);
    await notify(c, userId, 'SQUAD_INVITE', `${cap.rows[0].full_name} invited you to ${post.title}`, `Position: ${pos.name}`, { postId, requestId: r.rows[0].id });
  });
  return { status: 'INVITED' };
}

export async function respondInvite(userId: string, requestId: string, accept: boolean) {
  await tx(async (c) => {
    const q = (await c.query(`SELECT * FROM squad_requests WHERE id = $1 FOR UPDATE`, [requestId])).rows[0];
    if (!q || q.kind !== 'INVITE' || q.user_id !== userId) throw notFound('Invite not found');
    if (q.status !== 'PENDING') throw conflict('This invite was already answered', 'ALREADY_DECIDED');
    const post = (await c.query(`SELECT * FROM squad_posts WHERE id = $1 FOR UPDATE`, [q.post_id])).rows[0];
    if (accept) {
      if (post.status !== 'OPEN') throw conflict('This squad is no longer open', 'SQUAD_CLOSED');
      await admit(c, post, userId, q.position);
      await c.query(`UPDATE squad_requests SET status = 'ACCEPTED' WHERE id = $1`, [requestId]);
    } else {
      await c.query(`UPDATE squad_requests SET status = 'REJECTED' WHERE id = $1`, [requestId]);
      await notify(c, post.captain_id, 'INVITE_DECLINED', 'An invited player declined', post.title, { postId: post.id });
    }
  });
  return { status: accept ? 'ACCEPTED' : 'REJECTED' };
}

export async function closeSquad(captainId: string, postId: string) {
  const r = await pool.query(`UPDATE squad_posts SET status = 'CLOSED' WHERE id = $1 AND captain_id = $2 RETURNING id`, [postId, captainId]);
  if (!r.rowCount) throw notFound('Squad not found');
  await pool.query(`UPDATE squad_requests SET status = 'CANCELLED' WHERE post_id = $1 AND status = 'PENDING'`, [postId]);
}

export async function mySquads(userId: string) {
  const r = await pool.query(
    `${squadSelect} WHERE sp.captain_id = $1 OR EXISTS (SELECT 1 FROM squad_members sm WHERE sm.post_id = sp.id AND sm.user_id = $1)
     ORDER BY sp.starts_at DESC LIMIT 50`, [userId]);
  const inbox = await pool.query(
    `SELECT q.id, q.kind, q.position, q.status, sp.id AS post_id, sp.title, u.full_name AS captain_name
     FROM squad_requests q JOIN squad_posts sp ON sp.id = q.post_id JOIN users u ON u.id = sp.captain_id
     WHERE q.user_id = $1 ORDER BY q.created_at DESC LIMIT 50`, [userId]);
  return {
    squads: r.rows.map((x) => ({ ...mapSquad(x), role: x.captain_id === userId ? 'CAPTAIN' : 'MEMBER' })),
    myRequests: inbox.rows.map((q) => ({ id: q.id, kind: q.kind, position: q.position, status: q.status, postId: q.post_id, title: q.title, captainName: q.captain_name })),
  };
}

// ---------------- friends ----------------
export async function sendFriendRequest(userId: string, otherId: string) {
  if (userId === otherId) throw badRequest('You cannot add yourself');
  const u = await pool.query(`SELECT 1 FROM users WHERE id = $1 AND status = 'ACTIVE'`, [otherId]);
  if (!u.rowCount) throw notFound('Player not found');
  const pending = (await pool.query(`SELECT COUNT(*)::int AS n FROM friendships WHERE requester_id = $1 AND status = 'PENDING'`, [userId])).rows[0].n;
  if (pending >= MAX_PENDING_FRIEND_REQUESTS) throw tooMany('You have too many friend requests waiting. Wait for replies before sending more.');
  const ex = await pool.query(
    `SELECT id, status, requester_id FROM friendships WHERE (requester_id = $1 AND addressee_id = $2) OR (requester_id = $2 AND addressee_id = $1)`, [userId, otherId]);
  if (ex.rows[0]) {
    if (ex.rows[0].status === 'ACCEPTED') throw conflict('You are already friends', 'ALREADY_FRIENDS');
    if (ex.rows[0].requester_id === userId) throw conflict('Request already sent', 'REQUEST_EXISTS');
    // They already asked us: sending a request back is the same as accepting.
    return acceptFriend(userId, ex.rows[0].id);
  }
  const r = await pool.query(`INSERT INTO friendships (requester_id, addressee_id) VALUES ($1,$2) RETURNING id`, [userId, otherId]);
  // Per product rule: the other person is only notified once they accept (they see it in their requests list).
  return { id: r.rows[0].id, status: 'PENDING' };
}

export async function acceptFriend(userId: string, friendshipId: string) {
  await tx(async (c) => {
    const f = (await c.query(`SELECT * FROM friendships WHERE id = $1 AND addressee_id = $2 FOR UPDATE`, [friendshipId, userId])).rows[0];
    if (!f) throw notFound('Friend request not found');
    if (f.status === 'ACCEPTED') return;
    await c.query(`UPDATE friendships SET status = 'ACCEPTED' WHERE id = $1`, [friendshipId]);
    const me = await c.query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    await notify(c, f.requester_id, 'FRIEND_ACCEPTED', `${me.rows[0].full_name} accepted your friend request`, '', { userId });
  });
  return { status: 'ACCEPTED' };
}

export async function declineFriend(userId: string, friendshipId: string) {
  const r = await pool.query(`DELETE FROM friendships WHERE id = $1 AND (addressee_id = $2 OR requester_id = $2) RETURNING id`, [friendshipId, userId]);
  if (!r.rowCount) throw notFound('Friend request not found');
}

export async function listFriends(userId: string) {
  const r = await pool.query(
    `SELECT f.id, f.status, f.requester_id, u.id AS other_id, u.full_name, u.last_seen_at, p.city, p.area
     FROM friendships f JOIN users u ON u.id = CASE WHEN f.requester_id = $1 THEN f.addressee_id ELSE f.requester_id END
     JOIN profiles p ON p.user_id = u.id WHERE f.requester_id = $1 OR f.addressee_id = $1 ORDER BY u.full_name`, [userId]);
  const map = (x: any) => ({ friendshipId: x.id, userId: x.other_id, name: x.full_name, city: x.city, area: x.area,
    online: !!x.last_seen_at && Date.now() - new Date(x.last_seen_at).getTime() < 5 * 60_000 });
  return {
    friends: r.rows.filter((x) => x.status === 'ACCEPTED').map(map),
    incoming: r.rows.filter((x) => x.status === 'PENDING' && x.requester_id !== userId).map(map),
    outgoing: r.rows.filter((x) => x.status === 'PENDING' && x.requester_id === userId).map(map),
  };
}

// ---------------- notifications ----------------
export async function listNotifications(userId: string) {
  const r = await pool.query(`SELECT id, type, title, body, data, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 50`, [userId]);
  const unread = await pool.query(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [userId]);
  return { unread: unread.rows[0].n, notifications: r.rows.map((x) => ({ id: x.id, type: x.type, title: x.title, body: x.body, data: x.data, read: !!x.read_at, createdAt: x.created_at })) };
}
export async function markRead(userId: string, id?: number) {
  await pool.query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL ${id ? 'AND id = $2' : ''}`, id ? [userId, id] : [userId]);
}
