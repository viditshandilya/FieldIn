import { describe, it, expect } from 'vitest';
import { api, bearer, registerUser } from './helpers.js';
describe('SOS', () => {
  it('needs a contact, sends, and stops after 3 in 10 minutes', async () => {
    const u = await registerUser();
    const alert = () => api().post('/api/sos/alert').set(bearer(u.accessToken)).send({});
    expect((await alert()).status).toBe(400);
    expect((await api().put('/api/sos/contact').set(bearer(u.accessToken)).send({ name: 'Asha', mobile: '9876543210' })).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await alert()).status).toBe(200);
    expect((await alert()).status).toBe(429);
  });
});
