import { describe, it, expect, afterEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { Pool } from 'pg';
import { api, bearer, book, makeAdmin, makeRole, makeVenue, newUserPayload, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { limiterKey, accountKey } from '../src/middleware/rateLimit.js';
import { signAccessToken } from '../src/services/tokens.js';
import { invalidateAuthCache, setAuthCacheTtlForTests } from '../src/middleware/auth.js';
import { purgeStale } from '../src/services/maintenanceService.js';
import { sweepLapsed } from '../src/services/bookingService.js';
import { runMigrations } from '../src/utils/migrate.js';

const fakeReq = (over: any = {}) => ({ headers: {}, ip: '203.0.113.9', body: {}, ...over }) as any;
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

describe('security: token forgery', () => {
  it('rejects alg=none, a wrong secret, a tampered payload, an expired token and a token for a deleted user', async () => {
    const u = await registerUser();
    const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' +
      Buffer.from(JSON.stringify({ sub: u.user.id, role: 'ADMIN' })).toString('base64url') + '.';
    const wrongSecret = jwt.sign({ role: 'ADMIN' }, 'x'.repeat(40), { subject: u.user.id, algorithm: 'HS256' });
    const expired = jwt.sign({ role: 'PLAYER' }, env.JWT_ACCESS_SECRET, { subject: u.user.id, algorithm: 'HS256', expiresIn: -10 });
    const [h, , s] = u.accessToken.split('.');
    const tampered = `${h}.${Buffer.from(JSON.stringify({ sub: u.user.id, role: 'ADMIN', exp: 9999999999 })).toString('base64url')}.${s}`;
    const ghost = signAccessToken('00000000-0000-4000-8000-000000000000', 'PLAYER');
    for (const t of [none, wrongSecret, expired, tampered, ghost, 'garbage', '']) {
      expect((await api().get('/api/users/me').set(bearer(t))).status, t.slice(0, 20)).toBe(401);
    }
    expect((await api().get('/api/users/me').set(bearer(u.accessToken))).status).toBe(200);
  });

  it('a stale role inside a valid token never grants admin: the role comes from the database', async () => {
    const u = await registerUser();
    const forged = signAccessToken(u.user.id, 'ADMIN'); // correctly signed, but the DB says PLAYER
    expect((await api().get('/api/admin/stats').set(bearer(forged))).status).toBe(403);
  });
});

describe('security: injection', () => {
  const payloads = ["' OR '1'='1", "'; DROP TABLE users; --", '" OR ""="', '1; SELECT pg_sleep(5)--', "%' UNION SELECT password_hash FROM users --", '${7*7}', '{{7*7}}'];

  it('SQL injection payloads in login, search and filters change nothing', async () => {
    const admin = await makeAdmin();
    const before = (await pool.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n;
    for (const p of payloads) {
      const login = await api().post('/api/auth/login').send({ identifier: p, password: p });
      expect([400, 401]).toContain(login.status);
      const search = await api().get('/api/admin/users').query({ search: p }).set(bearer(admin.accessToken));
      expect(search.status).toBe(200);
      expect(JSON.stringify(search.body)).not.toContain('password_hash');
      const venues = await api().get('/api/venues').query({ sport: p, area: p, city: p, q: p });
      expect(venues.status).toBeLessThan(500);
      const slots = await api().get('/api/venues/' + encodeURIComponent(p) + '/slots').query({ date: p });
      expect(slots.status).toBeLessThan(500);
    }
    expect((await pool.query('SELECT COUNT(*)::int AS n FROM users')).rows[0].n).toBeGreaterThanOrEqual(before);
    expect((await pool.query(`SELECT to_regclass('public.users') AS t`)).rows[0].t).not.toBeNull();
  });

  it('stored markup is neutralised and never comes back as HTML', async () => {
    const xss = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    const u = await registerUser({ fullName: `Rohit ${xss}` });
    expect(u.user.fullName).not.toMatch(/[<>]/);
    const bio = await api().patch('/api/users/me').set(bearer(u.accessToken)).send({ bio: xss });
    expect(JSON.stringify(bio.body)).not.toMatch(/[<>]/);
  });
});

describe('security: mass assignment and privilege escalation', () => {
  it('a player cannot make themselves admin through register or profile update', async () => {
    const reg = await api().post('/api/auth/register').send({ ...newUserPayload(), role: 'ADMIN', status: 'ACTIVE', id: '00000000-0000-4000-8000-000000000001' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('PLAYER');
    const upd = await api().patch('/api/users/me').set(bearer(reg.body.accessToken)).send({ role: 'ADMIN', status: 'ACTIVE', referralCode: 'HACKED00', bio: 'hi' });
    expect(upd.status).toBeLessThan(500);
    const me = await api().get('/api/users/me').set(bearer(reg.body.accessToken));
    expect(me.body.user.role).toBe('PLAYER');
    expect(me.body.user.referralCode).not.toBe('HACKED00');
    expect((await api().get('/api/admin/users').set(bearer(reg.body.accessToken))).status).toBe(403);
    expect((await api().post('/api/admin/venues/00000000-0000-4000-8000-000000000001/approve').set(bearer(reg.body.accessToken))).status).toBe(403);
  });
});

describe('security: access control (IDOR)', () => {
  it("one player cannot read, cancel, complete or pay another player's booking", async () => {
    const { venue } = await makeVenue();
    const alice = await registerUser(); const mallory = await registerUser();
    const bk = (await book(alice.accessToken, venue.id)).body.booking;
    expect((await api().get(`/api/bookings/${bk.id}`).set(bearer(mallory.accessToken))).status).toBe(404);
    expect((await api().post(`/api/bookings/${bk.id}/cancel`).set(bearer(mallory.accessToken))).status).toBeGreaterThanOrEqual(403);
    expect((await api().post(`/api/bookings/${bk.id}/complete`).set(bearer(mallory.accessToken))).status).toBeGreaterThanOrEqual(403);
    expect((await api().post(`/api/bookings/${bk.id}/attendance`).set(bearer(mallory.accessToken)).send({ marks: [{ userId: mallory.user.id, status: 'ATTENDED' }] })).status).toBeGreaterThanOrEqual(400);
    expect((await api().post(`/api/shares/${bk.shares[0].token}/pay`).set(bearer(mallory.accessToken)).send({})).status).toBe(403);
    expect((await api().get('/api/bookings').set(bearer(mallory.accessToken))).body.bookings.length).toBe(0);
    expect((await api().get(`/api/bookings/${bk.id}`).set(bearer(alice.accessToken))).status).toBe(200);
  });

  it("a venue owner cannot see or block another owner's venue", async () => {
    const a = await makeVenue(); const b = await makeVenue();
    expect((await api().get(`/api/owner/venues/${b.venue.id}/bookings`).set(bearer(a.owner.accessToken))).status).toBeGreaterThanOrEqual(403);
    const block = await api().post(`/api/owner/venues/${b.venue.id}/blocks`).set(bearer(a.owner.accessToken)).send({ date: day(3), startHour: 10, hours: 1 });
    expect(block.status).toBeGreaterThanOrEqual(403);
  });

  it('every private endpoint refuses anonymous callers', async () => {
    for (const path of ['/api/users/me', '/api/bookings', '/api/notifications', '/api/rewards/wallet', '/api/friends', '/api/solo', '/api/squads/mine', '/api/admin/stats', '/api/owner/venues', '/api/puzzle/status']) {
      expect((await api().get(path)).status, path).toBe(401);
    }
  });

  it('suspension takes effect even with the short account cache switched on', async () => {
    setAuthCacheTtlForTests(60_000);
    try {
      const admin = await makeAdmin(); const u = await registerUser();
      expect((await api().get('/api/users/me').set(bearer(u.accessToken))).status).toBe(200); // now cached
      const s = await api().post(`/api/admin/users/${u.user.id}/status`).set(bearer(admin.accessToken)).send({ status: 'SUSPENDED' });
      expect(s.status).toBeLessThan(300);
      expect((await api().get('/api/users/me').set(bearer(u.accessToken))).status).toBe(403);
      expect((await api().post('/api/auth/refresh').send({ refreshToken: u.refreshToken })).status).toBe(403);
    } finally { setAuthCacheTtlForTests(0); }
  });
});

describe('security: input hardening', () => {
  it('only https image links are accepted (blocks javascript:, data: and http:)', async () => {
    const u = await registerUser();
    for (const bad of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'http://example.com/a.png', 'ftp://example.com/a.png', 'not a url']) {
      expect((await api().patch('/api/users/me').set(bearer(u.accessToken)).send({ avatarUrl: bad })).status, bad).toBe(400);
    }
    expect((await api().patch('/api/users/me').set(bearer(u.accessToken)).send({ avatarUrl: 'https://example.com/a.png' })).status).toBe(200);
  });

  it('weak and common passwords are refused at sign-up and on password change', async () => {
    for (const pw of ['password123', 'Password1', 'qwerty123', '12345678', 'abcdefgh', 'aaaaaaa1', 'short1']) {
      expect((await api().post('/api/auth/register').send(newUserPayload({ password: pw }))).status, pw).toBe(400);
    }
    const u = await registerUser();
    expect((await api().post('/api/auth/change-password').set(bearer(u.accessToken)).send({ currentPassword: u.payload.password, newPassword: 'password123' })).status).toBe(400);
  });

  it('oversized and malformed bodies are rejected without crashing the server', async () => {
    const big = await api().post('/api/auth/login').set('content-type', 'application/json').send(JSON.stringify({ identifier: 'a'.repeat(200_000), password: 'x' }));
    expect(big.status).toBe(413);
    expect((await api().post('/api/auth/login').set('content-type', 'application/json').send('{"identifier": ')).status).toBe(400);
    expect((await api().post('/api/auth/login').set('content-type', 'text/plain').send('identifier=a')).status).toBe(400);
    expect((await api().post('/api/auth/login').send([1, 2, 3])).status).toBe(400);
    expect((await api().get('/api/bookings/not-a-uuid').set(bearer((await registerUser()).accessToken))).status).toBe(400);
    expect((await api().get('/api/live')).status).toBe(200);
  });
});

describe('security: brute force and rate limiting', () => {
  afterEach(() => { delete process.env.TEST_ENABLE_AUTH_LIMIT; });

  it('an account locks after repeated wrong passwords, from any address, and other accounts are unaffected', async () => {
    process.env.TEST_ENABLE_AUTH_LIMIT = '1';
    const victim = await registerUser(); const other = await registerUser();
    for (let i = 0; i < env.LOGIN_FAIL_MAX; i++) {
      expect((await api().post('/api/auth/login').set('X-Forwarded-For', `198.51.100.${i}`).send({ identifier: victim.payload.email, password: 'WrongPass99' })).status).toBe(401);
    }
    const locked = await api().post('/api/auth/login').set('X-Forwarded-For', '198.51.100.250').send({ identifier: victim.payload.email, password: victim.payload.password });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect((await api().post('/api/auth/login').send({ identifier: other.payload.email, password: other.payload.password })).status).toBe(200);
  });

  it('logged-in users are rate-limited per user, strangers per IP, and a forged token cannot choose its own bucket', async () => {
    const u = await registerUser();
    expect(limiterKey(fakeReq({ headers: { authorization: `Bearer ${u.accessToken}` } }))).toBe(`u:${u.user.id}`);
    expect(limiterKey(fakeReq())).toBe('ip:203.0.113.9');
    const forged = jwt.sign({ role: 'PLAYER' }, 'y'.repeat(40), { subject: 'victim-id' });
    expect(limiterKey(fakeReq({ headers: { authorization: `Bearer ${forged}` } }))).toBe('ip:203.0.113.9');
    expect(accountKey(fakeReq({ body: { identifier: ' +91 98765-43210 ' } }))).toBe(accountKey(fakeReq({ body: { identifier: '9876543210' } })));
    expect(accountKey(fakeReq({ body: { identifier: 'A@B.com' } }))).toBe(accountKey(fakeReq({ body: { identifier: 'a@b.COM' } })));
  });
});

describe('security: response headers and public endpoints', () => {
  it('sends strict security headers, hides the stack, and never lets the API be cached', async () => {
    const r = await api().get('/api/users/me');
    expect(r.headers['x-powered-by']).toBeUndefined();
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['permissions-policy']).toContain('camera=()');
    const csp = r.headers['content-security-policy'] as string;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toMatch(/style-src(-elem)?\s[^;]*unsafe-inline/);
    expect(csp).toMatch(/style-src-attr 'unsafe-inline'/);
    expect(JSON.stringify(r.body)).not.toMatch(/at .*\.ts|node_modules/);
    const nf = await api().get('/api/definitely-not-a-route');
    expect(nf.status).toBe(404);
    expect(JSON.stringify(nf.body)).not.toMatch(/at .*\.ts|node_modules/);
  });

  it('/api/live never needs the database; /api/health and /api/config work', async () => {
    expect((await api().get('/api/live')).body.status).toBe('ok');
    expect((await api().get('/api/health')).body.db).toBe('up');
    expect((await api().get('/api/config')).body).toHaveProperty('paymentsSimulated');
  });
});

describe('abuse caps (anti-spam / anti-hoarding)', () => {
  it('one account cannot hoard more than 3 unpaid slots, and paying frees a place', async () => {
    const { venue } = await makeVenue(); const u = await registerUser();
    const ids: string[] = [];
    for (const h of [8, 9, 10]) { const r = await book(u.accessToken, venue.id, { startHour: h }); expect(r.status).toBe(201); ids.push(r.body.booking.id); }
    const fourth = await book(u.accessToken, venue.id, { startHour: 11 });
    expect(fourth.status).toBe(429); expect(fourth.body.error.code).toBe('TOO_MANY_HOLDS');
    const b1 = (await api().get(`/api/bookings/${ids[0]}`).set(bearer(u.accessToken))).body.booking;
    await api().post(`/api/shares/${b1.shares[0].token}/pay`).set(bearer(u.accessToken)).send({});
    expect((await book(u.accessToken, venue.id, { startHour: 11 })).status).toBe(201);
  });

  it('parallel booking bursts from one user cannot slip past the cap', async () => {
    const { venue } = await makeVenue(); const u = await registerUser();
    const rs = await Promise.all([12, 13, 14, 15, 16, 17].map((h) => book(u.accessToken, venue.id, { startHour: h })));
    expect(rs.filter((r) => r.status === 201).length).toBe(3);
    expect(rs.filter((r) => r.status === 429).length).toBe(3);
  });

  it('a user cannot flood the admin queue with venues', async () => {
    const u = await registerUser();
    const venue = (i: number) => ({ name: `Spam Turf ${i}`, city: 'Jaipur', area: 'Mansarovar', address: '1 Spam Road', pricePerHourPaise: 50000, openHour: 6, closeHour: 22, amenities: [], sports: ['cricket'] });
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await api().post('/api/venues').set(bearer(u.accessToken)).send(venue(i))).status);
    expect(codes.filter((c) => c === 201).length).toBe(5);
    expect(codes.filter((c) => c === 429).length).toBe(2);
  });

  it('a captain cannot open more than 10 squads at once', async () => {
    const u = await registerUser();
    const squad = (i: number) => ({ sport: 'cricket', title: `Squad ${i}`, city: 'Jaipur', area: 'Vaishali Nagar', date: day(4), hour: 18, positions: [{ name: 'Batter', needed: 2 }] });
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await api().post('/api/squads').set(bearer(u.accessToken)).send(squad(i))).status);
    expect(codes.filter((c) => c === 201).length).toBe(10);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
});

describe('maintenance and scale safety', () => {
  it('housekeeping deletes expired/old-revoked tokens in batches and never touches live sessions', async () => {
    const u = await registerUser();
    const live = (await pool.query(`SELECT COUNT(*)::int AS n FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL`, [u.user.id])).rows[0].n;
    await pool.query(`INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) SELECT $1, gen_random_uuid(), md5(random()::text || g), now() - interval '1 day' FROM generate_series(1, 50) g`, [u.user.id]);
    await pool.query(`INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, revoked_at) SELECT $1, gen_random_uuid(), md5(random()::text || g || 'r'), now() + interval '10 days', now() - interval '8 days' FROM generate_series(1, 20) g`, [u.user.id]);
    const r = await purgeStale();
    expect(r.tokens).toBeGreaterThanOrEqual(70);
    expect((await pool.query(`SELECT COUNT(*)::int AS n FROM refresh_tokens WHERE user_id = $1 AND revoked_at IS NULL`, [u.user.id])).rows[0].n).toBe(live);
    expect((await api().post('/api/auth/refresh').send({ refreshToken: u.refreshToken })).status).toBe(200);
  });

  it('the expiry sweep clears more lapsed holds than one batch in a single run', async () => {
    const { venue } = await makeVenue();
    const users = await Promise.all(Array.from({ length: 30 }, () => registerUser()));
    const made = await Promise.all(users.map((u, i) => book(u.accessToken, venue.id, { startHour: 6 + (i % 16), date: day(3 + Math.floor(i / 16)) })));
    const ids = made.filter((r) => r.status === 201).map((r) => r.body.booking.id);
    expect(ids.length).toBe(30);
    await pool.query(`UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = ANY($1::uuid[])`, [ids]);
    const n = await sweepLapsed();
    expect(n).toBeGreaterThanOrEqual(30);
    expect((await pool.query(`SELECT COUNT(*)::int AS n FROM bookings WHERE id = ANY($1::uuid[]) AND status = 'EXPIRED'`, [ids])).rows[0].n).toBe(30);
  });

  it('my-bookings returns the right bookings, newest first, only mine', async () => {
    const { venue } = await makeVenue(); const u = await registerUser(); const other = await registerUser();
    const a = (await book(u.accessToken, venue.id, { startHour: 8 })).body.booking;
    const b = (await book(u.accessToken, venue.id, { startHour: 9, date: day(5) })).body.booking;
    await book(other.accessToken, venue.id, { startHour: 10 });
    const mine = (await api().get('/api/bookings').set(bearer(u.accessToken))).body.bookings;
    expect(mine.map((x: any) => x.id)).toEqual([b.id, a.id]);
    expect(mine[0].shares[0].token).toBeTruthy(); expect(mine[0].participants.length).toBe(1);
  });

  it('six servers booting at the same instant on an EMPTY database apply every migration exactly once', async () => {
    const name = 'fieldin_mig_' + Math.random().toString(36).slice(2, 8);
    await pool.query(`CREATE DATABASE ${name}`);
    const scratch = new Pool({ connectionString: env.DATABASE_URL.replace(/\/[^/]+$/, '/' + name), max: 12 });
    try {
      const runs = await Promise.all(Array.from({ length: 6 }, () => runMigrations(false, scratch)));
      const applied = runs.flat();
      const files = (await scratch.query(`SELECT name FROM schema_migrations ORDER BY name`)).rows.map((r) => r.name);
      expect(files.length).toBeGreaterThanOrEqual(5);
      expect(applied.sort()).toEqual([...files].sort());
      expect((await scratch.query(`SELECT to_regclass('public.payment_orders') AS t`)).rows[0].t).not.toBeNull();
      expect((await runMigrations(false, scratch)).length).toBe(0);
    } finally { await scratch.end(); await pool.query(`DROP DATABASE ${name}`); }
  });

  it('an invalidated account cache entry is refetched', async () => {
    const u = await registerUser(); await makeRole(u.user.id, 'PLAYER'); invalidateAuthCache(u.user.id); invalidateAuthCache();
    expect((await api().get('/api/users/me').set(bearer(u.accessToken))).status).toBe(200);
  });
});
