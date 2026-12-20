import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
describe('news and best xi', () => {
  const app = createApp();
  it('are public to read, publishing is not', async () => {
    expect((await request(app).get('/api/news')).status).toBe(200);
    expect((await request(app).get('/api/best-xi')).status).toBe(200);
    expect((await request(app).post('/api/admin/news').send({ title: 'Hello', body: 'Long enough body' })).status).toBe(401);
  });
});
