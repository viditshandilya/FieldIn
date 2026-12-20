import { pool } from '../config/db.js';
import { AppError, badRequest, forbidden, notFound } from '../utils/errors.js';
import { requireVerifiedEmail } from './emailVerificationService.js';

const MAX_BODY = 1000;
const MSGS_PER_MINUTE = 20;
const NEW_CHATS_PER_DAY = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pairOf = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

async function isBlocked(a: string, b: string) {
  const r = await pool.query(`SELECT 1 FROM user_blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1) LIMIT 1`, [a, b]);
  return !!r.rowCount; // deliberately does not reveal WHICH side blocked
}
async function conversationFor(me: string, id: string) {
  if (!UUID.test(id)) throw notFound('Conversation not found');
  const c = (await pool.query(`SELECT id, user_a, user_b FROM conversations WHERE id = $1`, [id])).rows[0];
  if (!c || (c.user_a !== me && c.user_b !== me)) throw notFound('Conversation not found'); // strangers cannot even tell it exists
  return { id: c.id as string, other: (c.user_a === me ? c.user_b : c.user_a) as string };
}
async function summary(me: string, id: string) {
  const r = (await listConversations(me, id))[0];
  return r;
}

export async function openConversation(me: string, otherId: string) {
  await requireVerifiedEmail(me);
  if (!UUID.test(otherId)) throw notFound('Player not found');
  if (otherId === me) throw badRequest('You cannot message yourself');
  const o = await pool.query(`SELECT id FROM users WHERE id = $1 AND status = 'ACTIVE'`, [otherId]);
  if (!o.rowCount) throw notFound('Player not found');
  if (await isBlocked(me, otherId)) throw forbidden("You can't message this person");
  const [a, b] = pairOf(me, otherId);
  let c = (await pool.query(`SELECT id FROM conversations WHERE user_a = $1 AND user_b = $2`, [a, b])).rows[0];
  if (!c) {
    const today = (await pool.query(`SELECT count(*)::int AS n FROM conversations WHERE started_by = $1 AND created_at > now() - interval '24 hours'`, [me])).rows[0].n;
    if (today >= NEW_CHATS_PER_DAY) throw new AppError(429, 'RATE_LIMITED', 'You have started a lot of new chats today. Please try again tomorrow.');
    c = (await pool.query(`INSERT INTO conversations (user_a, user_b, started_by) VALUES ($1,$2,$3) ON CONFLICT (user_a, user_b) DO UPDATE SET user_a = EXCLUDED.user_a RETURNING id`, [a, b, me])).rows[0];
  }
  return summary(me, c.id);
}

export async function listConversations(me: string, onlyId?: string) {
  const r = await pool.query(
    `SELECT c.id, COALESCE(c.last_message_at, c.created_at) AS updated_at, o.id AS other_id, o.full_name AS other_name,
            (SELECT body FROM chat_messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_body,
            (SELECT count(*)::int FROM chat_messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.id > COALESCE(rd.last_read_id, 0)) AS unread
     FROM conversations c
     JOIN users o ON o.id = CASE WHEN c.user_a = $1 THEN c.user_b ELSE c.user_a END
     LEFT JOIN chat_reads rd ON rd.conversation_id = c.id AND rd.user_id = $1
     WHERE (c.user_a = $1 OR c.user_b = $1) AND ($2::uuid IS NULL OR c.id = $2::uuid)
     ORDER BY COALESCE(c.last_message_at, c.created_at) DESC LIMIT 100`, [me, onlyId ?? null]);
  return r.rows.map((x) => ({ id: x.id as string, updatedAt: x.updated_at, other: { id: x.other_id as string, name: x.other_name as string }, lastMessage: (x.last_body as string | null), unread: x.unread as number }));
}

export async function unreadTotal(me: string) {
  const r = await pool.query(
    `SELECT count(*)::int AS n FROM chat_messages m JOIN conversations c ON c.id = m.conversation_id
     LEFT JOIN chat_reads rd ON rd.conversation_id = c.id AND rd.user_id = $1
     WHERE (c.user_a = $1 OR c.user_b = $1) AND m.sender_id <> $1 AND m.id > COALESCE(rd.last_read_id, 0)`, [me]);
  return r.rows[0].n as number;
}

const shapeMsg = (m: any, me: string) => ({ id: Number(m.id), body: m.body as string, createdAt: m.created_at, mine: m.sender_id === me });

/** `after` = id of the last message the client already has (the poll cursor). Without it, returns the latest 50. */
export async function getMessages(me: string, convId: string, after?: number) {
  const c = await conversationFor(me, convId);
  const rows = after !== undefined && Number.isFinite(after)
    ? (await pool.query(`SELECT id, sender_id, body, created_at FROM chat_messages WHERE conversation_id = $1 AND id > $2 ORDER BY id ASC LIMIT 100`, [c.id, after])).rows
    : (await pool.query(`SELECT * FROM (SELECT id, sender_id, body, created_at FROM chat_messages WHERE conversation_id = $1 ORDER BY id DESC LIMIT 50) t ORDER BY id ASC`, [c.id])).rows;
  const other = (await pool.query(`SELECT id, full_name FROM users WHERE id = $1`, [c.other])).rows[0];
  return { messages: rows.map((m) => shapeMsg(m, me)), other: { id: other.id as string, name: other.full_name as string }, blocked: await isBlocked(me, c.other) };
}

const clean = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

export async function sendMessage(me: string, convId: string, rawBody: string) {
  const c = await conversationFor(me, convId);
  const body = clean(String(rawBody ?? ''));
  if (!body) throw badRequest('Type a message first');
  if (body.length > MAX_BODY) throw badRequest(`Messages can be up to ${MAX_BODY} characters`);
  if (await isBlocked(me, c.other)) throw forbidden("You can't message this person");
  const recent = (await pool.query(`SELECT count(*)::int AS n FROM chat_messages WHERE sender_id = $1 AND created_at > now() - interval '1 minute'`, [me])).rows[0].n;
  if (recent >= MSGS_PER_MINUTE) throw new AppError(429, 'RATE_LIMITED', 'You are sending messages very fast. Please wait a moment.');
  const m = (await pool.query(`INSERT INTO chat_messages (conversation_id, sender_id, body) VALUES ($1,$2,$3) RETURNING id, sender_id, body, created_at`, [c.id, me, body])).rows[0];
  await pool.query(`UPDATE conversations SET last_message_at = $2 WHERE id = $1`, [c.id, m.created_at]);
  await pool.query(`INSERT INTO chat_reads (conversation_id, user_id, last_read_id) VALUES ($1,$2,$3) ON CONFLICT (conversation_id, user_id) DO UPDATE SET last_read_id = GREATEST(chat_reads.last_read_id, EXCLUDED.last_read_id)`, [c.id, me, m.id]);
  return shapeMsg(m, me);
}

export async function markRead(me: string, convId: string) {
  const c = await conversationFor(me, convId);
  await pool.query(
    `INSERT INTO chat_reads (conversation_id, user_id, last_read_id) SELECT $1, $2, COALESCE(max(id), 0) FROM chat_messages WHERE conversation_id = $1
     ON CONFLICT (conversation_id, user_id) DO UPDATE SET last_read_id = GREATEST(chat_reads.last_read_id, EXCLUDED.last_read_id)`, [c.id, me]);
}

export async function blockUser(me: string, otherId: string) {
  if (!UUID.test(otherId)) throw notFound('Player not found');
  if (otherId === me) throw badRequest('You cannot block yourself');
  if (!(await pool.query(`SELECT 1 FROM users WHERE id = $1`, [otherId])).rowCount) throw notFound('Player not found');
  await pool.query(`INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [me, otherId]);
}
export async function unblockUser(me: string, otherId: string) {
  if (!UUID.test(otherId)) throw notFound('Player not found');
  await pool.query(`DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2`, [me, otherId]);
}
