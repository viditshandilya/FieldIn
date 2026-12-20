import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';

export const app = createApp();
export const api = () => request(app);

let n = 0;
const used = new Set<string>();
export function newUserPayload(over: Record<string, unknown> = {}) {
  n += 1;
  let mobile = '';
  do { mobile = String(6 + Math.floor(Math.random() * 4)) + String(Math.floor(Math.random() * 1e9)).padStart(9, '0'); } while (used.has(mobile));
  used.add(mobile);
  return {
    fullName: `Test User ${n}`, email: `user${n}_${Date.now()}@example.com`, mobile,
    password: 'Passw0rdOK', city: 'Jaipur', area: 'Vaishali Nagar', sports: ['cricket'], ...over,
  };
}

export async function registerUser(over: Record<string, unknown> = {}) {
  const payload = newUserPayload(over);
  const res = await api().post('/api/auth/register').send(payload);
  if (res.status !== 201) throw new Error('register failed: ' + JSON.stringify(res.body));
  return { payload, ...res.body } as { payload: typeof payload; user: any; accessToken: string; refreshToken: string };
}

export async function makeRole(userId: string, role: string) {
  await pool.query(`UPDATE users SET role = $2 WHERE id = $1`, [userId, role]);
}
export const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

import { istDate } from '../src/utils/time.js';
export const futureDate = (days = 2) => istDate(new Date(Date.now() + days * 86400_000));

/** Creates an owner + an APPROVED venue open 6:00-23:00 at Rs. 1000/hour. */
export async function makeVenue(over: Record<string, unknown> = {}) {
  const owner = await registerUser();
  const res = await api().post('/api/venues').set(bearer(owner.accessToken)).send({
    name: 'Test Turf ' + Math.random().toString(36).slice(2, 7), city: 'Jaipur', area: 'Vaishali Nagar', address: '12 Test Road',
    pricePerHourPaise: 100000, openHour: 6, closeHour: 23, amenities: ['Floodlights'], sports: ['cricket', 'football'], ...over,
  });
  if (res.status !== 201) throw new Error('venue failed: ' + JSON.stringify(res.body));
  await pool.query(`UPDATE venues SET status = 'APPROVED' WHERE id = $1`, [res.body.venue.id]);
  // role changed in DB by submitVenue; re-login for a token carrying the new role
  const login = await api().post('/api/auth/login').send({ identifier: owner.payload.email, password: owner.payload.password });
  return { owner: { ...owner, accessToken: login.body.accessToken }, venue: res.body.venue as any };
}
export async function makeAdmin() {
  const a = await registerUser();
  await makeRole(a.user.id, 'ADMIN');
  return a;
}
export async function book(token: string, venueId: string, over: Record<string, unknown> = {}) {
  return api().post('/api/bookings').set(bearer(token)).send({ venueId, date: futureDate(2), startHour: 18, hours: 1, sport: 'cricket', ...over });
}
