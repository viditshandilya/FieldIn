import { describe, it, expect } from 'vitest';
import { api, bearer, registerUser } from './helpers.js';

const open = (token: string, userId: string) => api().post('/api/chats').set(bearer(token)).send({ userId });
const send = (token: string, id: string, body: string) => api().post(`/api/chats/${id}/messages`).set(bearer(token)).send({ body });
const poll = (token: string, id: string, after?: number) => api().get(`/api/chats/${id}/messages${after === undefined ? '' : '?after=' + after}`).set(bearer(token));
const unread = async (t: string) => (await api().get('/api/chats/unread').set(bearer(t))).body.unread as number;

async function pair() { const a = await registerUser(), b = await registerUser(); const c = (await open(a.accessToken, b.user.id)).body.conversation; return { a, b, c }; }

describe('chat', () => {
  it('opens one conversation per pair, whichever side starts it', async () => {
    const { a, b, c } = await pair();
    expect(c.other.id).toBe(b.user.id);
    const again = await open(a.accessToken, b.user.id);
    const fromB = await open(b.accessToken, a.user.id);
    expect(again.body.conversation.id).toBe(c.id); expect(fromB.body.conversation.id).toBe(c.id);
    expect(fromB.body.conversation.other.id).toBe(a.user.id);
    expect((await open(a.accessToken, a.user.id)).status).toBe(400);
    expect((await open(a.accessToken, '00000000-0000-4000-8000-000000000000')).status).toBe(404);
    expect((await open(a.accessToken, 'not-a-uuid-not-a-uuid-not-a-uuid-xxx')).status).toBe(404);
    expect((await api().post('/api/chats').send({ userId: b.user.id })).status).toBe(401);
  });

  it('sends, receives, polls with a cursor, and tracks unread', async () => {
    const { a, b, c } = await pair();
    expect(await unread(b.accessToken)).toBe(0);
    const m1 = await send(a.accessToken, c.id, 'Hi! Want to play football tonight?');
    expect(m1.status).toBe(201); expect(m1.body.message).toMatchObject({ body: 'Hi! Want to play football tonight?', mine: true });
    await send(a.accessToken, c.id, 'At 7 pm?');
    expect(await unread(b.accessToken)).toBe(2); expect(await unread(a.accessToken)).toBe(0);
    const list = (await api().get('/api/chats').set(bearer(b.accessToken))).body.conversations;
    expect(list[0]).toMatchObject({ unread: 2, lastMessage: 'At 7 pm?', other: { id: a.user.id } });
    const first = await poll(b.accessToken, c.id);
    expect(first.body.messages.map((m: any) => m.body)).toEqual(['Hi! Want to play football tonight?', 'At 7 pm?']);
    expect(first.body.messages.every((m: any) => m.mine === false)).toBe(true);
    const cursor = first.body.messages[1].id;
    expect((await poll(b.accessToken, c.id, cursor)).body.messages).toHaveLength(0);       // nothing new yet
    await send(a.accessToken, c.id, 'Bring your boots');
    const next = await poll(b.accessToken, c.id, cursor);
    expect(next.body.messages.map((m: any) => m.body)).toEqual(['Bring your boots']);       // only what is new
    await api().post(`/api/chats/${c.id}/read`).set(bearer(b.accessToken));
    expect(await unread(b.accessToken)).toBe(0);
    await send(b.accessToken, c.id, 'Yes, see you at 7');
    expect(await unread(a.accessToken)).toBe(1);
  });

  it('keeps conversations private: outsiders get 404', async () => {
    const { c } = await pair(); const outsider = await registerUser();
    expect((await poll(outsider.accessToken, c.id)).status).toBe(404);
    expect((await send(outsider.accessToken, c.id, 'hello')).status).toBe(404);
    expect((await api().post(`/api/chats/${c.id}/read`).set(bearer(outsider.accessToken))).status).toBe(404);
    expect((await api().get('/api/chats').set(bearer(outsider.accessToken))).body.conversations).toHaveLength(0);
    expect((await api().get(`/api/chats/${c.id}/messages`)).status).toBe(401);
  });

  it('validates messages: empty, too long, control characters; HTML is stored as plain text', async () => {
    const { a, c } = await pair();
    expect((await send(a.accessToken, c.id, '   ')).status).toBe(400);
    expect((await send(a.accessToken, c.id, 'x'.repeat(1001))).status).toBe(400);
    const ok = await send(a.accessToken, c.id, '\u0000Hello\u0007 <b>world</b> <script>alert(1)</script>');
    expect(ok.status).toBe(201); expect(ok.body.message.body).toBe('Hello <b>world</b> <script>alert(1)</script>');
  });

  it('slows down spammers (20 messages a minute) and caps new chats (20 a day)', async () => {
    const { a, c } = await pair();
    for (let i = 0; i < 20; i++) expect((await send(a.accessToken, c.id, `msg ${i}`)).status).toBe(201);
    const blocked = await send(a.accessToken, c.id, 'one too many');
    expect(blocked.status).toBe(429); expect(blocked.body.error.message).toMatch(/wait/i);
    const spammer = await registerUser(); let last: any;
    for (let i = 0; i < 21; i++) { const v = await registerUser(); last = await open(spammer.accessToken, v.user.id); }
    expect(last.status).toBe(429);
  });

  it('blocking stops messages in both directions, and can be undone', async () => {
    const { a, b, c } = await pair();
    await send(a.accessToken, c.id, 'before the block');
    expect((await api().put(`/api/users/${b.user.id}/block`).set(bearer(a.accessToken))).status).toBe(200);
    expect((await send(b.accessToken, c.id, 'are you there?')).status).toBe(403);
    expect((await send(a.accessToken, c.id, 'still there?')).status).toBe(403);
    expect((await open(b.accessToken, a.user.id)).status).toBe(403);
    expect((await poll(a.accessToken, c.id)).body.blocked).toBe(true);
    expect((await poll(b.accessToken, c.id)).body.messages.length).toBeGreaterThan(0); // history stays readable
    expect((await api().put(`/api/users/${a.user.id}/block`).set(bearer(a.accessToken))).status).toBe(400);
    await api().delete(`/api/users/${b.user.id}/block`).set(bearer(a.accessToken));
    expect((await send(b.accessToken, c.id, 'sorry about that')).status).toBe(201);
  });
});
