import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, registerUser, makeVenue, makeAdmin, book } from './helpers.js';
import { pool } from '../src/config/db.js';

afterAll(async () => { await pool.end(); });

describe('engagement API (real database)', () => {
  it('profile shows tier and badges; a brand-new player has no decay', async () => {
    const u = await registerUser();
    const r = (await api().get(`/api/players/${u.user.id}/resume`).set(bearer(u.accessToken))).body.resume;
    expect(r.tier).toMatchObject({ key: 'BRONZE', next: { label: 'Silver', pointsNeeded: 100 } });
    expect(r.badges).toHaveLength(8);
    expect(r.badges.every((b: any) => !b.earned)).toBe(true);
    expect(r.trustDecay).toBe(0);
  });

  it('recommends unseen venues in the player\'s city for the sports they play, and not venues they already played', async () => {
    const { venue: seen } = await makeVenue({ sports: ['cricket'], city: 'Recoville', area: 'North' });
    const { venue: fresh } = await makeVenue({ sports: ['cricket'], city: 'Recoville', area: 'South' });
    const { venue: other } = await makeVenue({ sports: ['cricket'], city: 'Pune', area: 'Kothrud' });
    const u = await registerUser({ sports: ['cricket'], city: 'Recoville' });
    // before any games: falls back to the sports on the profile
    let rec = (await api().get('/api/recommendations/venues').set(bearer(u.accessToken))).body.venues;
    const ids = rec.map((v: any) => v.id);
    expect(ids).toContain(seen.id); expect(ids).toContain(fresh.id); expect(ids).not.toContain(other.id); // other city excluded
    // after an attended game at `seen`, that venue is no longer suggested
    const b = await book(u.accessToken, seen.id);
    expect(b.status).toBe(201);
    await pool.query(`INSERT INTO attendance (booking_id, user_id, status, marked_by) VALUES ($1,$2,'ATTENDED',$2)`, [b.body.booking.id, u.user.id]);
    rec = (await api().get('/api/recommendations/venues').set(bearer(u.accessToken))).body.venues;
    expect(rec.map((v: any) => v.id)).not.toContain(seen.id);
    expect(rec.map((v: any) => v.id)).toContain(fresh.id);
    expect(rec[0].reason).toMatch(/You play/);
    expect((await api().get('/api/recommendations/venues')).status).toBe(401);
  });

  it('trust decays on the profile after a long gap and earns First game badge', async () => {
    const { venue } = await makeVenue();
    const u = await registerUser();
    const b = await book(u.accessToken, venue.id);
    await pool.query(`INSERT INTO attendance (booking_id, user_id, status, marked_by) VALUES ($1,$2,'ATTENDED',$2)`, [b.body.booking.id, u.user.id]);
    await pool.query(`UPDATE bookings SET starts_at = now() - interval '200 days', ends_at = now() - interval '200 days' + interval '1 hour' WHERE id = $1`, [b.body.booking.id]).catch(() => {});
    const r = (await api().get(`/api/players/${u.user.id}/resume`).set(bearer(u.accessToken))).body.resume;
    expect(r.badges.find((x: any) => x.key === 'FIRST_GAME').earned).toBe(true);
    expect(r.trustDecay).toBeGreaterThan(0);
  });

  it('demand heatmap is admin-only and lists areas with a gap figure', async () => {
    await makeVenue({ area: 'Mansarovar' });
    const admin = await makeAdmin(), u = await registerUser();
    expect((await api().get('/api/admin/demand-heatmap').set(bearer(u.accessToken))).status).toBe(403);
    expect((await api().get('/api/admin/demand-heatmap')).status).toBe(401);
    const d = (await api().get('/api/admin/demand-heatmap').set(bearer(admin.accessToken))).body;
    expect(d.days).toBe(60);
    expect(d.areas.find((a: any) => a.area === 'Mansarovar')).toMatchObject({ venues: expect.any(Number), gap: expect.any(Number) });
  });
});
