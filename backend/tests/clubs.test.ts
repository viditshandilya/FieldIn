import { describe, it, expect } from 'vitest';
import { api, bearer, registerUser } from './helpers.js';

const uniq = () => Math.random().toString(36).slice(2, 8);
const payload = (over: Record<string, unknown> = {}) => ({ kind: 'CLUB', name: `Jaipur Strikers ${uniq()}`, sport: 'cricket', city: 'Jaipur', area: 'Malviya Nagar', description: 'Sunday cricket', ...over });
const create = (t: string, over: Record<string, unknown> = {}) => api().post('/api/clubs').set(bearer(t)).send(payload(over));

describe('clubs and societies', () => {
  it('creates a club, makes the creator its owner, lists and shows it', async () => {
    const o = await registerUser();
    const res = await create(o.accessToken, { name: `Lions ${uniq()}`, kind: 'SOCIETY' });
    expect(res.status).toBe(201);
    expect(res.body.club).toMatchObject({ kind: 'SOCIETY', members: 1, isOwner: true, isMember: true, sport: { slug: 'cricket' } });
    expect(res.body.club.memberList[0].role).toBe('OWNER');
    const list = await api().get('/api/clubs?sport=cricket&city=Jaipur');
    expect(list.body.clubs.some((c: any) => c.id === res.body.club.id)).toBe(true);
    expect((await api().get(`/api/clubs/${res.body.club.id}`)).status).toBe(200);
    expect((await api().get('/api/clubs/not-a-uuid')).status).toBe(400);
  });

  it('rejects bad input and logged-out creation; a club may have no sport', async () => {
    const o = await registerUser();
    expect((await create(o.accessToken, { sport: 'quidditch' })).status).toBe(400);
    expect((await create(o.accessToken, { name: 'ab' })).status).toBe(400);
    expect((await api().post('/api/clubs').send(payload())).status).toBe(401);
    const none = await create(o.accessToken, { sport: undefined });
    expect(none.status).toBe(201); expect(none.body.club.sport).toBeNull();
  });

  it('blocks a duplicate name in the same city (any letter case) and caps a person at 5 clubs', async () => {
    const o = await registerUser(); const name = `Unique Name ${uniq()}`;
    expect((await create(o.accessToken, { name })).status).toBe(201);
    const dup = await create((await registerUser()).accessToken, { name: name.toUpperCase() });
    expect(dup.status).toBe(409); expect(dup.body.error.code).toBe('CLUB_NAME_TAKEN');
    const p = await registerUser();
    for (let i = 0; i < 5; i++) expect((await create(p.accessToken)).status).toBe(201);
    const sixth = await create(p.accessToken); expect(sixth.status).toBe(409); expect(sixth.body.error.code).toBe('CLUB_LIMIT');
  });

  it('lets people join and leave; double joins fail; the owner cannot leave', async () => {
    const o = await registerUser(); const m = await registerUser();
    const id = (await create(o.accessToken)).body.club.id;
    const j = await api().post(`/api/clubs/${id}/join`).set(bearer(m.accessToken));
    expect(j.status).toBe(200); expect(j.body.club).toMatchObject({ members: 2, isMember: true, isOwner: false });
    const again = await api().post(`/api/clubs/${id}/join`).set(bearer(m.accessToken));
    expect(again.status).toBe(409); expect(again.body.error.code).toBe('ALREADY_MEMBER');
    const lv = await api().delete(`/api/clubs/${id}/join`).set(bearer(m.accessToken));
    expect(lv.status).toBe(200); expect(lv.body.club.members).toBe(1);
    expect((await api().delete(`/api/clubs/${id}/join`).set(bearer(m.accessToken))).status).toBe(404);
    const ow = await api().delete(`/api/clubs/${id}/join`).set(bearer(o.accessToken));
    expect(ow.status).toBe(409); expect(ow.body.error.code).toBe('OWNER_CANNOT_LEAVE');
    expect((await api().post(`/api/clubs/${id}/join`)).status).toBe(401);
  });

  it('only the owner can close a club, and a closed club disappears', async () => {
    const o = await registerUser(); const x = await registerUser();
    const id = (await create(o.accessToken)).body.club.id;
    expect((await api().post(`/api/clubs/${id}/close`).set(bearer(x.accessToken)).send({})).status).toBe(403);
    expect((await api().post(`/api/clubs/${id}/close`).set(bearer(o.accessToken)).send({})).status).toBe(200);
    expect((await api().get(`/api/clubs/${id}`)).status).toBe(404);
    expect((await api().post(`/api/clubs/${id}/join`).set(bearer(x.accessToken))).status).toBe(404);
  });

  it('never overfills the member count under 8 simultaneous joins (each person counted once)', async () => {
    const o = await registerUser(); const id = (await create(o.accessToken)).body.club.id;
    const people = await Promise.all(Array.from({ length: 8 }, () => registerUser()));
    await Promise.all(people.flatMap((p) => [api().post(`/api/clubs/${id}/join`).set(bearer(p.accessToken)), api().post(`/api/clubs/${id}/join`).set(bearer(p.accessToken))]));
    expect((await api().get(`/api/clubs/${id}`)).body.club.members).toBe(9);
  });
});
