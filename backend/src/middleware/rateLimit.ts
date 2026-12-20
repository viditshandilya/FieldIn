import type { Request } from 'express';
import rateLimit, { type ClientRateLimitInfo, type Options, type Store } from 'express-rate-limit';
import { createClient } from 'redis';
import { env, isTest } from '../config/env.js';
import { logger } from '../config/logger.js';
import { verifyAccessToken } from '../services/tokens.js';
import { normalizeMobile } from '../utils/sanitize.js';

const handler = (_req: any, res: any) =>
  res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' } });

// With REDIS_URL set, limits are shared by every worker/server (a per-process counter lets an attacker multiply their quota by the server count).
// SAFETY RULE: a rate limiter must never take the site down. The store only talks to Redis while it is connected; if it is not,
// it throws, and `passOnStoreError` lets the request through (fail open). Reconnects back off and errors are logged at most once a minute.
const redis = env.REDIS_URL && !isTest
  ? createClient({ url: env.REDIS_URL, socket: { reconnectStrategy: (tries) => Math.min(tries * 1000, 30_000) } })
  : null;
let lastRedisLog = 0;
const noteRedisError = (e: unknown) => { if (Date.now() - lastRedisLog > 60_000) { lastRedisLog = Date.now(); logger.error({ err: (e as Error)?.message }, 'redis rate-limit store unavailable (limits fail open)'); } };
if (redis) { redis.on('error', noteRedisError); redis.connect().catch(() => {}); }

class SafeRedisStore implements Store {
  windowMs = 60_000;
  constructor(public prefix: string) {}
  init(options: Options) { this.windowMs = options.windowMs; }
  // Fail open quietly: if Redis is down the request is simply allowed (one hit), with no per-request error or log line.
  private open(): ClientRateLimitInfo { return { totalHits: 1, resetTime: new Date(Date.now() + this.windowMs) }; }
  async increment(key: string): Promise<ClientRateLimitInfo> {
    if (!redis?.isReady) return this.open();
    try {
      const k = this.prefix + key;
      const hits = await redis.incr(k);
      let ttl = await redis.pTTL(k);
      if (ttl < 0) { await redis.pExpire(k, this.windowMs); ttl = this.windowMs; } // first hit, or a key that lost its expiry
      return { totalHits: hits, resetTime: new Date(Date.now() + ttl) };
    } catch (e) { noteRedisError(e); return this.open(); }
  }
  async decrement(key: string) { try { if (redis?.isReady) await redis.decr(this.prefix + key); } catch (e) { noteRedisError(e); } }
  async resetKey(key: string) { try { if (redis?.isReady) await redis.del(this.prefix + key); } catch (e) { noteRedisError(e); } }
}
const store = (name: string) => redis ? new SafeRedisStore(`rl:${name}:`) : undefined;

/** The user id inside a VALID access token (signature checked, no DB), or null. */
function userOf(req: Request): string | null {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  try { return verifyAccessToken(h.slice(7)).sub; } catch { return null; }
}

/** Bucket for the global limiter: the verified user when there is one, otherwise the IP address. */
export const limiterKey = (req: Request) => { const u = userOf(req); return u ? `u:${u}` : `ip:${req.ip}`; };

/**
 * Logged-in users are counted per USER, everyone else per IP. Mobile carriers (CGNAT), campuses and cafes put hundreds of
 * real people behind one IP; counting by IP alone would lock them all out together. A forged token cannot pick its own
 * bucket because the signature is verified first.
 */
export const globalLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: (req) => (userOf(req) ? env.RATE_LIMIT_USER_MAX : env.RATE_LIMIT_MAX),
  keyGenerator: limiterKey,
  standardHeaders: 'draft-7', legacyHeaders: false, handler, skip: () => isTest,
  store: store('global'),
});

// Credential endpoints by IP (brute-force / signup spam). Generous enough for a campus on one Wi-Fi.
export const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7', legacyHeaders: false, handler,
  skip: () => isTest && !process.env.TEST_ENABLE_AUTH_LIMIT,
  store: store('auth'),
});

/**
 * Wrong-password attempts per ACCOUNT, whatever IP they come from: a botnet guessing one person's password gets
 * LOGIN_FAIL_MAX tries in total, not LOGIN_FAIL_MAX per IP. Successful logins are not counted.
 */
export const accountKey = (req: Request) => {
  const id = String(req.body?.identifier ?? '').trim().toLowerCase();
  return `acct:${id.includes('@') ? id : normalizeMobile(id)}`;
};
export const loginAccountLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.LOGIN_FAIL_MAX, skipSuccessfulRequests: true,
  keyGenerator: accountKey,
  standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (_req: any, res: any) => res.status(429).json({ error: { code: 'ACCOUNT_LOCKED', message: 'Too many wrong passwords for this account. Try again in a few minutes.' } }),
  skip: () => isTest && !process.env.TEST_ENABLE_AUTH_LIMIT,
  store: store('login'), passOnStoreError: true,
});

/** Expensive endpoints (PDF generation): per user, much lower. Must run AFTER requireAuth. */
export const heavyLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.HEAVY_RATE_LIMIT_MAX,
  keyGenerator: (req) => `heavy:${req.auth?.userId ?? req.ip}`,
  standardHeaders: 'draft-7', legacyHeaders: false, handler,
  skip: () => isTest && !process.env.TEST_ENABLE_AUTH_LIMIT,
  store: store('heavy'), passOnStoreError: true,
});

/** Machine-code attempts: per user, 12 tries per 15 minutes, so guessing codes is pointless. Must run AFTER requireAuth. */
export const rvmLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 12,
  keyGenerator: (req) => `rvm:${req.auth?.userId ?? req.ip}`,
  standardHeaders: 'draft-7', legacyHeaders: false, handler,
  skip: () => isTest && !process.env.TEST_ENABLE_AUTH_LIMIT,
  store: store('rvm'), passOnStoreError: true,
});

/** AI assistant: per logged-in user (or per IP for visitors), AI_USER_LIMIT messages per 10 minutes. Each message can cost real money. */
export const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, limit: (req) => (userOf(req) ? env.AI_USER_LIMIT : Math.max(5, Math.floor(env.AI_USER_LIMIT / 2))),
  keyGenerator: (req) => `ai:${limiterKey(req)}`,
  standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (_req: any, res: any) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'You are asking very quickly. Please wait a few minutes and try again.' } }),
  skip: () => isTest && !process.env.TEST_ENABLE_AUTH_LIMIT,
  store: store('ai'), passOnStoreError: true,
});
