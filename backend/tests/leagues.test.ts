import { describe, it, expect } from 'vitest';
import { api, bearer, registerUser, futureDate } from './helpers.js';
import { roundRobin, standings } from '../src/services/leagueService.js';

const uniq = () => Math.random().toString(36).slice(2, 8);
const payload = (over: Record<string, unknown> = {}) => ({ sport: 'football', name: `Winter League ${uniq()}`, city: 'Jaipur', area: 'Mansarovar', startsOn: futureDate(5), maxTeams: 8, ...over });
const create = (t: string, over: Record<string, unknown> = {}) => api().post('/api/leagues').set(bearer(t)).send(payload(over));
const reg = (t: string, id: string, teamName: string) => api().post(`/api/leagues/${id}/register`).set(bearer(t)).send({ teamName });
const start = (t: string, id: string) => api().post(`/api/leagues/${id}/start`).set(bearer(t)).send({});
const result = (t: string, id: string, mid: string, homeScore: number, awayScore: number) => api().post(`/api/leagues/${id}/matches/${mid}/result`).set(bearer(t)).send({ homeScore, awayScore });

describe('fixture maker (pure)', () => {
  it('pairs every team with every other team exactly once, for odd and even counts', () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const rounds = roundRobin(n); const seen = new Set<string>();
      for (const r of rounds) { const inRound = new Set<number>(); for (const [a, b] of r) { expect(a).not.toBe(b); expect(inRound.has(a) || inRound.has(b)).toBe(false); inRound.add(a); inRound.add(b); seen.add([a, b].sort().join('-')); } }
      expect(seen.size).toBe((n * (n - 1)) / 2);
    }
  });
  it('scores a table: 3 for a win, 1 for a draw, ties broken by goal difference', () => {
    const teams = [{ id: 'a', team_name: 'A' }, { id: 'b', team_name: 'B' }, { id: 'c', team_name: 'C' }];
    const rows = standings(teams, [{ home_team_id: 'a', away_team_id: 'b', home_score: 3, away_score: 0, played: true }, { home_team_id: 'b', away_team_id: 'c', home_score: 1, away_score: 1, played: true }, { home_team_id: 'a', away_team_id: 'c', home_score: 0, away_score: 0, played: false }]);
    expect(rows.map((r) => [r.teamName, r.points, r.gd, r.played])).toEqual([['A', 3, 3, 1], ['C', 1, 0, 1], ['B', 1, -3, 2]]);
  });
});

describe('leagues API', () => {
  it('creates and lists a league; rejects past dates, unknown sports and logged-out users', async () => {
    const o = await registerUser(); const ok = await create(o.accessToken);
    expect(ok.status).toBe(201); expect(ok.body.league).toMatchObject({ status: 'OPEN', isOrganizer: true, slotsLeft: 8, sport: { slug: 'football' } });
    expect((await api().get('/api/leagues?sport=football')).body.leagues.some((l: any) => l.id === ok.body.league.id)).toBe(true);
    expect((await create(o.accessToken, { startsOn: '2020-01-01' })).status).toBe(400);
    expect((await create(o.accessToken, { sport: 'quidditch' })).status).toBe(400);
    expect((await api().post('/api/leagues').send(payload())).status).toBe(401);
  });

  it('registers teams, blocks duplicate captains and names, and never overfills under a race', async () => {
    const o = await registerUser(); const a = await registerUser(); const b = await registerUser();
    const id = (await create(o.accessToken, { maxTeams: 3 })).body.league.id;
    expect((await reg(a.accessToken, id, 'Lions')).body.league).toMatchObject({ teamsRegistered: 1, myTeam: 'Lions' });
    expect((await reg(a.accessToken, id, 'Other')).body.error.code).toBe('ALREADY_REGISTERED');
    expect((await reg(b.accessToken, id, 'LIONS')).body.error.code).toBe('TEAM_NAME_TAKEN');
    const racers = await Promise.all(Array.from({ length: 6 }, () => registerUser()));
    await Promise.all(racers.map((p, i) => reg(p.accessToken, id, `Racer ${i}`)));
    expect((await api().get(`/api/leagues/${id}`)).body.league.teamsRegistered).toBe(3);
  });

  it('runs a whole league: start makes fixtures, only the organiser enters results, the table updates and the league finishes', async () => {
    const o = await registerUser(); const caps = await Promise.all([registerUser(), registerUser(), registerUser()]);
    const id = (await create(o.accessToken)).body.league.id;
    expect((await start(o.accessToken, id)).body.error.code).toBe('NOT_ENOUGH_TEAMS');
    for (let i = 0; i < 3; i++) await reg(caps[i].accessToken, id, `Team ${'ABC'[i]}`);
    expect((await start(caps[0].accessToken, id)).status).toBe(403);
    const started = await start(o.accessToken, id);
    expect(started.status).toBe(200); expect(started.body.league.status).toBe('ACTIVE'); expect(started.body.league.matches).toHaveLength(3);
    expect((await reg((await registerUser()).accessToken, id, 'Late')).body.error.code).toBe('LEAGUE_CLOSED');
    expect((await api().delete(`/api/leagues/${id}/register`).set(bearer(caps[0].accessToken))).body.error.code).toBe('LEAGUE_CLOSED');
    const ms = started.body.league.matches;
    expect((await result(caps[0].accessToken, id, ms[0].id, 1, 0)).status).toBe(403);
    expect((await api().post(`/api/leagues/${id}/matches/${ms[0].id}/result`).set(bearer(o.accessToken)).send({ homeScore: -1, awayScore: 0 })).status).toBe(400);
    expect((await result(o.accessToken, id, '00000000-0000-0000-0000-000000000000', 1, 0)).status).toBe(404);
    for (const m of ms.slice(0, 2)) await result(o.accessToken, id, m.id, 2, 1);
    let lg = (await api().get(`/api/leagues/${id}`)).body.league; expect(lg.status).toBe('ACTIVE'); expect(lg.table.reduce((s: number, r: any) => s + r.played, 0)).toBe(4);
    lg = (await result(o.accessToken, id, ms[2].id, 0, 0)).body.league;
    expect(lg.status).toBe('FINISHED'); expect(lg.table.reduce((s: number, r: any) => s + r.points, 0)).toBe(3 + 3 + 2);
    expect((await result(o.accessToken, id, ms[2].id, 5, 5)).body.error.code).toBe('LEAGUE_CLOSED');
  });

  it('lets a team withdraw before the start, and lets the organiser cancel', async () => {
    const o = await registerUser(); const a = await registerUser(); const id = (await create(o.accessToken)).body.league.id;
    await reg(a.accessToken, id, 'Quitters');
    expect((await api().delete(`/api/leagues/${id}/register`).set(bearer(a.accessToken))).body.league.teamsRegistered).toBe(0);
    expect((await api().delete(`/api/leagues/${id}/register`).set(bearer(a.accessToken))).status).toBe(404);
    expect((await api().post(`/api/leagues/${id}/cancel`).set(bearer(a.accessToken)).send({})).status).toBe(403);
    expect((await api().post(`/api/leagues/${id}/cancel`).set(bearer(o.accessToken)).send({})).body.league.status).toBe('CANCELLED');
    expect((await reg(a.accessToken, id, 'Again')).body.error.code).toBe('LEAGUE_CLOSED');
  });
});
