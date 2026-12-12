import { describe, it, expect } from 'vitest';
import { api, bearer, makeVenue, registerUser, futureDate } from './helpers.js';
describe('women-only venue slots', () => {
  it('owner marks hours; only Female profiles can book them', async () => {
    const { owner, venue } = await makeVenue();
    const player = await registerUser();
    const url = `/api/owner/venues/${venue.id}/women-hours`;
    expect((await api().put(url).set(bearer(player.accessToken)).send({ hours: [10] })).status).toBe(403);
    expect((await api().put(url).set(bearer(owner.accessToken)).send({ hours: [10] })).status).toBe(200);
    const date = futureDate();
    const slots = (await api().get(`/api/venues/${venue.id}/slots?date=${date}`)).body.slots;
    expect(slots.find((s: any) => s.hour === 10).womenOnly).toBe(true);
    const book = () => api().post('/api/bookings').set(bearer(player.accessToken)).send({ venueId: venue.id, date, startHour: 9, hours: 2, paymentOption: 'PAY_ALL' });
    const no = await book();
    expect(no.status).toBe(403);
    expect(no.body.error.code).toBe('WOMEN_ONLY');
    await api().patch('/api/users/me').set(bearer(player.accessToken)).send({ gender: 'FEMALE' });
    expect((await book()).status).toBe(201);
  });
});
