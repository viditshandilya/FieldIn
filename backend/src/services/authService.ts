import { verifyGoogleToken } from './googleService.js';
import crypto from 'node:crypto';
import { AppError } from '../utils/errors.js';
import bcrypt from 'bcrypt'; // native, runs in the libuv thread pool: does NOT block the event loop
import { pool, tx } from '../config/db.js';
import { env } from '../config/env.js';
import { conflict, unauthorized, badRequest, forbidden } from '../utils/errors.js';
import { normalizeMobile } from '../utils/sanitize.js';
import { hashToken, issueRefreshToken, signAccessToken, type Role } from './tokens.js';
import { getUserById, setUserSports } from './userService.js';
import { applyReferral } from './rewardsService.js';

// Dummy hash so login timing is similar whether or not the account exists.
import { withHashSlot } from '../utils/hashQueue.js';

const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', env.BCRYPT_ROUNDS);

// A refresh token that was ROTATED a moment ago may legitimately arrive again: the phone lost the response on a flaky
// network and retried, or two browser tabs refreshed at the same instant. Within this window we hand out a fresh session
// instead of treating it as theft (which would log the real user out). After it, reuse = theft = whole family revoked.
const ROTATION_GRACE_MS = 20_000;

export interface RegisterInput {
  fullName: string; email: string; mobile: string; password: string;
  city: string; area: string; sports: string[]; referralCode?: string; accountType?: 'PLAYER' | 'VENUE_OWNER';
}

async function sessionFor(client: any, userId: string, role: Role, familyId?: string) {
  const refresh = await issueRefreshToken(client, userId, familyId);
  return {
    accessToken: signAccessToken(userId, role),
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expires.toISOString(),
  };
}

export async function register(input: RegisterInput) {
  const hash = await withHashSlot(() => bcrypt.hash(input.password, env.BCRYPT_ROUNDS));
  const result = await tx(async (client) => {
    const dup = await client.query(`SELECT email, mobile FROM users WHERE email = $1 OR mobile = $2`, [input.email, input.mobile]);
    if (dup.rowCount) {
      throw conflict(dup.rows[0].email.toLowerCase() === input.email ? 'An account with this email already exists' : 'An account with this mobile number already exists', 'ACCOUNT_EXISTS');
    }
    const u = await client.query(
      `INSERT INTO users (email, mobile, password_hash, full_name, role) VALUES ($1,$2,$3,$4,$5) RETURNING id, role`,
      [input.email, input.mobile, hash, input.fullName, input.accountType === 'VENUE_OWNER' ? 'VENUE_OWNER' : 'PLAYER'],
    );
    const { id, role } = u.rows[0];
    await client.query(`INSERT INTO profiles (user_id, city, area) VALUES ($1,$2,$3)`, [id, input.city, input.area]);
    await setUserSports(client, id, input.sports);
    if (input.referralCode) await applyReferral(client, id, input.referralCode);
    const session = await sessionFor(client, id, role);
    return { id, session };
  });
  return { user: await getUserById(result.id), ...result.session };
}

export async function googleLogin(token: string) {
  const g = await verifyGoogleToken(token);
  const row = (await pool.query(`SELECT id, role, status, email_verified_at FROM users WHERE email = $1`, [g.email])).rows[0];
  if (!row) throw new AppError(404, 'NO_ACCOUNT', 'No account uses this Google email yet. Please create one first.');
  if (row.status === 'SUSPENDED') throw forbidden('This account has been suspended');
  const session = await tx(async (client) => {
    if (!row.email_verified_at) {
      // Nobody has proved they own this email before, so whoever set the old password loses access (stops account pre-hijacking).
      const random = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), env.BCRYPT_ROUNDS);
      await client.query(`UPDATE users SET password_hash = $2, email_verified_at = now() WHERE id = $1`, [row.id, random]);
      await client.query(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [row.id]);
    }
    await client.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [row.id]);
    return sessionFor(client, row.id, row.role);
  });
  return { user: await getUserById(row.id), ...session };
}

export async function login(identifier: string, password: string) {
  const isEmail = identifier.includes('@');
  const key = isEmail ? identifier.toLowerCase() : normalizeMobile(identifier);
  const r = await pool.query(
    `SELECT id, password_hash, role, status FROM users WHERE ${isEmail ? 'email' : 'mobile'} = $1`, [key]);
  const row = r.rows[0];
  const ok = await withHashSlot(() => bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH));
  if (!row || !ok) throw unauthorized('Invalid email/mobile or password');
  if (row.status === 'SUSPENDED') throw forbidden('This account has been suspended');

  const session = await tx(async (client) => {
    await client.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [row.id]);
    return sessionFor(client, row.id, row.role);
  });
  return { user: await getUserById(row.id), ...session };
}

export async function refresh(presented: string) {
  const out = await tx(async (client) => {
    const r = await client.query(
      `SELECT rt.id, rt.user_id, rt.family_id, rt.revoked_at, rt.rotated_at, rt.expires_at, u.role, u.status
       FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id
       WHERE rt.token_hash = $1 FOR UPDATE OF rt`, [hashToken(presented)]);
    const row = r.rows[0];
    if (!row) return { error: unauthorized('Invalid refresh token') };
    if (new Date(row.expires_at) < new Date()) return { error: unauthorized('Session expired. Please log in again') };
    if (row.status === 'SUSPENDED') return { error: forbidden('This account has been suspended') };
    if (row.revoked_at) {
      const justRotated = row.rotated_at && Date.now() - new Date(row.rotated_at).getTime() < ROTATION_GRACE_MS;
      if (!justRotated) {
        // Logged out, password changed, or a rotated token reused long after rotation: assume theft, kill the whole family.
        await client.query(`UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE family_id = $1`, [row.family_id]);
        return { error: unauthorized('Session expired. Please log in again') };
      }
      // Benign replay: issue a fresh session in the same family (the old token stays revoked, the family keeps working).
      return { session: await sessionFor(client, row.user_id, row.role, row.family_id) };
    }
    await client.query(`UPDATE refresh_tokens SET revoked_at = now(), rotated_at = now() WHERE id = $1`, [row.id]);
    return { session: await sessionFor(client, row.user_id, row.role, row.family_id) };
  });
  if ('error' in out && out.error) throw out.error;
  return out.session!;
}

export async function logout(presented: string) {
  await pool.query(
    // rotated_at = NULL switches the replay grace off for the whole family: a logged-out session must stay dead.
    `UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL
     WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)`,
    [hashToken(presented)]);
}

export async function changePassword(userId: string, current: string, next: string) {
  const r = await pool.query(`SELECT password_hash FROM users WHERE id = $1`, [userId]);
  if (!r.rows[0] || !(await withHashSlot(() => bcrypt.compare(current, r.rows[0].password_hash)))) throw unauthorized('Current password is incorrect');
  const hash = await withHashSlot(() => bcrypt.hash(next, env.BCRYPT_ROUNDS));
  await tx(async (c) => {
    await c.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [userId, hash]);
    await c.query(`UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE user_id = $1`, [userId]);
  });
}
