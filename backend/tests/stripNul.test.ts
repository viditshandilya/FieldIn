import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('NUL bytes in input', () => {
  const app = createApp();
  it('a NUL in the venue search is dropped, not a 500', async () => {
    const r = await request(app).get('/api/venues?q=a%00b');
    expect(r.status).toBe(200);
  });
  it('a NUL in a JSON body is dropped, not a 500', async () => {
    const r = await request(app).post('/api/auth/login').send({ identifier: 'nobody\u0000@example.com', password: 'Wrong12345' });
    expect(r.status).toBeLessThan(500);
  });
});
