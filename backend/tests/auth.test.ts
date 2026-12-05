import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, makeRole, newUserPayload, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { requireRole } from '../src/middleware/auth.js';

afterAll(async () => { await pool.end(); });

describe('registration', () => {
  it('registers a user, normalizes the mobile and returns tokens', async () => {
    const p = newUserPayload({ mobile: '+91 98765 43210', email: 'MixedCase@Example.com' });
    const res = await api().post('/api/auth/register').send(p);
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.user.mobile).toBe('9876543210');
    expect(res.body.user.email).toBe('mixedcase@example.com');
    expect(res.body.user.role).toBe('PLAYER');
    expect(res.body.user.sports).toEqual(['cricket']);
    expect(res.body.user.password_hash).toBeUndefined();
  });

  it('never stores the plaintext password or refresh token', async () => {
    const { payload, refreshToken } = await registerUser();
    const u = await pool.query(`SELECT password_hash FROM users WHERE email = $1`, [payload.email]);
    expect(u.rows[0].password_hash).not.toContain(payload.password);
    expect(u.rows[0].password_hash.startsWith('$2')).toBe(true);
    const t = await pool.query(`SELECT 1 FROM refresh_tokens WHERE token_hash = $1`, [refreshToken]);
    expect(t.rowCount).toBe(0);
  });

  it('rejects duplicate email and duplicate mobile', async () => {
    const { payload } = await registerUser();
    const dupEmail = await api().post('/api/auth/register').send(newUserPayload({ email: payload.email }));
    expect(dupEmail.status).toBe(409);
    const dupMobile = await api().post('/api/auth/register').send(newUserPayload({ mobile: payload.mobile }));
    expect(dupMobile.status).toBe(409);
  });

  it('validates input', async () => {
    const res = await api().post('/api/auth/register').send({ fullName: 'A', email: 'nope', mobile: '123', password: 'short', city: '', area: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(3);
  });

  it('rejects unknown sports', async () => {
    const res = await api().post('/api/auth/register').send(newUserPayload({ sports: ['quidditch'] }));
    expect(res.status).toBe(400);
  });

  it('cannot self-assign a role at registration', async () => {
    const res = await api().post('/api/auth/register').send({ ...newUserPayload(), role: 'ADMIN' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('PLAYER');
  });

  it('strips markup from text fields', async () => {
    const res = await api().post('/api/auth/register').send(newUserPayload({ fullName: '<script>alert(1)</script>Bob' }));
    expect(res.status).toBe(201);
    expect(res.body.user.fullName).not.toContain('<');
  });
});

describe('login', () => {
  it('logs in by email and by mobile', async () => {
    const { payload } = await registerUser();
    const byEmail = await api().post('/api/auth/login').send({ identifier: payload.email, password: payload.password });
    expect(byEmail.status).toBe(200);
    const byMobile = await api().post('/api/auth/login').send({ identifier: '+91' + payload.mobile, password: payload.password });
    expect(byMobile.status).toBe(200);
    expect(byMobile.body.user.id).toBe(byEmail.body.user.id);
  });

  it('rejects a wrong password and an unknown user with the same message', async () => {
    const { payload } = await registerUser();
    const bad = await api().post('/api/auth/login').send({ identifier: payload.email, password: 'wrongpass1' });
    const none = await api().post('/api/auth/login').send({ identifier: 'ghost@example.com', password: 'wrongpass1' });
    expect(bad.status).toBe(401);
    expect(none.status).toBe(401);
    expect(bad.body.error.message).toBe(none.body.error.message);
  });

  it('blocks suspended accounts at login and on existing tokens', async () => {
    const { payload, user, accessToken } = await registerUser();
    await pool.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [user.id]);
    const login = await api().post('/api/auth/login').send({ identifier: payload.email, password: payload.password });
    expect(login.status).toBe(403);
    const me = await api().get('/api/users/me').set(bearer(accessToken));
    expect(me.status).toBe(403);
  });
});

describe('protected routes', () => {
  it('rejects missing, malformed and tampered tokens', async () => {
    expect((await api().get('/api/users/me')).status).toBe(401);
    expect((await api().get('/api/users/me').set(bearer('garbage'))).status).toBe(401);
    const { accessToken } = await registerUser();
    expect((await api().get('/api/users/me').set(bearer(accessToken.slice(0, -3) + 'abc'))).status).toBe(401);
  });

  it('returns the current user', async () => {
    const { accessToken, user } = await registerUser();
    const res = await api().get('/api/users/me').set(bearer(accessToken));
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(user.id);
  });

  it('enforces roles via requireRole', async () => {
    const mk = (role: string) => {
      let err: any = 'none';
      requireRole('ADMIN')({ auth: { userId: 'x', role } } as any, {} as any, (e?: any) => { err = e; });
      return err;
    };
    expect(mk('PLAYER')?.status).toBe(403);
    expect(mk('ADMIN')).toBeUndefined();
  });

  it('role changes take effect immediately (role read from DB, not token)', async () => {
    const { accessToken, user } = await registerUser();
    await makeRole(user.id, 'VENUE_OWNER');
    // token still says PLAYER, DB says VENUE_OWNER; middleware must use the DB
    const res = await api().get('/api/users/me').set(bearer(accessToken));
    expect(res.body.user.role).toBe('VENUE_OWNER');
  });
});

describe('refresh tokens', () => {
  // A rotated token replayed LONG after rotation is theft. Replayed within seconds it is a lost response / second tab.
  const ageRotation = () => pool.query(`UPDATE refresh_tokens SET rotated_at = now() - interval '5 minutes' WHERE rotated_at IS NOT NULL`);

  it('rotates tokens and the old one stops working', async () => {
    const { refreshToken } = await registerUser();
    const r1 = await api().post('/api/auth/refresh').send({ refreshToken });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(refreshToken);
    await ageRotation();
    expect((await api().post('/api/auth/refresh').send({ refreshToken })).status).toBe(401);
  });

  it('revokes the whole family when a rotated token is reused after the grace window', async () => {
    const { refreshToken } = await registerUser();
    const r1 = await api().post('/api/auth/refresh').send({ refreshToken });
    await ageRotation();
    await api().post('/api/auth/refresh').send({ refreshToken }); // reuse long after rotation -> theft signal
    expect((await api().post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken })).status).toBe(401);
  });

  it('a token replayed within seconds (lost response / two tabs) gets a fresh session and nobody is logged out', async () => {
    const { refreshToken } = await registerUser();
    const r1 = await api().post('/api/auth/refresh').send({ refreshToken });
    const replay = await api().post('/api/auth/refresh').send({ refreshToken }); // same instant, e.g. second tab
    expect(replay.status).toBe(200);
    expect(replay.body.refreshToken).not.toBe(r1.body.refreshToken);
    expect((await api().post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken })).status).toBe(200); // both branches keep working
  });

  it('a token cannot be replayed right after LOGOUT, even inside the grace window', async () => {
    const { refreshToken } = await registerUser();
    const r1 = await api().post('/api/auth/refresh').send({ refreshToken });
    await api().post('/api/auth/logout').send({ refreshToken: r1.body.refreshToken });
    expect((await api().post('/api/auth/refresh').send({ refreshToken })).status).toBe(401);
    expect((await api().post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken })).status).toBe(401);
  });

  it('a token cannot be replayed right after a PASSWORD CHANGE', async () => {
    const u = await registerUser();
    const r1 = await api().post('/api/auth/refresh').send({ refreshToken: u.refreshToken });
    const ch = await api().post('/api/auth/change-password').set(bearer(r1.body.accessToken)).send({ currentPassword: u.payload.password, newPassword: 'N3wStrongPass77' });
    expect(ch.status).toBeLessThan(300);
    expect((await api().post('/api/auth/refresh').send({ refreshToken: u.refreshToken })).status).toBe(401);
    expect((await api().post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken })).status).toBe(401);
  });

  it('logout revokes the session', async () => {
    const { refreshToken } = await registerUser();
    expect((await api().post('/api/auth/logout').send({ refreshToken })).status).toBe(204);
    expect((await api().post('/api/auth/refresh').send({ refreshToken })).status).toBe(401);
  });

  it('rejects an invalid refresh token', async () => {
    const res = await api().post('/api/auth/refresh').send({ refreshToken: 'x'.repeat(64) });
    expect(res.status).toBe(401);
  });

  it('changing password revokes all sessions', async () => {
    const { payload, accessToken, refreshToken } = await registerUser();
    const res = await api().post('/api/auth/change-password').set(bearer(accessToken))
      .send({ currentPassword: payload.password, newPassword: 'NewPassw0rd' });
    expect(res.status).toBe(204);
    expect((await api().post('/api/auth/refresh').send({ refreshToken })).status).toBe(401);
    const login = await api().post('/api/auth/login').send({ identifier: payload.email, password: 'NewPassw0rd' });
    expect(login.status).toBe(200);
  });
});

describe('profile', () => {
  it('updates profile fields and sports', async () => {
    const { accessToken } = await registerUser();
    const res = await api().patch('/api/users/me').set(bearer(accessToken)).send({
      bio: 'Weekend opener', skillLevel: 'ADVANCED', area: 'Malviya Nagar',
      preferredPosition: 'Striker', availability: ['WEEKEND_MORNING'], sports: ['football', 'tennis'],
    });
    expect(res.status).toBe(200);
    expect(res.body.user.skillLevel).toBe('ADVANCED');
    expect(res.body.user.area).toBe('Malviya Nagar');
    expect(res.body.user.sports.sort()).toEqual(['football', 'tennis']);
  });

  it('rejects an empty update and cannot change role via profile', async () => {
    const { accessToken } = await registerUser();
    expect((await api().patch('/api/users/me').set(bearer(accessToken)).send({})).status).toBe(400);
    const res = await api().patch('/api/users/me').set(bearer(accessToken)).send({ bio: 'hi', role: 'ADMIN' });
    expect(res.body.user.role).toBe('PLAYER');
  });
});

describe('platform', () => {
  it('lists sports without auth', async () => {
    const res = await api().get('/api/sports');
    expect(res.status).toBe(200);
    expect(res.body.sports.length).toBe(9);
  });
  it('health check reports db up', async () => {
    const res = await api().get('/api/health');
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });
  it('returns JSON 404 for unknown routes and 400 for bad JSON, no stack traces', async () => {
    const nf = await api().get('/api/nope');
    expect(nf.status).toBe(404);
    const bad = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{bad json');
    expect(bad.status).toBe(400);
    expect(JSON.stringify(bad.body)).not.toContain('at ');
  });
  it('sets secure headers', async () => {
    const res = await api().get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
