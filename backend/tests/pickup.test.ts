import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, makeVenue, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { setWeatherFetcher } from '../src/services/weatherService.js';

afterAll(async () => { setWeatherFetcher(null); await pool.end(); });

const soon = (mins = 60) => new Date(Date.now() + mins * 60_000).toISOString();
const body = (over: Record<string, unknown> = {}) => ({ sport: 'football', title: 'Sunday kickabout', placeName: 'Central Park ground', city: 'Jaipur', area: 'Vaishali Nagar', startsAt: soon(), maxPlayers: 6, ...over });
const post = (t: string, over: Record<string, unknown> = {}) => api().post('/api/pickup').set(bearer(t)).send(body(over));
const join = (t: string, id: string) => api().post(`/api/pickup/${id}/join`).set(bearer(t));
async function users(n: number) { return Promise.all(Array.from({ length: n }, () => registerUser())); }

describe('open pickup games', () => {
  it('lets a logged-in player post a game, and the host is already in it', async () => {
    const [h] = await users(1);
    const res = await post(h.accessToken);
    expect(res.status).toBe(201);
    expect(res.body.game).toMatchObject({ players: 1, spotsLeft: 5, status: 'OPEN', isHost: true, joined: true, sport: { slug: 'football' } });
  });
  it('needs login to post', async () => { expect((await api().post('/api/pickup').send(body())).status).toBe(401); });
  it('rejects bad input: past time, too far ahead, unknown sport, tiny or huge size', async () => {
    const [h] = await users(1);
    expect((await post(h.accessToken, { startsAt: soon(2) })).status).toBe(400);
    expect((await post(h.accessToken, { startsAt: soon(60 * 24 * 20) })).status).toBe(400);
    expect((await post(h.accessToken, { sport: 'quidditch' })).status).toBe(400);
    expect((await post(h.accessToken, { maxPlayers: 1 })).status).toBe(400);
    expect((await post(h.accessToken, { maxPlayers: 31 })).status).toBe(400);
    expect((await post(h.accessToken, { title: 'x' })).status).toBe(400);
  });
  it('limits a host to 3 open games at a time', async () => {
    const [h] = await users(1);
    for (let i = 0; i < 3; i++) expect((await post(h.accessToken)).status).toBe(201);
    const fourth = await post(h.accessToken);
    expect(fourth.status).toBe(429);
  });
  it('is listed publicly, filtered by sport and city, with spots left', async () => {
    const [h] = await users(1);
    const g = (await post(h.accessToken, { sport: 'tennis', city: 'Jaipur', area: 'Mansarovar', maxPlayers: 4 })).body.game;
    const list = await api().get('/api/pickup?sport=tennis&city=jaipur');
    expect(list.status).toBe(200);
    const found = list.body.games.find((x: any) => x.id === g.id);
    expect(found).toMatchObject({ spotsLeft: 3, maxPlayers: 4 });
    const other = await api().get('/api/pickup?sport=cricket&city=jaipur');
    expect(other.body.games.find((x: any) => x.id === g.id)).toBeUndefined();
  });
  it('lets players join and leave, and tells the host', async () => {
    const [h, p] = await users(2);
    const g = (await post(h.accessToken)).body.game;
    const j = await join(p.accessToken, g.id);
    expect(j.status).toBe(200); expect(j.body.game).toMatchObject({ players: 2, joined: true });
    const n = await pool.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'PICKUP_JOINED'`, [h.user.id]);
    expect(n.rowCount).toBe(1);
    expect((await join(p.accessToken, g.id)).status).toBe(409);
    const l = await api().delete(`/api/pickup/${g.id}/join`).set(bearer(p.accessToken));
    expect(l.status).toBe(200); expect(l.body.game.players).toBe(1);
    expect((await api().delete(`/api/pickup/${g.id}/join`).set(bearer(p.accessToken))).status).toBe(404);
  });
  it('the host cannot leave their own game', async () => {
    const [h] = await users(1); const g = (await post(h.accessToken)).body.game;
    expect((await api().delete(`/api/pickup/${g.id}/join`).set(bearer(h.accessToken))).status).toBe(400);
  });
  it('never lets a full game go over its limit, even when many join at once', async () => {
    const [h, ...rest] = await users(9);
    const g = (await post(h.accessToken, { maxPlayers: 4 })).body.game;
    const results = await Promise.all(rest.map((u) => join(u.accessToken, g.id)));
    expect(results.filter((r) => r.status === 200).length).toBe(3);
    expect(results.filter((r) => r.status === 409).length).toBe(5);
    const n = await pool.query(`SELECT COUNT(*)::int AS n FROM pickup_players WHERE game_id = $1`, [g.id]);
    expect(n.rows[0].n).toBe(4);
  });
  it('only the host can cancel; cancelling notifies players and closes the game', async () => {
    const [h, p] = await users(2); const g = (await post(h.accessToken)).body.game;
    await join(p.accessToken, g.id);
    expect((await api().post(`/api/pickup/${g.id}/cancel`).set(bearer(p.accessToken))).status).toBe(403);
    expect((await api().post(`/api/pickup/${g.id}/cancel`).set(bearer(h.accessToken))).status).toBe(200);
    expect((await join((await registerUser()).accessToken, g.id)).status).toBe(409);
    const n = await pool.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'PICKUP_CANCELLED'`, [p.user.id]);
    expect(n.rowCount).toBe(1);
  });
  it('rejects malformed ids', async () => { expect((await api().get('/api/pickup/not-an-id')).status).toBe(400); });
  it('unknown game is a 404', async () => { expect((await api().get('/api/pickup/00000000-0000-4000-8000-000000000000')).status).toBe(404); });
});

describe('team balancer and ratings in a real game', () => {
  async function fullGame(n = 4) {
    const us = await users(n); const g = (await post(us[0].accessToken, { maxPlayers: 10 })).body.game;
    for (const u of us.slice(1)) await join(u.accessToken, g.id);
    return { us, g };
  }
  const start = (id: string) => pool.query(`UPDATE pickup_games SET starts_at = now() - interval '5 minutes' WHERE id = $1`, [id]);

  it('only the host can balance; teams come out even in size', async () => {
    const { us, g } = await fullGame(5);
    expect((await api().post(`/api/pickup/${g.id}/balance`).set(bearer(us[1].accessToken))).status).toBe(403);
    const b = await api().post(`/api/pickup/${g.id}/balance`).set(bearer(us[0].accessToken));
    expect(b.status).toBe(200);
    const a = b.body.game.roster.filter((p: any) => p.team === 'A').length, bb = b.body.game.roster.filter((p: any) => p.team === 'B').length;
    expect(a + bb).toBe(5); expect(Math.abs(a - bb)).toBeLessThanOrEqual(1);
  });
  it('a new player joining clears the old team split', async () => {
    const { us, g } = await fullGame(4);
    await api().post(`/api/pickup/${g.id}/balance`).set(bearer(us[0].accessToken));
    await join((await registerUser()).accessToken, g.id);
    const d = await api().get(`/api/pickup/${g.id}`);
    expect(d.body.game.roster.every((p: any) => p.team === null)).toBe(true);
  });
  it('refuses a result before the game starts, before teams exist, and with too few players', async () => {
    const { us, g } = await fullGame(4);
    const res = (id: string, t: string) => api().post(`/api/pickup/${id}/result`).set(bearer(t)).send({ result: 'A' });
    expect((await res(g.id, us[0].accessToken)).status).toBe(400);           // not started
    await start(g.id);
    expect((await res(g.id, us[0].accessToken)).status).toBe(400);           // no teams
    const small = await fullGame(2); await api().post(`/api/pickup/${small.g.id}/balance`).set(bearer(small.us[0].accessToken)); await start(small.g.id);
    expect((await res(small.g.id, small.us[0].accessToken)).status).toBe(400); // under 4 players
  });
  it('only the host can record the result', async () => {
    const { us, g } = await fullGame(4);
    await api().post(`/api/pickup/${g.id}/balance`).set(bearer(us[0].accessToken)); await start(g.id);
    expect((await api().post(`/api/pickup/${g.id}/result`).set(bearer(us[1].accessToken)).send({ result: 'A' })).status).toBe(403);
    expect((await api().post(`/api/pickup/${g.id}/result`).set(bearer(us[0].accessToken)).send({ result: 'Z' })).status).toBe(400);
  });
  it('moves ratings up for winners and down for losers by the same total, once only', async () => {
    const { us, g } = await fullGame(4);
    const bal = await api().post(`/api/pickup/${g.id}/balance`).set(bearer(us[0].accessToken)); await start(g.id);
    const r = await api().post(`/api/pickup/${g.id}/result`).set(bearer(us[0].accessToken)).send({ result: 'A' });
    expect(r.status).toBe(200);
    const teamOf = new Map<string, string>(bal.body.game.roster.map((p: any) => [p.userId, p.team]));
    const ch = r.body.game.ratingChanges as { userId: string; before: number; after: number }[];
    for (const c of ch) expect(c.after - c.before).toBe(teamOf.get(c.userId) === 'A' ? 20 : -20); // even game, new players: K=40
    expect(ch.reduce((s, c) => s + (c.after - c.before), 0)).toBe(0);
    expect(r.body.game).toMatchObject({ status: 'DONE', result: 'A' });
    const mine = await api().get('/api/ratings/me').set(bearer(us[0].accessToken));
    expect(mine.body.ratings[0]).toMatchObject({ sport: { slug: 'football' }, games: 1, provisional: true });
    expect((await api().post(`/api/pickup/${g.id}/result`).set(bearer(us[0].accessToken)).send({ result: 'B' })).status).toBe(409);
    const again = await pool.query(`SELECT games FROM player_ratings WHERE user_id = $1`, [us[0].user.id]);
    expect(again.rows[0].games).toBe(1);
  });
  it('a draw between even teams changes no ratings', async () => {
    const { us, g } = await fullGame(4);
    await api().post(`/api/pickup/${g.id}/balance`).set(bearer(us[0].accessToken)); await start(g.id);
    const r = await api().post(`/api/pickup/${g.id}/result`).set(bearer(us[0].accessToken)).send({ result: 'D' });
    expect(r.body.game.ratingChanges.every((c: any) => c.after === c.before)).toBe(true);
  });
  it('shows ratings on a public player profile call', async () => {
    const u = await registerUser();
    const r = await api().get(`/api/players/${u.user.id}/ratings`);
    expect(r.status).toBe(200); expect(r.body.ratings).toEqual([]);
  });
});

describe('Live Cam, turf quality and weather', () => {
  it('owner sets camera, indoor/outdoor, turf quality and location; venues show a Live Cam flag, never the link', async () => {
    const { owner, venue } = await makeVenue();
    const put = await api().put(`/api/owner/venues/${venue.id}/live`).set(bearer(owner.accessToken))
      .send({ liveCamUrl: 'https://cam.example.com/turf1', isOutdoor: false, turfQuality: 4, lat: 26.9, lng: 75.8 });
    expect(put.status).toBe(200);
    const one = await api().get(`/api/venues/${venue.id}`);
    expect(one.body.venue).toMatchObject({ liveCam: true, isOutdoor: false, turfQuality: 4, lat: 26.9, lng: 75.8 });
    expect(JSON.stringify(one.body)).not.toContain('cam.example.com');
    const list = await api().get('/api/venues?city=Jaipur');
    expect(JSON.stringify(list.body)).not.toContain('cam.example.com');
  });
  it('gives the camera link only to logged-in players', async () => {
    const { owner, venue } = await makeVenue(); const p = await registerUser();
    await api().put(`/api/owner/venues/${venue.id}/live`).set(bearer(owner.accessToken)).send({ liveCamUrl: 'https://cam.example.com/a' });
    expect((await api().get(`/api/venues/${venue.id}/live-cam`)).status).toBe(401);
    const r = await api().get(`/api/venues/${venue.id}/live-cam`).set(bearer(p.accessToken));
    expect(r.status).toBe(200); expect(r.body.url).toBe('https://cam.example.com/a');
  });
  it('404s when the venue has no camera', async () => {
    const { venue } = await makeVenue(); const p = await registerUser();
    expect((await api().get(`/api/venues/${venue.id}/live-cam`).set(bearer(p.accessToken))).status).toBe(404);
  });
  it('only the venue owner can change these settings', async () => {
    const { venue } = await makeVenue(); const stranger = await registerUser();
    expect((await api().put(`/api/owner/venues/${venue.id}/live`).set(bearer(stranger.accessToken)).send({ turfQuality: 5 })).status).toBe(403);
    const other = await makeVenue();
    expect((await api().put(`/api/owner/venues/${venue.id}/live`).set(bearer(other.owner.accessToken)).send({ turfQuality: 5 })).status).toBe(403);
  });
  it('rejects an http camera link, a turf score of 9, and an empty change', async () => {
    const { owner, venue } = await makeVenue();
    const put = (b: object) => api().put(`/api/owner/venues/${venue.id}/live`).set(bearer(owner.accessToken)).send(b);
    expect((await put({ liveCamUrl: 'http://insecure.example.com' })).status).toBe(400);
    expect((await put({ liveCamUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await put({ turfQuality: 9 })).status).toBe(400);
    expect((await put({})).status).toBe(400);
  });
  it('the owner can switch the camera off again', async () => {
    const { owner, venue } = await makeVenue();
    await api().put(`/api/owner/venues/${venue.id}/live`).set(bearer(owner.accessToken)).send({ liveCamUrl: 'https://cam.example.com/b' });
    await api().put(`/api/owner/venues/${venue.id}/live`).set(bearer(owner.accessToken)).send({ liveCamUrl: null });
    expect((await api().get(`/api/venues/${venue.id}`)).body.venue.liveCam).toBe(false);
  });
  it('weather answers in plain words from a fake provider, and never errors when the provider is down', async () => {
    setWeatherFetcher(async () => ({ code: 63, tempC: 27.4, rainChancePct: 85, precipMm: 1.2 }));
    const w = await api().get('/api/weather?city=Jaipur');
    expect(w.status).toBe(200); expect(w.body).toMatchObject({ available: true, tempC: 27, condition: 'Rain', playability: 'rain' });
    setWeatherFetcher(async () => { throw new Error('down'); });
    const down = await api().get('/api/weather?city=Jaipur');
    expect(down.status).toBe(200); expect(down.body).toEqual({ available: false });
    setWeatherFetcher(null);
  });
  it('weather for an unknown city or a bad location is handled', async () => {
    expect((await api().get('/api/weather?city=Atlantis')).body).toEqual({ available: false });
    expect((await api().get('/api/weather?lat=abc&lng=1')).status).toBe(400);
    expect((await api().get('/api/weather?lat=95&lng=1')).status).toBe(400);
  });
});

describe('women-only games (self-declared gender)', () => {
  const setGender = (t: string, gender: string | null) => api().patch('/api/users/me').set(bearer(t)).send({ gender });
  it('only a profile set to Female can host or join one; everyone sees the flag', async () => {
    const [host, woman, other] = await users(3);
    expect((await post(host.accessToken, { womenOnly: true })).status).toBe(403);        // host has not said they are female
    expect((await setGender(host.accessToken, 'FEMALE')).status).toBe(200);
    const g = await post(host.accessToken, { womenOnly: true });
    expect(g.status).toBe(201); expect(g.body.game.womenOnly).toBe(true);
    const id = g.body.game.id;
    expect((await join(other.accessToken, id)).status).toBe(403);                         // no gender set
    expect((await setGender(other.accessToken, 'MALE')).status).toBe(200);
    expect((await join(other.accessToken, id)).body.error.code).toBe('WOMEN_ONLY');
    expect((await setGender(woman.accessToken, 'FEMALE')).status).toBe(200);
    expect((await join(woman.accessToken, id)).status).toBe(200);
    const list = await api().get('/api/pickup');
    expect(list.body.games.find((x: any) => x.id === id).womenOnly).toBe(true);
    expect((await post(host.accessToken)).body.game.womenOnly).toBe(false);               // ordinary games stay open to everyone
  });
});
