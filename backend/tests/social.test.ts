import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, book, futureDate, makeAdmin, makeVenue, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';

afterAll(async () => { await pool.end(); });

const squadBody = (over: Record<string, unknown> = {}) => ({
  sport: 'football', title: 'Sunday 7-a-side', city: 'Jaipur', area: 'Vaishali Nagar', date: futureDate(3), hour: 18,
  positions: [{ name: 'Goalkeeper', needed: 1 }, { name: 'Striker', needed: 2 }], ...over });

describe('squads', () => {
  it('lists positions needed, only lets players of that sport request, and shows the captain each resume', async () => {
    const cap = await registerUser({ sports: ['football'] });
    const created = await api().post('/api/squads').set(bearer(cap.accessToken)).send(squadBody());
    expect(created.status).toBe(201);
    const id = created.body.squad.id;
    expect(created.body.squad.openSpots).toBe(3);

    const cricketer = await registerUser({ sports: ['cricket'] });
    const denied = await api().post(`/api/squads/${id}/requests`).set(bearer(cricketer.accessToken)).send({ position: 'Striker' });
    expect(denied.status).toBe(403);

    const p = await registerUser({ sports: ['football'] });
    expect((await api().post(`/api/squads/${id}/requests`).set(bearer(p.accessToken)).send({ position: 'Defender' })).status).toBe(400);
    const req = await api().post(`/api/squads/${id}/requests`).set(bearer(p.accessToken)).send({ position: 'Striker', message: 'I play up front' });
    expect(req.status).toBe(201);
    expect((await api().post(`/api/squads/${id}/requests`).set(bearer(p.accessToken)).send({ position: 'Striker' })).status).toBe(409);

    const view = await api().get(`/api/squads/${id}`).set(bearer(cap.accessToken));
    expect(view.body.squad.requests).toHaveLength(1);
    expect(view.body.squad.requests[0].player.fullName).toBe(p.user.fullName);
    expect(view.body.squad.requests[0].player.trustScore).toBe(60);
    // non-captains do not see requests
    expect((await api().get(`/api/squads/${id}`).set(bearer(p.accessToken))).body.squad.requests).toBeUndefined();

    const notif = await api().get('/api/notifications').set(bearer(cap.accessToken));
    expect(notif.body.notifications.some((n: any) => n.type === 'SQUAD_REQUEST')).toBe(true);

    expect((await api().post(`/api/squad-requests/${req.body.requestId}/decision`).set(bearer(p.accessToken)).send({ accept: true })).status).toBe(403);
    const ok = await api().post(`/api/squad-requests/${req.body.requestId}/decision`).set(bearer(cap.accessToken)).send({ accept: true });
    expect(ok.status).toBe(200);
    const after = await api().get(`/api/squads/${id}`).set(bearer(cap.accessToken));
    expect(after.body.squad.members).toHaveLength(1);
    expect(after.body.squad.positions.find((x: any) => x.name === 'Striker').filled).toBe(1);
    expect((await api().get('/api/notifications').set(bearer(p.accessToken))).body.notifications.some((n: any) => n.type === 'REQUEST_ACCEPTED')).toBe(true);
  });

  it('never over-fills a position, even when two requests are accepted at once', async () => {
    const cap = await registerUser({ sports: ['football'] });
    const id = (await api().post('/api/squads').set(bearer(cap.accessToken)).send(squadBody({ positions: [{ name: 'Goalkeeper', needed: 1 }] }))).body.squad.id;
    const [a, b] = [await registerUser({ sports: ['football'] }), await registerUser({ sports: ['football'] })];
    const ra = (await api().post(`/api/squads/${id}/requests`).set(bearer(a.accessToken)).send({ position: 'Goalkeeper' })).body.requestId;
    const rb = (await api().post(`/api/squads/${id}/requests`).set(bearer(b.accessToken)).send({ position: 'Goalkeeper' })).body.requestId;
    const res = await Promise.all([ra, rb].map((r) => api().post(`/api/squad-requests/${r}/decision`).set(bearer(cap.accessToken)).send({ accept: true })));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    const sq = (await api().get(`/api/squads/${id}`).set(bearer(cap.accessToken))).body.squad;
    expect(sq.members).toHaveLength(1);
    expect(sq.status).toBe('FULL');
    // a full squad is no longer listed and rejects new requests
    expect((await api().get('/api/squads?sport=football')).body.squads.some((s: any) => s.id === id)).toBe(false);
    const c = await registerUser({ sports: ['football'] });
    expect((await api().post(`/api/squads/${id}/requests`).set(bearer(c.accessToken)).send({ position: 'Goalkeeper' })).status).toBe(409);
  });

  it('invites work: invitee accepts and joins; others cannot answer', async () => {
    const cap = await registerUser({ sports: ['football'] });
    const id = (await api().post('/api/squads').set(bearer(cap.accessToken)).send(squadBody())).body.squad.id;
    const p = await registerUser({ sports: ['football'] }), other = await registerUser();
    const inv = await api().post(`/api/squads/${id}/invites`).set(bearer(cap.accessToken)).send({ userId: p.user.id, position: 'Goalkeeper' });
    expect(inv.status).toBe(201);
    const list = await api().get('/api/squads/mine').set(bearer(p.accessToken));
    const invite = list.body.myRequests.find((x: any) => x.kind === 'INVITE');
    expect(invite.status).toBe('PENDING');
    expect((await api().post(`/api/squad-invites/${invite.id}/response`).set(bearer(other.accessToken)).send({ accept: true })).status).toBe(404);
    expect((await api().post(`/api/squad-invites/${invite.id}/response`).set(bearer(p.accessToken)).send({ accept: true })).status).toBe(200);
    expect((await api().get('/api/squads/mine').set(bearer(p.accessToken))).body.squads[0].role).toBe('MEMBER');
  });

  it('accepting into a squad with a booking adds the player to that booking', async () => {
    const { venue } = await makeVenue();
    const cap = await registerUser({ sports: ['cricket'] });
    const bk = (await book(cap.accessToken, venue.id, { startHour: 6 })).body.booking;
    const sq = await api().post('/api/squads').set(bearer(cap.accessToken)).send(squadBody({ sport: 'cricket', bookingId: bk.id, positions: [{ name: 'Bowler', needed: 1 }] }));
    expect(sq.status).toBe(201);
    const p = await registerUser({ sports: ['cricket'] });
    const rid = (await api().post(`/api/squads/${sq.body.squad.id}/requests`).set(bearer(p.accessToken)).send({ position: 'Bowler' })).body.requestId;
    await api().post(`/api/squad-requests/${rid}/decision`).set(bearer(cap.accessToken)).send({ accept: true });
    const b = await api().get(`/api/bookings/${bk.id}`).set(bearer(p.accessToken));
    expect(b.status).toBe(200);
    expect(b.body.booking.participants.map((x: any) => x.userId)).toContain(p.user.id);
    // cannot attach someone else's booking
    const thief = await registerUser();
    expect((await api().post('/api/squads').set(bearer(thief.accessToken)).send(squadBody({ bookingId: bk.id }))).status).toBe(400);
  });
});

describe('solo hub', () => {
  it('shows only players who opted in, filtered by sport and budget', async () => {
    const solo = await registerUser({ sports: ['tennis'], area: 'Solo Zone' }), hidden = await registerUser({ sports: ['tennis'], area: 'Solo Zone' });
    const viewer = await registerUser();
    await api().put('/api/solo/me').set(bearer(solo.accessToken)).send({ available: true, budgetPaise: 30000 });
    const list = await api().get('/api/solo?sport=tennis&area=Solo%20Zone').set(bearer(viewer.accessToken));
    expect(list.body.players.map((x: any) => x.userId)).toEqual([solo.user.id]);
    expect(list.body.players.map((x: any) => x.userId)).not.toContain(hidden.user.id);
    expect((await api().get('/api/solo?sport=tennis&area=Solo%20Zone&maxBudgetPaise=10000').set(bearer(viewer.accessToken))).body.players).toHaveLength(0);
    expect((await api().get('/api/solo')).status).toBe(401);
  });
});

describe('friends', () => {
  it('notifies the requester only after the other person accepts', async () => {
    const a = await registerUser(), b = await registerUser();
    const r = await api().post('/api/friends/requests').set(bearer(a.accessToken)).send({ userId: b.user.id });
    expect(r.status).toBe(201);
    expect((await api().get('/api/notifications').set(bearer(b.accessToken))).body.notifications).toHaveLength(0);
    expect((await api().post('/api/friends/requests').set(bearer(a.accessToken)).send({ userId: b.user.id })).status).toBe(409);
    const incoming = (await api().get('/api/friends').set(bearer(b.accessToken))).body.incoming;
    expect(incoming).toHaveLength(1);
    expect((await api().post(`/api/friends/requests/${r.body.id}/accept`).set(bearer(a.accessToken))).status).toBe(404); // requester cannot accept their own
    expect((await api().post(`/api/friends/requests/${r.body.id}/accept`).set(bearer(b.accessToken))).status).toBe(200);
    expect((await api().get('/api/notifications').set(bearer(a.accessToken))).body.notifications[0].type).toBe('FRIEND_ACCEPTED');
    expect((await api().get('/api/friends').set(bearer(a.accessToken))).body.friends).toHaveLength(1);
    expect((await api().post('/api/friends/requests').set(bearer(b.accessToken)).send({ userId: a.user.id })).status).toBe(409);
    expect((await api().post('/api/friends/requests').set(bearer(a.accessToken)).send({ userId: a.user.id })).status).toBe(400);
  });
  it('crossing requests simply become a friendship', async () => {
    const a = await registerUser(), b = await registerUser();
    await api().post('/api/friends/requests').set(bearer(a.accessToken)).send({ userId: b.user.id });
    const r = await api().post('/api/friends/requests').set(bearer(b.accessToken)).send({ userId: a.user.id });
    expect(r.body.status).toBe('ACCEPTED');
  });
});

describe('attendance, trust score, resume, leaderboard', () => {
  async function finishedGame(host: any, guests: any[], venue: any, startHour: number) {
    const bk = (await book(host.accessToken, venue.id, guests.length ? { startHour, paymentOption: 'SPLIT', people: guests.length + 1 } : { startHour })).body.booking;
    await api().post(`/api/shares/${bk.shares[0].token}/pay`).set(bearer(host.accessToken)).send({});
    for (let i = 0; i < guests.length; i++) await api().post(`/api/shares/${bk.shares[i + 1].token}/pay`).set(bearer(guests[i].accessToken)).send({});
    return bk;
  }
  const endGame = (id: string) => pool.query(`UPDATE bookings SET starts_at = now() - interval '3 hours', ends_at = now() - interval '2 hours' WHERE id = $1`, [id]);

  it('captain marks attendance after the game; no-shows drop the trust score, attendance builds the resume', async () => {
    const { venue } = await makeVenue();
    const host = await registerUser({ sports: ['cricket'] }), good = await registerUser({ sports: ['cricket'] }), flake = await registerUser({ sports: ['cricket'] });
    const bk = await finishedGame(host, [good, flake], venue, 10);
    const early = await api().post(`/api/bookings/${bk.id}/attendance`).set(bearer(host.accessToken)).send({ marks: [{ userId: good.user.id, status: 'ATTENDED' }] });
    expect(early.status).toBe(409); // game not finished
    await endGame(bk.id);
    expect((await api().post(`/api/bookings/${bk.id}/attendance`).set(bearer(good.accessToken)).send({ marks: [{ userId: flake.user.id, status: 'NO_SHOW' }] })).status).toBe(403);
    expect((await api().post(`/api/bookings/${bk.id}/attendance`).set(bearer(host.accessToken)).send({ marks: [{ userId: host.user.id, status: 'NO_SHOW' }] })).status).toBe(400);
    const m = await api().post(`/api/bookings/${bk.id}/attendance`).set(bearer(host.accessToken)).send({ marks: [{ userId: good.user.id, status: 'ATTENDED' }, { userId: flake.user.id, status: 'NO_SHOW' }] });
    expect(m.status).toBe(200);

    const goodR = (await api().get(`/api/players/${good.user.id}/resume`).set(bearer(host.accessToken))).body.resume;
    const flakeR = (await api().get(`/api/players/${flake.user.id}/resume`).set(bearer(host.accessToken))).body.resume;
    expect(goodR.gamesPlayed).toBe(1);
    expect(goodR.hoursPlayed).toBe(1);
    expect(goodR.hoursBySport[0]).toMatchObject({ sport: 'Cricket', games: 1, hours: 1 });
    expect(flakeR.noShows).toBe(1);
    expect(flakeR.gamesPlayed).toBe(0);
    expect(goodR.trustScore).toBeGreaterThan(flakeR.trustScore);
    expect((await api().get('/api/notifications').set(bearer(flake.accessToken))).body.notifications.some((n: any) => n.type === 'NO_SHOW')).toBe(true);
    expect((await api().get(`/api/bookings/${bk.id}`).set(bearer(host.accessToken))).body.booking.status).toBe('COMPLETED');

    const lb = await api().get('/api/leaderboard?scope=all&limit=100').set(bearer(host.accessToken));
    const pos = (id: string) => lb.body.entries.findIndex((e: any) => e.userId === id);
    expect(pos(good.user.id)).toBeLessThan(pos(flake.user.id));
    expect(lb.body.entries[pos(good.user.id)].points).toBe(10 + 2);
  });

  it('only people who were part of the booking can be marked', async () => {
    const { venue } = await makeVenue();
    const host = await registerUser(), stranger = await registerUser();
    const bk = await finishedGame(host, [], venue, 11);
    await endGame(bk.id);
    expect((await api().post(`/api/bookings/${bk.id}/attendance`).set(bearer(host.accessToken)).send({ marks: [{ userId: stranger.user.id, status: 'NO_SHOW' }] })).status).toBe(400);
  });

  it('exports a real PDF resume', async () => {
    const u = await registerUser();
    const res = await api().get(`/api/players/${u.user.id}/resume.pdf`).set(bearer(u.accessToken)).buffer().parse((r, cb) => { const c: Buffer[] = []; r.on('data', (d: Buffer) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('nearby leaderboard only shows the viewer\'s city and flags friend state', async () => {
    const a = await registerUser({ city: 'Nearby City' }), b = await registerUser({ city: 'Nearby City' }), far = await registerUser({ city: 'Far City' });
    await api().post('/api/friends/requests').set(bearer(a.accessToken)).send({ userId: b.user.id });
    const lb = await api().get('/api/leaderboard?scope=nearby').set(bearer(a.accessToken));
    const ids = lb.body.entries.map((e: any) => e.userId);
    expect(ids).toContain(b.user.id);
    expect(ids).not.toContain(far.user.id);
    expect(lb.body.entries.find((e: any) => e.userId === b.user.id).friendStatus).toBe('REQUESTED');
    expect(lb.body.entries.find((e: any) => e.userId === a.user.id).isMe).toBe(true);
    expect((await api().get('/api/leaderboard?scope=all')).status).toBe(200); // public preview works without login
  });
});

describe('rewards: coins, store, coupons, referrals', () => {
  const coins = async (t: string) => (await api().get('/api/rewards/wallet').set(bearer(t))).body.coins;

  it('earns 10 coins per booked hour once fully paid, 5 per game played, and reverses booking coins on cancel', async () => {
    const { venue } = await makeVenue();
    const u = await registerUser();
    const bk = (await book(u.accessToken, venue.id, { startHour: 17, hours: 2 })).body.booking;
    expect(await coins(u.accessToken)).toBe(0); // nothing until paid
    await api().post(`/api/shares/${bk.shares[0].token}/pay`).set(bearer(u.accessToken)).send({});
    expect(await coins(u.accessToken)).toBe(20);
    await api().post(`/api/shares/${bk.shares[0].token}/pay`).set(bearer(u.accessToken)).send({}); // replay must not double-credit
    expect(await coins(u.accessToken)).toBe(20);
    await pool.query(`UPDATE bookings SET starts_at = now() - interval '4 hours', ends_at = now() - interval '2 hours' WHERE id = $1`, [bk.id]);
    await api().post(`/api/bookings/${bk.id}/complete`).set(bearer(u.accessToken));
    await api().post(`/api/bookings/${bk.id}/complete`).set(bearer(u.accessToken));
    expect(await coins(u.accessToken)).toBe(25);

    const b2 = (await book(u.accessToken, venue.id, { startHour: 20 })).body.booking;
    await api().post(`/api/shares/${b2.shares[0].token}/pay`).set(bearer(u.accessToken)).send({});
    expect(await coins(u.accessToken)).toBe(35);
    await api().post(`/api/bookings/${b2.id}/cancel`).set(bearer(u.accessToken));
    expect(await coins(u.accessToken)).toBe(25);
  });

  it('store: needs enough coins, spends them, issues a coupon, and the coupon discounts one booking', async () => {
    const { venue } = await makeVenue();
    const u = await registerUser();
    expect((await api().post('/api/rewards/redeem').set(bearer(u.accessToken)).send({ itemId: 'off50' })).status).toBe(409);
    await pool.query(`INSERT INTO wallet_ledger (user_id, delta, kind, reason) VALUES ($1, 250, 'GAME', 'seed')`, [u.user.id]);
    const r = await api().post('/api/rewards/redeem').set(bearer(u.accessToken)).send({ itemId: 'off50' });
    expect(r.status).toBe(200); expect(r.body.coins).toBe(150);
    const code = r.body.coupons[0].code;
    const b = await book(u.accessToken, venue.id, { startHour: 19, couponCode: code });
    expect(b.status).toBe(201);
    expect(b.body.booking.couponPaise).toBe(5000);
    expect(b.body.booking.totalPaise).toBe(95000);
    expect((await book(u.accessToken, venue.id, { startHour: 20, couponCode: code })).status).toBe(400); // already used
    await api().post(`/api/bookings/${b.body.booking.id}/cancel`).set(bearer(u.accessToken));
    expect((await book(u.accessToken, venue.id, { startHour: 20, couponCode: code })).status).toBe(201); // cancelling gives the coupon back
  });

  it('two simultaneous redemptions cannot overspend the wallet', async () => {
    const u = await registerUser();
    await pool.query(`INSERT INTO wallet_ledger (user_id, delta, kind, reason) VALUES ($1, 150, 'GAME', 'seed')`, [u.user.id]);
    const res = await Promise.all([1, 2].map(() => api().post('/api/rewards/redeem').set(bearer(u.accessToken)).send({ itemId: 'off50' })));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await coins(u.accessToken)).toBe(50);
  });

  it('free off-peak hour coupon only works when every hour is off-peak', async () => {
    const { venue } = await makeVenue();
    const u = await registerUser();
    await pool.query(`INSERT INTO wallet_ledger (user_id, delta, kind, reason) VALUES ($1, 400, 'GAME', 'seed')`, [u.user.id]);
    const code = (await api().post('/api/rewards/redeem').set(bearer(u.accessToken)).send({ itemId: 'free400' })).body.coupons[0].code;
    // find the next Monday (weekday off-peak at 7am vs peak at 19:00)
    let d = new Date(Date.now() + 86400_000 * 3); while (d.getUTCDay() !== 1) d = new Date(d.getTime() + 86400_000);
    const date = d.toISOString().slice(0, 10);
    expect((await book(u.accessToken, venue.id, { date, startHour: 19, couponCode: code })).status).toBe(400);
    const ok = await book(u.accessToken, venue.id, { date, startHour: 7, couponCode: code });
    expect(ok.status).toBe(201);
    expect(ok.body.booking.offPeakSavingPaise).toBe(20000);
    expect(ok.body.booking.couponPaise).toBe(15000); // room under the 35% total cap: Rs. 1000 list x 35% = 350, minus 200 off-peak
    expect(ok.body.booking.totalPaise).toBe(65000); // never below 65% of the list price
  });

  it('referral: nothing is paid at sign-up (anti fake-account farming); both sides get 50 once the friend plays a first game', async () => {
    const referrer = await registerUser();
    const code = referrer.user.referralCode;
    expect(code).toMatch(/^[A-Z0-9]{8}$/);
    const friend = await registerUser({ referralCode: code });
    expect(await coins(referrer.accessToken)).toBe(0); expect(await coins(friend.accessToken)).toBe(0);
    expect((await api().get('/api/rewards/wallet').set(bearer(referrer.accessToken))).body.referrals).toBe(1);

    // the friend books, pays, plays and the game is completed -> both are rewarded, exactly once
    const { venue } = await makeVenue();
    const bk = (await book(friend.accessToken, venue.id, { startHour: 17, hours: 1 })).body.booking;
    await api().post(`/api/shares/${bk.shares[0].token}/pay`).set(bearer(friend.accessToken)).send({});
    await pool.query(`UPDATE bookings SET starts_at = now() - interval '4 hours', ends_at = now() - interval '2 hours' WHERE id = $1`, [bk.id]);
    await api().post(`/api/bookings/${bk.id}/complete`).set(bearer(friend.accessToken));
    await api().post(`/api/bookings/${bk.id}/complete`).set(bearer(friend.accessToken)); // a second call must not pay again
    expect(await coins(referrer.accessToken)).toBe(50);
    expect(await coins(friend.accessToken)).toBe(10 + 5 + 50); // 10 booking coins + 5 game coins + 50 referral

    const bad = await api().post('/api/auth/register').send({ fullName: 'Bad Code', email: `bad${Date.now()}@example.com`, mobile: '9123456780', password: 'Passw0rdOK', city: 'Jaipur', area: 'X Area', referralCode: 'NOPE1234' });
    expect(bad.status).toBe(400);
    expect((await pool.query(`SELECT 1 FROM users WHERE email LIKE 'bad%@example.com'`)).rowCount).toBe(0);
    // entering a code after signup (as the prototype does): own code and second codes are rejected, reward is still held
    const late = await registerUser();
    expect((await api().post('/api/rewards/referral').set(bearer(late.accessToken)).send({ code: late.user.referralCode })).status).toBe(400);
    expect((await api().post('/api/rewards/referral').set(bearer(late.accessToken)).send({ code })).status).toBe(200);
    expect(await coins(late.accessToken)).toBe(0);
    expect((await api().post('/api/rewards/referral').set(bearer(late.accessToken)).send({ code })).status).toBe(409);
  });
});

describe('admin and social proof', () => {
  it('admin approves a pending venue (audited) and the owner is notified; non-admins are blocked', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const v = await api().post('/api/venues').set(bearer(owner.accessToken)).send({ name: 'Review Me Turf', city: 'Jaipur', area: 'Jagatpura', address: '5 Road', pricePerHourPaise: 90000, openHour: 6, closeHour: 22, sports: ['cricket'] });
    const id = v.body.venue.id;
    expect((await api().post(`/api/admin/venues/${id}/approve`).set(bearer(owner.accessToken))).status).toBe(403);
    const pending = await api().get('/api/admin/venues?status=PENDING').set(bearer(admin.accessToken));
    expect(pending.body.venues.some((x: any) => x.id === id)).toBe(true);
    expect((await api().post(`/api/admin/venues/${id}/approve`).set(bearer(admin.accessToken))).status).toBe(200);
    expect((await api().post(`/api/admin/venues/${id}/approve`).set(bearer(admin.accessToken))).status).toBe(409);
    expect((await api().get(`/api/venues/${id}`)).status).toBe(200);
    const audit = await pool.query(`SELECT 1 FROM admin_actions WHERE target_id = $1 AND action = 'VENUE_APPROVED'`, [id]);
    expect(audit.rowCount).toBe(1);
    expect((await api().get('/api/notifications').set(bearer(owner.accessToken))).body.notifications.some((n: any) => n.type === 'VENUE_REVIEW')).toBe(true);
  });

  it('admin can reject, suspend users (revoking access), and read stats', async () => {
    const admin = await makeAdmin();
    const owner = await registerUser();
    const v = (await api().post('/api/venues').set(bearer(owner.accessToken)).send({ name: 'Bad Turf', city: 'Jaipur', area: 'Jagatpura', address: '5 Road', pricePerHourPaise: 90000, openHour: 6, closeHour: 22, sports: ['cricket'] })).body.venue;
    const rej = await api().post(`/api/admin/venues/${v.id}/reject`).set(bearer(admin.accessToken)).send({ reason: 'Photos missing' });
    expect(rej.status).toBe(200);
    expect((await api().get(`/api/venues/${v.id}`).set(bearer(owner.accessToken))).body.venue.rejectionReason).toBe('Photos missing');
    const victim = await registerUser();
    expect((await api().post(`/api/admin/users/${victim.user.id}/status`).set(bearer(admin.accessToken)).send({ status: 'SUSPENDED' })).status).toBe(200);
    expect((await api().get('/api/users/me').set(bearer(victim.accessToken))).status).toBe(403);
    expect((await api().post(`/api/admin/users/${admin.user.id}/status`).set(bearer(admin.accessToken)).send({ status: 'SUSPENDED' })).status).toBe(400);
    const st = await api().get('/api/admin/stats').set(bearer(admin.accessToken));
    expect(st.body.users.total).toBeGreaterThan(0);
  });

  it('hyperlocal social proof counts players from an area', async () => {
    await registerUser({ area: 'Proof Area', sports: ['badminton'] }); await registerUser({ area: 'Proof Area', sports: ['badminton'] }); await registerUser({ area: 'Proof Area', sports: ['cricket'] });
    expect((await api().get('/api/social-proof?city=Jaipur&area=Proof%20Area')).body.players).toBe(3);
    expect((await api().get('/api/social-proof?city=Jaipur&area=Proof%20Area&sport=badminton')).body.players).toBe(2);
    expect((await api().get('/api/social-proof?city=Jaipur')).status).toBe(400);
  });
});
