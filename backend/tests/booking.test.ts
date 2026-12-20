import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, book, futureDate, makeVenue, makeAdmin, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { setProviderForTests, MockProvider } from '../src/providers/payments.js';

afterAll(async () => { setProviderForTests(null); await pool.end(); });

describe('venues', () => {
  it('self-listed venues stay hidden until an admin approves them', async () => {
    const owner = await registerUser();
    const res = await api().post('/api/venues').set(bearer(owner.accessToken)).send({
      name: 'Hidden Turf', city: 'Jaipur', area: 'Mansarovar', address: '1 Road', pricePerHourPaise: 80000, openHour: 6, closeHour: 22, sports: ['cricket'] });
    expect(res.status).toBe(201);
    expect(res.body.venue.status).toBe('PENDING');
    const list = await api().get('/api/venues?q=Hidden%20Turf');
    expect(list.body.venues).toHaveLength(0);
    expect((await api().get(`/api/venues/${res.body.venue.id}`)).status).toBe(404);
    expect((await api().get(`/api/venues/${res.body.venue.id}`).set(bearer(owner.accessToken))).status).toBe(200);
  });

  it('validates venue input', async () => {
    const u = await registerUser();
    const res = await api().post('/api/venues').set(bearer(u.accessToken)).send({ name: 'x', city: 'J', area: 'A', address: '1', pricePerHourPaise: 5, openHour: 10, closeHour: 8, sports: [] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('filters by sport and shows availability + occupancy', async () => {
    const { venue } = await makeVenue({ sports: ['badminton'], area: 'Unique Area X' });
    const list = await api().get('/api/venues?sport=badminton&area=Unique%20Area%20X');
    expect(list.body.venues.map((v: any) => v.id)).toContain(venue.id);
    expect((await api().get('/api/venues?sport=tennis&area=Unique%20Area%20X')).body.venues).toHaveLength(0);
    const slots = await api().get(`/api/venues/${venue.id}/slots?date=${futureDate(3)}`);
    expect(slots.body.slots).toHaveLength(17);
    expect(slots.body.slots.every((s: any) => s.available)).toBe(true);
  });
});

describe('booking and double-booking protection', () => {
  it('books a slot, charges the captain and confirms', async () => {
    const { venue } = await makeVenue();
    const host = await registerUser();
    const res = await book(host.accessToken, venue.id);
    expect(res.status).toBe(201);
    const b = res.body.booking;
    expect(b.status).toBe('PENDING_PAYMENT');
    expect(b.totalPaise).toBe(100000);
    expect(b.shares).toHaveLength(1);
    const pay = await api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
    expect(pay.status).toBe(200);
    expect(pay.body.booking.status).toBe('CONFIRMED');
    expect(pay.body.booking.paidPaise).toBe(100000);
  });

  it('only one of many simultaneous requests for the same slot wins (database-enforced)', async () => {
    const { venue } = await makeVenue();
    const users = await Promise.all(Array.from({ length: 12 }, () => registerUser()));
    const results = await Promise.all(users.map((u) => book(u.accessToken, venue.id, { startHour: 20 })));
    const ok = results.filter((r) => r.status === 201), taken = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(1);
    expect(taken).toHaveLength(11);
    expect(taken[0].body.error.code).toBe('SLOT_TAKEN');
    const rows = await pool.query(`SELECT COUNT(*)::int AS n FROM bookings WHERE venue_id = $1 AND status = 'PENDING_PAYMENT'`, [venue.id]);
    expect(rows.rows[0].n).toBe(1);
  });

  it('rejects overlapping multi-hour bookings but allows back-to-back ones', async () => {
    const { venue } = await makeVenue();
    const a = await registerUser(), b = await registerUser(), c = await registerUser();
    expect((await book(a.accessToken, venue.id, { startHour: 10, hours: 2 })).status).toBe(201);   // 10-12
    expect((await book(b.accessToken, venue.id, { startHour: 11, hours: 2 })).status).toBe(409);   // 11-13 overlaps
    expect((await book(c.accessToken, venue.id, { startHour: 12, hours: 1 })).status).toBe(201);   // 12-13 touches only
  });

  it('the database itself refuses an overlapping row, even bypassing the API', async () => {
    const { venue, owner } = await makeVenue();
    const d = futureDate(4);
    await pool.query(`INSERT INTO bookings (venue_id, host_id, starts_at, ends_at, base_paise, total_paise, status) VALUES ($1,$2,$3,$4,0,0,'CONFIRMED')`,
      [venue.id, owner.user.id, `${d}T10:00:00+05:30`, `${d}T11:00:00+05:30`]);
    await expect(pool.query(`INSERT INTO bookings (venue_id, host_id, starts_at, ends_at, base_paise, total_paise, status) VALUES ($1,$2,$3,$4,0,0,'PENDING_PAYMENT')`,
      [venue.id, owner.user.id, `${d}T10:30:00+05:30`, `${d}T11:30:00+05:30`])).rejects.toMatchObject({ code: '23P01' });
  });

  it('an expired unpaid hold frees the slot for someone else', async () => {
    const { venue } = await makeVenue();
    const a = await registerUser(), b = await registerUser();
    const first = await book(a.accessToken, venue.id, { startHour: 9 });
    expect(first.status).toBe(201);
    expect((await book(b.accessToken, venue.id, { startHour: 9 })).status).toBe(409);
    await pool.query(`UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = $1`, [first.body.booking.id]);
    const slots = await api().get(`/api/venues/${venue.id}/slots?date=${futureDate(2)}`);
    expect(slots.body.slots.find((s: any) => s.hour === 9).available).toBe(true);
    expect((await book(b.accessToken, venue.id, { startHour: 9 })).status).toBe(201);
    const pay = await api().post(`/api/shares/${first.body.booking.shares[0].token}/pay`).set(bearer(a.accessToken)).send({});
    expect(pay.status).toBe(409); // booking is no longer payable
  });

  it('owner blocks are respected and cannot overlap a booking', async () => {
    const { venue, owner } = await makeVenue();
    const u = await registerUser();
    expect((await book(u.accessToken, venue.id, { startHour: 8 })).status).toBe(201);
    const clash = await api().post(`/api/owner/venues/${venue.id}/blocks`).set(bearer(owner.accessToken)).send({ date: futureDate(2), startHour: 8, hours: 2 });
    expect(clash.status).toBe(409);
    const ok = await api().post(`/api/owner/venues/${venue.id}/blocks`).set(bearer(owner.accessToken)).send({ date: futureDate(2), startHour: 14, hours: 2 });
    expect(ok.status).toBe(201);
    expect((await book(u.accessToken, venue.id, { startHour: 15 })).status).toBe(409);
    expect((await api().post(`/api/owner/venues/${venue.id}/blocks`).set(bearer(u.accessToken)).send({ date: futureDate(2), startHour: 1, hours: 1 })).status).toBe(403);
  });

  it('validates hours, past times and unsupported sports', async () => {
    const { venue } = await makeVenue();
    const u = await registerUser();
    expect((await book(u.accessToken, venue.id, { startHour: 22, hours: 3 })).status).toBe(400);
    expect((await book(u.accessToken, venue.id, { startHour: 5 })).status).toBe(400);
    expect((await book(u.accessToken, venue.id, { date: '2020-01-01' })).status).toBe(400);
    expect((await book(u.accessToken, venue.id, { sport: 'tennis' })).status).toBe(400);
    expect((await api().post('/api/bookings').send({})).status).toBe(401);
  });
});

describe('split payments', () => {
  it('splits exactly, confirms only when every share is paid, and each person pays their own', async () => {
    const { venue } = await makeVenue({ pricePerHourPaise: 100000 });
    const host = await registerUser(), f1 = await registerUser(), f2 = await registerUser();
    const res = await book(host.accessToken, venue.id, { paymentOption: 'SPLIT', people: 3, hours: 1 });
    expect(res.status).toBe(201);
    const b = res.body.booking;
    expect(b.shares.map((s: any) => s.amountPaise)).toEqual([33334, 33333, 33333]);
    expect(b.shares.reduce((a: number, s: any) => a + s.amountPaise, 0)).toBe(100000);
    expect(b.shares[0].whatsappUrl).toContain('wa.me');

    const [s1, s2, s3] = b.shares.map((s: any) => s.token);
    // a friend cannot pay the captain's share
    expect((await api().post(`/api/shares/${s1}/pay`).set(bearer(f1.accessToken)).send({})).status).toBe(403);
    expect((await api().post(`/api/shares/${s1}/pay`).set(bearer(host.accessToken)).send({})).body.booking.status).toBe('PENDING_PAYMENT');
    // public link shows what you'd pay, without logging in
    const pub = await api().get(`/api/shares/${s2}`);
    expect(pub.body.share.amountPaise).toBe(33333);
    expect((await api().post(`/api/shares/${s2}/pay`).set(bearer(f1.accessToken)).send({})).body.booking.status).toBe('PENDING_PAYMENT');
    // one person cannot pay two shares
    expect((await api().post(`/api/shares/${s3}/pay`).set(bearer(f1.accessToken)).send({})).status).toBe(409);
    // an already-paid share cannot be paid by someone else
    expect((await api().post(`/api/shares/${s2}/pay`).set(bearer(f2.accessToken)).send({})).status).toBe(409);
    const last = await api().post(`/api/shares/${s3}/pay`).set(bearer(f2.accessToken)).send({});
    expect(last.body.booking.status).toBe('CONFIRMED');
    expect(last.body.booking.paidPaise).toBe(100000);
    expect(last.body.booking.participants).toHaveLength(3);
    const n = await api().get('/api/notifications').set(bearer(host.accessToken));
    expect(n.body.notifications.some((x: any) => x.type === 'BOOKING_CONFIRMED')).toBe(true);
  });

  it('paying twice with the same idempotency key charges once', async () => {
    const { venue } = await makeVenue();
    const host = await registerUser();
    const b = (await book(host.accessToken, venue.id, { startHour: 7 })).body.booking;
    const key = 'idem-key-12345';
    const [x, y] = await Promise.all([1, 2].map(() => api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({ idempotencyKey: key })));
    expect([x.status, y.status]).toEqual([200, 200]);
    const rows = await pool.query(`SELECT COUNT(*)::int AS n FROM payments WHERE booking_id = $1 AND kind = 'CHARGE'`, [b.id]);
    expect(rows.rows[0].n).toBe(1);
  });

  it('a failing provider leaves the share unpaid and the booking pending', async () => {
    const { venue } = await makeVenue();
    const host = await registerUser();
    const b = (await book(host.accessToken, venue.id, { startHour: 12 })).body.booking;
    setProviderForTests({ name: 'broken', charge: async () => { throw new Error('gateway down'); }, refund: async () => ({ providerRef: 'x' }) });
    const res = await api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
    setProviderForTests(null);
    expect(res.status).toBe(500);
    const row = await pool.query(`SELECT s.status AS s, b.status AS b FROM booking_shares s JOIN bookings b ON b.id = s.booking_id WHERE b.id = $1`, [b.id]);
    expect(row.rows[0]).toEqual({ s: 'PENDING', b: 'PENDING_PAYMENT' });
    expect((await api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({})).status).toBe(200);
  });

  it('validates split input', async () => {
    const { venue } = await makeVenue();
    const host = await registerUser();
    expect((await book(host.accessToken, venue.id, { paymentOption: 'SPLIT' })).status).toBe(400);
    expect((await book(host.accessToken, venue.id, { paymentOption: 'SPLIT', people: 1 })).status).toBe(400);
  });
});

describe('cancellation and refunds', () => {
  async function paidBooking(over: Record<string, unknown> = {}) {
    const { venue } = await makeVenue();
    const host = await registerUser();
    const b = (await book(host.accessToken, venue.id, { startHour: 16, ...over })).body.booking;
    await api().post(`/api/shares/${b.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
    return { venue, host, b };
  }
  it('refunds in full when cancelled 6+ hours ahead and frees the slot', async () => {
    const { venue, host, b } = await paidBooking();
    const res = await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.booking.status).toBe('CANCELLED');
    expect(res.body.booking.shares[0].status).toBe('REFUNDED');
    const refunds = await pool.query(`SELECT SUM(amount_paise)::int AS n FROM payments WHERE booking_id = $1 AND kind = 'REFUND'`, [b.id]);
    expect(refunds.rows[0].n).toBe(100000);
    const other = await registerUser();
    expect((await book(other.accessToken, venue.id, { startHour: 16 })).status).toBe(201);
  });
  it('inside the 6 hour window there is no refund, but the money stays as credit at this venue only', async () => {
    const { host, b } = await paidBooking();
    await pool.query(`UPDATE bookings SET starts_at = now() + interval '2 hours', ends_at = now() + interval '3 hours' WHERE id = $1`, [b.id]);
    const before = (await api().get(`/api/bookings/${b.id}`).set(bearer(host.accessToken))).body.booking.cancelInfo;
    expect(before).toMatchObject({ refundPercent: 0, returnPaise: 100000, returnsAs: 'VENUE_CREDIT' });
    const res = await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken));
    expect(res.body.booking.status).toBe('CANCELLED');
    const refunds = await pool.query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(amount_paise),0)::int AS paise FROM payments WHERE booking_id = $1 AND kind = 'REFUND' AND provider = 'venue_credit'`, [b.id]);
    expect(refunds.rows[0]).toEqual({ n: 1, paise: 100000 });
    const general = await pool.query(`SELECT COALESCE(SUM(delta_paise),0)::int AS n FROM credit_ledger WHERE user_id = $1`, [host.user.id]).catch(() => ({ rows: [{ n: 0 }] }));
    expect(general.rows[0].n).toBe(0); // NOT usable at other venues
    const vc = await pool.query(`SELECT venue_id, SUM(delta_paise)::int AS n FROM venue_credit_ledger WHERE user_id = $1 GROUP BY venue_id`, [host.user.id]);
    expect(vc.rows).toHaveLength(1);
    expect(vc.rows[0].n).toBe(100000);
  });
  it('only the host can cancel and a cancelled booking cannot be cancelled again', async () => {
    const { host, b } = await paidBooking();
    const stranger = await registerUser();
    expect((await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(stranger.accessToken))).status).toBe(403);
    expect((await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken))).status).toBe(200);
    expect((await api().post(`/api/bookings/${b.id}/cancel`).set(bearer(host.accessToken))).status).toBe(409);
  });
  it('strangers cannot read someone else\'s booking', async () => {
    const { b } = await paidBooking();
    const stranger = await registerUser();
    expect((await api().get(`/api/bookings/${b.id}`).set(bearer(stranger.accessToken))).status).toBe(404);
  });
});

void MockProvider;

describe('owner edits and alerts', () => {
  it('owner can change price and hours; others cannot; hours cannot cut off a booking', async () => {
    const { owner, venue } = await makeVenue();
    const other = await registerUser();
    const url = `/api/owner/venues/${venue.id}`;
    expect((await api().put(url).set(bearer(other.accessToken)).send({ pricePerHourPaise: 50000 })).status).toBe(403);
    const ok = await api().put(url).set(bearer(owner.accessToken)).send({ pricePerHourPaise: 150000, openHour: 7, closeHour: 22 });
    expect(ok.status).toBe(200);
    expect(ok.body.venue.pricePerHourPaise).toBe(150000);
    expect((await api().put(url).set(bearer(owner.accessToken)).send({ openHour: 10, closeHour: 9 })).status).toBe(400);
    const player = await registerUser();
    expect((await book(player.accessToken, venue.id, { startHour: 21, hours: 1 })).status).toBe(201);
    const clash = await api().put(url).set(bearer(owner.accessToken)).send({ closeHour: 20 });
    expect(clash.status).toBe(409);
    expect(clash.body.error?.code ?? clash.body.code).toBe('HOURS_CLASH');
  });

  it('admins are told about a new venue; owner cannot block time in the past', async () => {
    const admin = await makeAdmin();
    const { owner, venue } = await makeVenue();
    const notes = await pool.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'ADMIN_VENUE_PENDING'`, [admin.user.id]);
    expect(notes.rowCount).toBeGreaterThan(0);
    const past = await api().post(`/api/owner/venues/${venue.id}/blocks`).set(bearer(owner.accessToken)).send({ date: '2020-01-01', startHour: 8, hours: 1 });
    expect(past.status).toBe(400);
  });

  it('owner is told when a confirmed booking is cancelled', async () => {
    const { owner, venue } = await makeVenue();
    const player = await registerUser();
    const b = await book(player.accessToken, venue.id, { startHour: 10, hours: 1 });
    expect(b.status).toBe(201);
    const id = b.body.booking.id;
    await pool.query(`UPDATE bookings SET status = 'CONFIRMED', expires_at = NULL WHERE id = $1`, [id]);
    const c = await api().post(`/api/bookings/${id}/cancel`).set(bearer(player.accessToken)).send({});
    expect(c.status).toBe(200);
    const n = await pool.query(`SELECT 1 FROM notifications WHERE type = 'OWNER_BOOKING_CANCELLED' AND data->>'bookingId' = $1`, [id]);
    expect(n.rowCount).toBe(1);
    void owner;
  });
});
