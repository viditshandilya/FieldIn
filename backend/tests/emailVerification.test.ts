import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { api, bearer, registerUser, newUserPayload, makeVenue, futureDate, book } from './helpers.js';
import { env } from '../src/config/env.js';
import { setEmailProviderForTests, ResendEmailProvider, type EmailMessage } from '../src/providers/email.js';
import { verificationEmail } from '../src/services/emailVerificationService.js';

const sent: EmailMessage[] = [];
let failNext = false;
beforeEach(() => { sent.length = 0; failNext = false;
  setEmailProviderForTests({ name: 'fake', async send(m) { if (failNext) { failNext = false; const { AppError } = await import('../src/utils/errors.js'); throw new AppError(502, 'EMAIL_FAILED', 'down'); } sent.push(m); } }); });
afterEach(() => { setEmailProviderForTests(null); });

const me = async (t: string) => (await api().get('/api/users/me').set(bearer(t))).body.user;

describe('no confirmation email', () => {
  it('signing up sends no email and the person can use the site straight away', async () => {
    const u = await registerUser();
    await new Promise((r) => setTimeout(r, 120));
    expect(sent).toHaveLength(0);
    expect((await me(u.accessToken)).emailVerified).toBe(true); // nothing for the site to nag about
    const { venue } = await makeVenue();
    expect((await book(u.accessToken, venue.id)).status).toBe(201); // booking never waits for a confirmed email
  });

  it('sign-up still works when the email service is down', async () => {
    failNext = true;
    const u = await registerUser();
    expect(u.accessToken).toBeTruthy();
  });

  it('a person can sign up as a venue owner, log in with a password, and list a venue straight away', async () => {
    const o = await registerUser({ accountType: 'VENUE_OWNER' });
    expect(o.user.role).toBe('VENUE_OWNER');
    const login = await api().post('/api/auth/login').send({ identifier: o.payload.email, password: o.payload.password });
    expect(login.status).toBe(200); expect(login.body.user.role).toBe('VENUE_OWNER');
    const list = await api().post('/api/venues').set(bearer(login.body.accessToken)).send({ name: 'Owner Signup Turf', city: 'Jaipur', area: 'Malviya Nagar', address: '12 Test Road', pricePerHourPaise: 90000, openHour: 6, closeHour: 22, amenities: [], sports: ['cricket'] });
    expect(list.status).toBe(201);
    const mine = await api().get('/api/owner/venues').set(bearer(login.body.accessToken));
    expect(mine.status).toBe(200); expect(mine.body.venues).toHaveLength(1);
  });

  it('plain sign-ups stay players, and an unknown account type is rejected', async () => {
    expect((await registerUser()).user.role).toBe('PLAYER');
    const bad = await api().post('/api/auth/register').send({ ...newUserPayload(), accountType: 'ADMIN' });
    expect(bad.status).toBe(400);
  });

  it('the owner is told the moment a player books online, and the slot shows as taken', async () => {
    const { owner, venue } = await makeVenue();
    const player = await registerUser();
    const date = futureDate(2);
    const b = await book(player.accessToken, venue.id, { date, startHour: 19 });
    expect(b.status).toBe(201);
    const bk = b.body.booking;
    const pay = await api().post(`/api/shares/${bk.shares[0].token}/pay`).set(bearer(player.accessToken)).send({});
    expect(pay.status).toBe(200);
    const n = await api().get('/api/notifications').set(bearer(owner.accessToken));
    expect(n.body.notifications.some((x: any) => x.type === 'OWNER_NEW_BOOKING')).toBe(true);
    const slots = await api().get(`/api/venues/${venue.id}/slots`).query({ date });
    expect(slots.body.slots.find((x: any) => x.hour === 19).available).toBe(false);
    const list = await api().get(`/api/owner/venues/${venue.id}/bookings`).set(bearer(owner.accessToken));
    expect(list.body.bookings.length).toBeGreaterThan(0);
  });

  it('an offline booking the owner saves makes the slot unavailable to online players', async () => {
    const { owner, venue } = await makeVenue();
    const date = futureDate(3);
    const blk = await api().post(`/api/owner/venues/${venue.id}/blocks`).set(bearer(owner.accessToken)).send({ date, startHour: 20, hours: 1, note: 'Offline: Rahul | 9876543210 | 1000' });
    expect(blk.status).toBe(201);
    const slots = await api().get(`/api/venues/${venue.id}/slots`).query({ date });
    expect(slots.body.slots.find((x: any) => x.hour === 20).available).toBe(false);
    const player = await registerUser();
    expect((await book(player.accessToken, venue.id, { date, startHour: 20 })).status).toBe(409);
  });
});

describe('email content and the Resend provider', () => {
  it('escapes the person\'s name in the HTML and keeps a plain-text version', () => {
    const m = verificationEmail('<script>alert(1)</script> Asha', 'https://x.test/verify-email?token=abc');
    expect(m.html).not.toContain('<script>'); expect(m.html).toContain('&lt;script&gt;');
    expect(m.text).toContain('https://x.test/verify-email?token=abc'); expect(m.subject).toBeTruthy();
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
