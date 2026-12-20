import { describe, it, expect } from 'vitest';
import { api, bearer, registerUser, futureDate } from './helpers.js';

const payload = (over: Record<string, unknown> = {}) => ({
  sport: 'cricket', name: 'Weekend Cup', city: 'Jaipur', area: 'Malviya Nagar', date: futureDate(5), hour: 9, maxTeams: 4, entryFeePaise: 50000, ...over,
});
const create = (token: string, over: Record<string, unknown> = {}) => api().post('/api/tournaments').set(bearer(token)).send(payload(over));
const reg = (token: string, id: string, teamName: string) => api().post(`/api/tournaments/${id}/register`).set(bearer(token)).send({ teamName });

describe('tournaments', () => {
  it('creates, lists and shows a tournament; rejects past dates and unknown sports', async () => {
    const org = await registerUser();
    const ok = await create(org.accessToken);
    expect(ok.status).toBe(201);
    expect(ok.body.tournament).toMatchObject({ maxTeams: 4, teamsRegistered: 0, slotsLeft: 4, isOrganizer: true, sport: { slug: 'cricket' } });
    const list = await api().get('/api/tournaments?sport=cricket');
    expect(list.body.tournaments.some((t: any) => t.id === ok.body.tournament.id)).toBe(true);
    expect((await create(org.accessToken, { date: '2020-01-01' })).status).toBe(400);
    expect((await create(org.accessToken, { sport: 'quidditch' })).status).toBe(400);
    expect((await api().post('/api/tournaments').send(payload())).status).toBe(401);
  });

  it('registers teams, blocks duplicates, and frees the slot on withdraw', async () => {
    const org = await registerUser(); const a = await registerUser(); const b = await registerUser();
    const id = (await create(org.accessToken)).body.tournament.id;
    const r1 = await reg(a.accessToken, id, 'Jaipur Lions');
    expect(r1.status).toBe(200); expect(r1.body.tournament).toMatchObject({ teamsRegistered: 1, slotsLeft: 3, myTeam: 'Jaipur Lions' });
    const dupCaptain = await reg(a.accessToken, id, 'Another Name');
    expect(dupCaptain.status).toBe(409); expect(dupCaptain.body.error.code).toBe('ALREADY_REGISTERED');
    const dupName = await reg(b.accessToken, id, 'jaipur lions');
    expect(dupName.status).toBe(409); expect(dupName.body.error.code).toBe('TEAM_NAME_TAKEN');
    const out = await api().delete(`/api/tournaments/${id}/register`).set(bearer(a.accessToken));
    expect(out.status).toBe(200); expect(out.body.tournament.slotsLeft).toBe(4);
    expect((await api().delete(`/api/tournaments/${id}/register`).set(bearer(a.accessToken))).status).toBe(404);
    expect((await api().post(`/api/tournaments/${id}/register`).send({ teamName: 'No Login' })).status).toBe(401);
  });

  it('never overfills: 8 simultaneous sign-ups into 3 slots gives exactly 3 teams', async () => {
    const org = await registerUser();
    const id = (await create(org.accessToken, { maxTeams: 3 })).body.tournament.id;
    const users = await Promise.all(Array.from({ length: 8 }, () => registerUser()));
    const results = await Promise.all(users.map((u, i) => reg(u.accessToken, id, `Team ${i + 1}`)));
    expect(results.filter((r) => r.status === 200).length).toBe(3);
    expect(results.filter((r) => r.status === 409 && r.body.error.code === 'TOURNAMENT_FULL').length).toBe(5);
    const t = (await api().get(`/api/tournaments/${id}`)).body.tournament;
    expect(t.teamsRegistered).toBe(3); expect(t.slotsLeft).toBe(0);
  });

  it('only the organiser can cancel; cancelled tournaments refuse sign-ups and leave the list', async () => {
    const org = await registerUser(); const other = await registerUser(); const cap = await registerUser();
    const id = (await create(org.accessToken)).body.tournament.id;
    await reg(cap.accessToken, id, 'Early Birds');
    expect((await api().post(`/api/tournaments/${id}/cancel`).set(bearer(other.accessToken))).status).toBe(403);
    const c = await api().post(`/api/tournaments/${id}/cancel`).set(bearer(org.accessToken));
    expect(c.status).toBe(200); expect(c.body.tournament.status).toBe('CANCELLED');
    const late = await reg(other.accessToken, id, 'Too Late');
    expect(late.status).toBe(409); expect(late.body.error.code).toBe('TOURNAMENT_CLOSED');
    const list = await api().get('/api/tournaments');
    expect(list.body.tournaments.some((t: any) => t.id === id)).toBe(false);
  });
});
