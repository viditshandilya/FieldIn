import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { api, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { setEmailProviderForTests, type EmailMessage } from '../src/providers/email.js';

const sent: EmailMessage[] = [];
beforeEach(() => { sent.length = 0; setEmailProviderForTests({ name: 'fake', async send(m) { sent.push(m); } }); });
afterEach(() => setEmailProviderForTests(null));
const tokenFrom = (m: EmailMessage) => m.text.match(/reset-password\?token=([A-Za-z0-9_-]+)/)![1];
const mailsFor = (to: string) => sent.filter((m) => m.to === to.toLowerCase() && /reset/i.test(m.subject));
const forgot = (email: string) => api().post('/api/auth/forgot-password').send({ email });
const backdate = (email: string) => pool.query(`UPDATE password_resets SET created_at = now() - interval '2 minutes' WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [email.toLowerCase()]);

describe('forgot password', () => {
  it('emails a link, the link sets a new password, and the old password stops working', async () => {
    const u = await registerUser();
    expect((await forgot(u.payload.email)).status).toBe(200);
    expect(mailsFor(u.payload.email)).toHaveLength(1);
    const token = tokenFrom(mailsFor(u.payload.email)[0]);
    const ok = await api().post('/api/auth/reset-password').send({ token, newPassword: 'BrandNew9Pass' });
    expect(ok.status).toBe(200);
    expect((await api().post('/api/auth/login').send({ identifier: u.payload.email, password: u.payload.password })).status).toBe(401);
    expect((await api().post('/api/auth/login').send({ identifier: u.payload.email, password: 'BrandNew9Pass' })).status).toBe(200);
  });

  it('logs out every device when the password is reset', async () => {
    const u = await registerUser();
    await forgot(u.payload.email);
    await api().post('/api/auth/reset-password').send({ token: tokenFrom(mailsFor(u.payload.email)[0]), newPassword: 'BrandNew9Pass' });
    expect((await api().post('/api/auth/refresh').send({ refreshToken: u.refreshToken })).status).toBe(401);
  });

  it('a link works only once, and only the newest link works', async () => {
    const u = await registerUser();
    await forgot(u.payload.email); await backdate(u.payload.email); await forgot(u.payload.email);
    const [oldMail, newMail] = mailsFor(u.payload.email);
    expect((await api().post('/api/auth/reset-password').send({ token: tokenFrom(oldMail), newPassword: 'BrandNew9Pass' })).status).toBe(400);
    expect((await api().post('/api/auth/reset-password').send({ token: tokenFrom(newMail), newPassword: 'BrandNew9Pass' })).status).toBe(200);
    expect((await api().post('/api/auth/reset-password').send({ token: tokenFrom(newMail), newPassword: 'Another8Pass' })).status).toBe(400);
  });

  it('refuses expired links and weak new passwords', async () => {
    const u = await registerUser();
    await forgot(u.payload.email);
    const token = tokenFrom(mailsFor(u.payload.email)[0]);
    expect((await api().post('/api/auth/reset-password').send({ token, newPassword: 'short1' })).status).toBe(400);
    await pool.query(`UPDATE password_resets SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [u.user.id]);
    const r = await api().post('/api/auth/reset-password').send({ token, newPassword: 'BrandNew9Pass' });
    expect(r.status).toBe(410); expect(r.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('gives the same answer for an unknown email and sends nothing, so nobody can discover who has an account', async () => {
    const known = await registerUser();
    const a = await forgot(known.payload.email), b = await forgot('nobody-' + Date.now() + '@example.com');
    expect(b.status).toBe(a.status); expect(b.body).toEqual(a.body);
    expect(sent.filter((m) => /nobody-/.test(m.to))).toHaveLength(0);
  });

  it('allows one email per minute per account', async () => {
    const u = await registerUser();
    await forgot(u.payload.email); await forgot(u.payload.email); await forgot(u.payload.email);
    expect(mailsFor(u.payload.email)).toHaveLength(1);
  });

  it('never stores the raw token', async () => {
    const u = await registerUser();
    await forgot(u.payload.email);
    const token = tokenFrom(mailsFor(u.payload.email)[0]);
    const rows = (await pool.query(`SELECT token_hash FROM password_resets WHERE user_id = $1`, [u.user.id])).rows;
    expect(rows).toHaveLength(1); expect(rows[0].token_hash).not.toContain(token); expect(rows[0].token_hash).toHaveLength(64);
  });
});
