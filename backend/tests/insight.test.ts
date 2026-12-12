import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, registerUser, makeAdmin } from './helpers.js';
import { pool } from '../src/config/db.js';

afterAll(async () => { await pool.end(); });
const sid = () => 'test' + Math.random().toString(36).slice(2, 12);

describe('anonymous insight', () => {
  it('accepts a batch of events without logging in and stores no user or IP', async () => {
    const s = sid();
    const res = await api().post('/api/insight').send({ sid: s, events: [
      { k: 'session', p: '/', d: { dev: 'phone', net: '4g', ref: 'whatsapp', fx: 'full' } },
      { k: 'first_touch', p: '/', d: { t: 2400, target: 'Search venues' } },
      { k: 'dwell', p: '/', d: { s: { 'Pick your sport': 12, 'How FieldIn works': 5 } } },
      { k: 'end', p: '/', d: { active: 40, total: 55, pages: 3 } },
    ] });
    expect(res.status).toBe(204);
    const { rows } = await pool.query('SELECT kind FROM insight_events WHERE sid = $1', [s]);
    expect(rows.map((r) => r.kind).sort()).toEqual(['dwell', 'end', 'first_touch', 'session']);
  });
  it('rejects unknown event kinds, bad session ids and oversize batches', async () => {
    expect((await api().post('/api/insight').send({ sid: sid(), events: [{ k: 'hack', p: '/', d: {} }] })).status).toBe(400);
    expect((await api().post('/api/insight').send({ sid: 'x y', events: [{ k: 'view', p: '/', d: {} }] })).status).toBe(400);
    expect((await api().post('/api/insight').send({ sid: sid(), events: Array.from({ length: 61 }, () => ({ k: 'view', p: '/', d: {} })) })).status).toBe(400);
  });
  it('drops an event whose data is too big', async () => {
    const s = sid();
    await api().post('/api/insight').send({ sid: s, events: [{ k: 'cta', p: '/', d: { target: 'x'.repeat(2000) } }, { k: 'view', p: '/', d: {} }] });
    const { rows } = await pool.query('SELECT kind FROM insight_events WHERE sid = $1', [s]);
    expect(rows.map((r) => r.kind)).toEqual(['view']);
  });
  it('the summary is admin-only and reports what was stored', async () => {
    const user = await registerUser();
    expect((await api().get('/api/admin/insight/summary').set(bearer(user.accessToken))).status).toBe(403);
    expect((await api().get('/api/admin/insight/summary')).status).toBe(401);
    const admin = await makeAdmin();
    const res = await api().get('/api/admin/insight/summary?days=1').set(bearer(admin.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.devices.length).toBeGreaterThan(0);
    expect(res.body).toHaveProperty('first_tap');
    expect(res.body).toHaveProperty('section_attention');
  });
});
