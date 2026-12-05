import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { api, bearer, registerUser, makeVenue, futureDate, book } from './helpers.js';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { setEmailProviderForTests, ResendEmailProvider, type EmailMessage } from '../src/providers/email.js';
import { verificationEmail } from '../src/services/emailVerificationService.js';

const sent: EmailMessage[] = [];
let failNext = false;
beforeEach(() => { sent.length = 0; failNext = false;
  setEmailProviderForTests({ name: 'fake', async send(m) { if (failNext) { failNext = false; const { AppError } = await import('../src/utils/errors.js'); throw new AppError(502, 'EMAIL_FAILED', 'down'); } sent.push(m); } }); });
afterEach(() => { setEmailProviderForTests(null); env.REQUIRE_VERIFIED_EMAIL = false; });

const waitFor = async (fn: () => boolean) => { for (let i = 0; i < 40 && !fn(); i++) await new Promise((r) => setTimeout(r, 25)); };
const tokenFrom = (m: EmailMessage) => m.text.match(/token=([A-Za-z0-9_-]+)/)![1];
const me = async (t: string) => (await api().get('/api/users/me').set(bearer(t))).body.user;
const backdate = (userId: string) => pool.query(`UPDATE email_verifications SET created_at = now() - interval '2 minutes' WHERE user_id = $1`, [userId]);

describe('email verification', () => {
  it('sends a link at sign-up, and the link verifies the account', async () => {
    const u = await registerUser();
    await waitFor(() => sent.length === 1);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(u.payload.email.toLowerCase());
    expect(sent[0].text).toContain('/#/verify-email?token=');
    expect((await me(u.accessToken)).emailVerified).toBe(false);
    const ok = await api().post('/api/auth/email/verify').send({ token: tokenFrom(sent[0]) });
    expect(ok.status).toBe(200); expect(ok.body).toMatchObject({ verified: true, alreadyVerified: false });
    expect((await me(u.accessToken)).emailVerified).toBe(true);
    const again = await api().post('/api/auth/email/verify').send({ token: tokenFrom(sent[0]) });
    expect(again.status).toBe(200); expect(again.body.alreadyVerified).toBe(true); // clicking twice is harmless
  });

  it('rejects wrong, expired and superseded links', async () => {
    const u = await registerUser(); await waitFor(() => sent.length === 1);
    expect((await api().post('/api/auth/email/verify').send({ token: 'x'.repeat(43) })).status).toBe(400);
    expect((await api().post('/api/auth/email/verify').send({ token: 'short' })).status).toBe(400);
    const first = tokenFrom(sent[0]);
    await backdate(u.user.id);
    expect((await api().post('/api/auth/email/send-verification').set(bearer(u.accessToken))).status).toBe(200); // new link
    expect((await api().post('/api/auth/email/verify').send({ token: first })).status).toBe(400); // old link is dead
    await pool.query(`UPDATE email_verifications SET expires_at = now() - interval '1 minute' WHERE user_id = $1`, [u.user.id]);
    const exp = await api().post('/api/auth/email/verify').send({ token: tokenFrom(sent[1]) });
    expect(exp.status).toBe(410); expect(exp.body.error.code).toBe('TOKEN_EXPIRED');
    expect((await me(u.accessToken)).emailVerified).toBe(false);
  });

  it('limits resends (1 a minute, 5 a day) and does not charge a failed send against the person', async () => {
    const u = await registerUser(); await waitFor(() => sent.length === 1);
    const resend = () => api().post('/api/auth/email/send-verification').set(bearer(u.accessToken));
    const tooSoon = await resend(); expect(tooSoon.status).toBe(429); expect(tooSoon.body.error.message).toMatch(/wait/i);
    await backdate(u.user.id); failNext = true;
    expect((await resend()).status).toBe(502);       // provider down
    expect((await resend()).status).toBe(200);       // retry allowed straight away: the failed attempt left no trace
    for (let i = 0; i < 3; i++) { await backdate(u.user.id); expect((await resend()).status).toBe(200); }
    await backdate(u.user.id);
    const day = await resend(); expect(day.status).toBe(429); expect(day.body.error.message).toMatch(/tomorrow/i);
    expect((await api().post('/api/auth/email/send-verification')).status).toBe(401);
  });

  it('does not email people who are already verified', async () => {
    const u = await registerUser(); await waitFor(() => sent.length === 1);
    await api().post('/api/auth/email/verify').send({ token: tokenFrom(sent[0]) });
    const r = await api().post('/api/auth/email/send-verification').set(bearer(u.accessToken));
    expect(r.status).toBe(200); expect(r.body).toEqual({ sent: false, alreadyVerified: true }); expect(sent).toHaveLength(1);
  });

  it('does not block sign-up when the email service is down', async () => {
    failNext = true;
    const u = await registerUser();
    expect(u.accessToken).toBeTruthy();
    expect((await me(u.accessToken)).emailVerified).toBe(false);
  });

  it('when REQUIRE_VERIFIED_EMAIL is on, booking, listing and hosting need a confirmed email', async () => {
    const { venue } = await makeVenue(); // created before the rule is switched on
    const u = await registerUser(); await waitFor(() => sent.length >= 1);
    env.REQUIRE_VERIFIED_EMAIL = true;
    const blocked = await book(u.accessToken, venue.id);
    expect(blocked.status).toBe(403); expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    const list = await api().post('/api/venues').set(bearer(u.accessToken)).send({ name: 'Blocked Turf', city: 'Jaipur', area: 'Malviya Nagar', address: '12 Test Road', pricePerHourPaise: 90000, openHour: 6, closeHour: 22, amenities: [], sports: ['cricket'] });
    expect(list.status).toBe(403);
    const t = await api().post('/api/tournaments').set(bearer(u.accessToken)).send({ sport: 'cricket', name: 'Blocked Cup', city: 'Jaipur', area: 'Malviya Nagar', date: futureDate(5), hour: 9, maxTeams: 4, entryFeePaise: 0 });
    expect(t.status).toBe(403);
    await api().post('/api/auth/email/verify').send({ token: tokenFrom(sent[sent.length - 1]) });
    const okBook = await book(u.accessToken, venue.id);
    expect(okBook.status).toBe(201);
  });
});

describe('email content and the Resend provider', () => {
  it('escapes the person\'s name in the HTML and keeps a plain-text version', () => {
    const m = verificationEmail('<script>alert(1)</script> Asha', 'https://x.test/#/verify-email?token=abc');
    expect(m.html).not.toContain('<script>'); expect(m.html).toContain('&lt;script&gt;');
    expect(m.text).toContain('https://x.test/#/verify-email?token=abc'); expect(m.subject).toBeTruthy();
  });

  it('calls the Resend API correctly and turns failures into a friendly error', async () => {
    env.RESEND_API_KEY = 're_test_123';
    const calls: any[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url: any, init: any) => { calls.push({ url, init }); return new Response(JSON.stringify({ id: 'abc' }), { status: 200 }); }) as any;
    try {
      await new ResendEmailProvider().send({ to: 'a@b.test', subject: 'Hi', text: 't', html: '<p>h</p>', idempotencyKey: 'verify-key-1' });
      expect(calls[0].url).toBe('https://api.resend.com/emails');
      expect(calls[0].init.headers.authorization).toBe('Bearer re_test_123');
      expect(calls[0].init.headers['idempotency-key']).toBe('verify-key-1');
      expect(JSON.parse(calls[0].init.body)).toMatchObject({ from: env.EMAIL_FROM, to: ['a@b.test'], subject: 'Hi', html: '<p>h</p>', text: 't' });
      globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ message: 'domain not verified' }), { status: 403 })) as any;
      await expect(new ResendEmailProvider().send({ to: 'a@b.test', subject: 'Hi', text: 't', html: 'h' })).rejects.toMatchObject({ status: 502, code: 'EMAIL_FAILED' });
      globalThis.fetch = vi.fn(async () => { throw new Error('network'); }) as any;
      await expect(new ResendEmailProvider().send({ to: 'a@b.test', subject: 'Hi', text: 't', html: 'h' })).rejects.toMatchObject({ code: 'EMAIL_FAILED' });
    } finally { globalThis.fetch = real; }
  });
});
