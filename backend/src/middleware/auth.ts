import type { RequestHandler } from 'express';
import { pool } from '../config/db.js';
import { forbidden, unauthorized } from '../utils/errors.js';
import { verifyAccessToken, type Role } from '../services/tokens.js';
import { isTest } from '../config/env.js';

declare global {
  namespace Express {
    interface Request { auth?: { userId: string; role: Role } }
  }
}

// Account status/role is re-checked against the database, but remembered for a few seconds per process so a busy user
// does not cost one extra query on every API call. Suspensions and role changes made on THIS server take effect instantly
// (invalidateAuthCache); on other servers within AUTH_CACHE_MS.
let AUTH_CACHE_MS = isTest ? 0 : 5_000;
interface Cached { at: number; role: Role; status: string; touched: number }
const authCache = new Map<string, Cached>();
export const invalidateAuthCache = (userId?: string) => { if (userId) authCache.delete(userId); else authCache.clear(); };
/** Tests only: lets a test turn the short account cache on to prove invalidation works. */
export const setAuthCacheTtlForTests = (ms: number) => { AUTH_CACHE_MS = ms; authCache.clear(); };

async function accountOf(userId: string): Promise<Cached | null> {
  const hit = authCache.get(userId);
  if (hit && Date.now() - hit.at < AUTH_CACHE_MS) return hit;
  const r = await pool.query(`SELECT role, status, last_seen_at FROM users WHERE id = $1`, [userId]);
  const u = r.rows[0];
  if (!u) { authCache.delete(userId); return null; }
  const entry: Cached = { at: Date.now(), role: u.role, status: u.status, touched: u.last_seen_at ? new Date(u.last_seen_at).getTime() : 0 };
  if (authCache.size >= 20_000) authCache.clear(); // bounded memory
  authCache.set(userId, entry);
  return entry;
}

// Verifies the bearer token, then re-checks the account so suspensions and role changes take effect quickly.
export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) throw unauthorized();
    let claims;
    try { claims = verifyAccessToken(h.slice(7)); } catch { throw unauthorized('Session expired. Please log in again'); }
    const u = await accountOf(claims.sub);
    if (!u) throw unauthorized();
    if (u.status === 'SUSPENDED') throw forbidden('This account has been suspended');
    req.auth = { userId: claims.sub, role: u.role };
    // Powers the "online now" list. Throttled to one write per minute per user.
    if (Date.now() - u.touched > 60_000) {
      u.touched = Date.now();
      pool.query(`UPDATE users SET last_seen_at = now() WHERE id = $1`, [claims.sub]).catch(() => {});
    }
    next();
  } catch (e) { next(e); }
};

export const requireRole = (...roles: Role[]): RequestHandler => (req, _res, next) => {
  if (!req.auth) return next(unauthorized());
  if (!roles.includes(req.auth.role)) return next(forbidden());
  next();
};

// Attaches req.auth when a valid token is present, but never rejects the request.
export const optionalAuth: RequestHandler = (req, res, next) => {
  if (!req.headers.authorization) return next();
  requireAuth(req, res, (err?: unknown) => (err ? next() : next()));
};
