import { describe, it, expect, afterAll } from 'vitest';
import { api, newUserPayload } from './helpers.js';
import { pool } from '../src/config/db.js';

afterAll(async () => { await pool.end(); });
const cookieOf = (res: any) => String((res.headers['set-cookie'] || []).find((c: string) => c.startsWith('fieldin_rt=')) || '');

describe('refresh token in an HttpOnly cookie (web app)', () => {
  it('sets an HttpOnly, SameSite=Strict cookie scoped to /api/auth and keeps the token out of the JSON when the web app asks', async () => {
    const res = await api().post('/api/auth/register').set('X-Fieldin-Web', '1').send(newUserPayload());
    expect(res.status).toBe(201);
    const c = cookieOf(res);
    expect(c).toMatch(/HttpOnly/i); expect(c).toMatch(/SameSite=Strict/i); expect(c).toMatch(/Path=\/api\/auth/i);
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.body.accessToken).toBeTruthy();
  });

  it('refreshes from the cookie alone, rotates it, and logout clears it', async () => {
    const p = newUserPayload();
    await api().post('/api/auth/register').set('X-Fieldin-Web', '1').send(p);
    const login = await api().post('/api/auth/login').set('X-Fieldin-Web', '1').send({ identifier: p.email, password: p.password });
    const first = cookieOf(login).split(';')[0];
    const r = await api().post('/api/auth/refresh').set('X-Fieldin-Web', '1').set('Cookie', first).send({});
    expect(r.status).toBe(200); expect(r.body.accessToken).toBeTruthy(); expect(r.body.refreshToken).toBeUndefined();
    expect(cookieOf(r).split(';')[0]).not.toBe(first);               // rotated
    const out = await api().post('/api/auth/logout').set('X-Fieldin-Web', '1').set('Cookie', cookieOf(r).split(';')[0]).send({});
    expect(out.status).toBe(204); expect(cookieOf(out)).toMatch(/fieldin_rt=;/);
  });

  it('refuses a refresh with no cookie and no body, and still accepts the token in the body for API clients', async () => {
    expect((await api().post('/api/auth/refresh').send({})).status).toBe(401);
    const p = newUserPayload();
    const reg = await api().post('/api/auth/register').send(p);
    expect(reg.body.refreshToken).toBeTruthy();                      // no X-Fieldin-Web header: unchanged behaviour
    expect((await api().post('/api/auth/refresh').send({ refreshToken: reg.body.refreshToken })).status).toBe(200);
  });
});
