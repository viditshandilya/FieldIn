import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { pool, tx } from '../config/db.js';
import { AppError, notFound } from '../utils/errors.js';
import { getEmailProvider } from '../providers/email.js';

const TOKEN_TTL_MS = 24 * 3600_000;
const MIN_GAP_SECONDS = 60;       // one email per minute
const MAX_PER_DAY = 5;            // and five per day
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function verificationEmail(fullName: string, link: string) {
  const first = fullName.trim().split(/\s+/)[0] || 'there';
  const text = `Hi ${first},\n\nPlease confirm your email so you can book grounds and join games on FieldIn:\n\n${link}\n\nThis link works for 24 hours. If you did not create a FieldIn account, you can ignore this email.\n\nFieldIn`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0F172A">
<h2 style="margin:0 0 12px">Confirm your email</h2>
<p>Hi ${esc(first)},</p><p>Tap the button to confirm your email so you can book grounds and join games on FieldIn.</p>
<p style="margin:24px 0"><a href="${esc(link)}" style="background:#52E979;color:#04141C;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:bold;display:inline-block">Confirm my email</a></p>
<p style="color:#475569;font-size:14px">The button not working? Copy this link into your browser:<br>${esc(link)}</p>
<p style="color:#475569;font-size:14px">This link works for 24 hours. If you did not create a FieldIn account, you can ignore this email.</p></div>`;
  return { subject: 'Confirm your email for FieldIn', text, html };
}

export async function sendVerificationEmail(userId: string): Promise<{ sent: boolean; alreadyVerified: boolean }> {
  const u = (await pool.query(`SELECT email, full_name, email_verified_at FROM users WHERE id = $1`, [userId])).rows[0];
  if (!u) throw notFound('User not found');
  if (u.email_verified_at) return { sent: false, alreadyVerified: true };

  const recent = (await pool.query(
    `SELECT count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS day,
            COALESCE(EXTRACT(EPOCH FROM (now() - max(created_at))), 99999)::int AS since_last
     FROM email_verifications WHERE user_id = $1`, [userId])).rows[0];
  if (recent.since_last < MIN_GAP_SECONDS) throw new AppError(429, 'RATE_LIMITED', `Please wait ${MIN_GAP_SECONDS - recent.since_last} seconds before asking for another email.`);
  if (recent.day >= MAX_PER_DAY) throw new AppError(429, 'RATE_LIMITED', 'You have asked for too many emails today. Please try again tomorrow, or check your spam folder.');

  const raw = crypto.randomBytes(32).toString('base64url');
  const hash = sha256(raw);
  await tx(async (c) => {
    await c.query(`UPDATE email_verifications SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [userId]); // only the newest link works (old rows are kept so the daily cap can count them)
    await c.query(`INSERT INTO email_verifications (user_id, email, token_hash, expires_at) VALUES ($1,$2,$3,$4)`, [userId, u.email, hash, new Date(Date.now() + TOKEN_TTL_MS)]);
  });
  const msg = verificationEmail(u.full_name, `${env.PUBLIC_URL.replace(/\/$/, '')}/#/verify-email?token=${raw}`);
  try {
    await getEmailProvider().send({ to: u.email, ...msg, idempotencyKey: `verify-${hash.slice(0, 40)}` });
  } catch (e) {
    await pool.query(`DELETE FROM email_verifications WHERE token_hash = $1`, [hash]); // a failed send must not count against the person
    throw e;
  }
  return { sent: true, alreadyVerified: false };
}

/** Called from sign-up: never blocks or fails the registration. */
export function sendVerificationEmailQuietly(userId: string) {
  sendVerificationEmail(userId).catch((e) => logger.warn({ err: e?.message, userId }, 'verification email was not sent at sign-up'));
}

export async function verifyEmailToken(token: string): Promise<{ verified: true; alreadyVerified: boolean }> {
  const row = (await pool.query(
    `SELECT v.id, v.user_id, v.email, v.expires_at, v.used_at, u.email AS current_email, u.email_verified_at
     FROM email_verifications v JOIN users u ON u.id = v.user_id WHERE v.token_hash = $1`, [sha256(token)])).rows[0];
  const invalid = new AppError(400, 'INVALID_TOKEN', 'This link is not valid. Request a new verification email and use the newest link.');
  if (!row || row.email !== row.current_email) throw invalid;
  if (row.used_at) { if (row.email_verified_at) return { verified: true, alreadyVerified: true }; throw invalid; } // clicking twice is harmless
  if (new Date(row.expires_at).getTime() < Date.now()) throw new AppError(410, 'TOKEN_EXPIRED', 'This link has expired. Request a new verification email.');
  await tx(async (c) => {
    await c.query(`UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1`, [row.user_id]);
    await c.query(`UPDATE email_verifications SET used_at = now() WHERE id = $1`, [row.id]);
  });
  return { verified: true, alreadyVerified: false };
}

/** When REQUIRE_VERIFIED_EMAIL=true, booking, listing a venue and hosting a tournament need a confirmed email. */
export async function requireVerifiedEmail(userId: string) {
  if (!env.REQUIRE_VERIFIED_EMAIL) return;
  const r = await pool.query(`SELECT email_verified_at FROM users WHERE id = $1`, [userId]);
  if (!r.rows[0]?.email_verified_at) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Please confirm your email first. We sent you a link, and you can ask for a new one from the banner at the top of the page.');
}
