import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { pool, tx } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { getEmailProvider } from '../providers/email.js';
import { withHashSlot } from '../utils/hashQueue.js';

const TOKEN_TTL_MS = 60 * 60_000;   // a reset link works for 1 hour
const MIN_GAP_SECONDS = 60;          // one email per minute per account
const MAX_PER_DAY = 5;
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function resetEmail(fullName: string, link: string) {
  const first = fullName.trim().split(/\s+/)[0] || 'there';
  const text = `Hi ${first},\n\nSomeone asked to reset the password for your FieldIn account. To choose a new password, open this link:\n\n${link}\n\nThe link works for 1 hour and only once. If you did not ask for this, ignore this email. Your password stays the same.\n\nFieldIn`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0F172A">
<h2 style="margin:0 0 12px">Reset your password</h2><p>Hi ${esc(first)},</p>
<p>Tap the button to choose a new password for your FieldIn account.</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#52E979;color:#04141C;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">Choose a new password</a></p>
<p style="color:#475569;font-size:14px">The button not working? Copy this link into your browser:<br>${esc(link)}</p>
<p style="color:#475569;font-size:14px">The link works for 1 hour and only once. If you did not ask for this, ignore this email. Your password stays the same.</p></div>`;
  return { subject: 'Reset your FieldIn password', text, html };
}

/**
 * Always answers the same way whether or not the email has an account, so nobody can use this form to find out who is registered.
 * Per-account limits (1/minute, 5/day) stop it being used to spam someone's inbox.
 */
export async function requestPasswordReset(emailRaw: string): Promise<void> {
  const email = emailRaw.trim().toLowerCase();
  const u = (await pool.query(`SELECT id, email, full_name, status FROM users WHERE email = $1`, [email])).rows[0];
  if (!u || u.status === 'SUSPENDED') { logger.info('password reset: no email sent (no active account for that address)'); return; }
  const recent = (await pool.query(
    `SELECT count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS day,
            COALESCE(EXTRACT(EPOCH FROM (now() - max(created_at))), 99999)::int AS since_last
     FROM password_resets WHERE user_id = $1`, [u.id])).rows[0];
  if (recent.since_last < MIN_GAP_SECONDS || recent.day >= MAX_PER_DAY) { // same answer as success
    logger.info('password reset: no email sent (limit of 1 a minute or 5 a day reached)'); return;
  }
  const raw = crypto.randomBytes(32).toString('base64url'), hash = sha256(raw);
  await tx(async (c) => {
    await c.query(`UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [u.id]); // only the newest link works
    await c.query(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1,$2,$3)`, [u.id, hash, new Date(Date.now() + TOKEN_TTL_MS)]);
  });
  try {
    await getEmailProvider().send({ to: u.email, ...resetEmail(u.full_name, `${env.PUBLIC_URL.replace(/\/$/, '')}/reset-password?token=${raw}`), idempotencyKey: `reset-${hash.slice(0, 40)}` });
    logger.info('password reset: email handed to the provider');
  } catch (e) {
    await pool.query(`DELETE FROM password_resets WHERE token_hash = $1`, [hash]);
    logger.warn({ err: (e as Error)?.message }, 'password reset email was not sent');
  }
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const invalid = new AppError(400, 'INVALID_TOKEN', 'This reset link is not valid. Ask for a new one and use the newest link.');
  const row = (await pool.query(`SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = $1`, [sha256(token)])).rows[0];
  if (!row || row.used_at) throw invalid;
  if (new Date(row.expires_at).getTime() < Date.now()) throw new AppError(410, 'TOKEN_EXPIRED', 'This reset link has expired. Ask for a new one.');
  const hash = await withHashSlot(() => bcrypt.hash(newPassword, env.BCRYPT_ROUNDS));
  await tx(async (c) => {
    const claimed = await c.query(`UPDATE password_resets SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id`, [row.id]); // two taps at once: only one wins
    if (!claimed.rowCount) throw invalid;
    await c.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [row.user_id, hash]);
    await c.query(`UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, now()), rotated_at = NULL WHERE user_id = $1`, [row.user_id]); // log out every device
  });
}
