import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { api, bearer, registerUser, makeVenue } from './helpers.js';
import { pool } from '../src/config/db.js';
import { rescueLegacyImages, UPLOAD_ROOT } from '../src/services/mediaService.js';

const png = (w = 64) => sharp({ create: { width: w, height: w, channels: 3, background: '#10B981' } }).png().toBuffer();
const up = (token: string, venueId: string, body: Buffer | string, type = 'image/png') =>
  api().post(`/api/owner/venues/${venueId}/images`).set(bearer(token)).set('Content-Type', type).send(body as any);

describe('venue photos', () => {
  it('accepts a real photo, converts it to WebP, serves it safely and makes it the cover', async () => {
    const { owner, venue } = await makeVenue();
    const r = await up(owner.accessToken, venue.id, await png());
    expect(r.status).toBe(201);
    expect(r.body.images).toHaveLength(1);
    expect(r.body.images[0].url).toMatch(/^\/uploads\/venues\/[a-f0-9]{32}\.webp$/);
    const file = await api().get(r.body.images[0].url);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('image/webp');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    const detail = await api().get(`/api/venues/${venue.id}`);
    expect(detail.body.venue.imageUrl).toBe(r.body.images[0].url);
    expect(detail.body.venue.images).toHaveLength(1);
  });

  it('strips hidden metadata such as GPS from uploaded photos', async () => {
    const { owner, venue } = await makeVenue();
    const jpeg = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#fff' } }).jpeg().withMetadata({ exif: { IFD0: { Copyright: 'secret-owner-info' } } }).toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();
    const r = await up(owner.accessToken, venue.id, jpeg, 'image/jpeg');
    expect(r.status).toBe(201);
    const served = await api().get(r.body.images[0].url).buffer(true).parse((res, cb) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); });
    expect((await sharp(served.body).metadata()).exif).toBeUndefined();
  });

  it('rejects fake images, wrong types, strangers and anonymous uploads', async () => {
    const { owner, venue } = await makeVenue();
    expect((await up(owner.accessToken, venue.id, 'this is not an image', 'image/png')).status).toBe(400);
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#000' } }).gif().toBuffer();
    expect((await up(owner.accessToken, venue.id, gif, 'image/png')).status).toBe(400);
    expect((await up(owner.accessToken, venue.id, Buffer.from('<svg onload=alert(1)/>'), 'image/svg+xml')).status).toBe(400);
    const stranger = await registerUser();
    expect((await up(stranger.accessToken, venue.id, await png())).status).toBe(403);
    const other = await makeVenue();
    expect((await up(other.owner.accessToken, venue.id, await png())).status).toBe(403);
    expect((await api().post(`/api/owner/venues/${venue.id}/images`).set('Content-Type', 'image/png').send(await png())).status).toBe(401);
  });

  it('allows at most 8 photos, and delete / set-cover work', async () => {
    const { owner, venue } = await makeVenue();
    const img = await png();
    let last: any;
    for (let i = 0; i < 8; i++) last = await up(owner.accessToken, venue.id, img);
    expect(last.body.images).toHaveLength(8);
    const ninth = await up(owner.accessToken, venue.id, img);
    expect(ninth.status).toBe(409); expect(ninth.body.error.code).toBe('IMAGE_LIMIT');
    const ids = last.body.images.map((x: any) => x.id);
    const cover = await api().post(`/api/owner/venues/${venue.id}/images/${ids[3]}/cover`).set(bearer(owner.accessToken));
    expect(cover.status).toBe(200); expect(cover.body.images[0].id).toBe(ids[3]);
    expect((await api().get(`/api/venues/${venue.id}`)).body.venue.imageUrl).toBe(cover.body.images[0].url);
    const del = await api().delete(`/api/owner/venues/${venue.id}/images/${ids[3]}`).set(bearer(owner.accessToken));
    expect(del.status).toBe(200); expect(del.body.images).toHaveLength(7);
    expect((await api().get(cover.body.images[0].url)).status).toBe(404);
  });
});

describe('photos live in the database, so a redeploy cannot lose them', () => {
  const big = () => sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 0, g: 0, b: 0 }, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).jpeg().toBuffer();

  it('still serves a photo after the whole uploads folder is wiped (what a redeploy does)', async () => {
    const { owner, venue } = await makeVenue();
    const r = await up(owner.accessToken, venue.id, await png());
    await fs.rm(UPLOAD_ROOT, { recursive: true, force: true });
    const file = await api().get(r.body.images[0].url);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('image/webp');
    expect(file.headers['cache-control']).toContain('immutable');
  });

  it('serves a much smaller thumbnail for cards, and answers 304 when the browser already has the photo', async () => {
    const { owner, venue } = await makeVenue();
    const r = await up(owner.accessToken, venue.id, await big(), 'image/jpeg');
    const url: string = r.body.images[0].url;
    const bin = (res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); };
    const full = await api().get(url).buffer(true).parse(bin);
    const thumb = await api().get(url.replace('/venues/', '/venues/thumb/')).buffer(true).parse(bin);
    expect(thumb.status).toBe(200);
    expect((await sharp(thumb.body).metadata()).width).toBeLessThanOrEqual(480);
    expect(thumb.body.length).toBeLessThan(full.body.length);
    const again = await api().get(url).set('If-None-Match', full.headers.etag);
    expect(again.status).toBe(304);
  });

  it('refuses odd file names and unknown photos', async () => {
    expect((await api().get('/uploads/venues/..%2F..%2Fetc%2Fpasswd')).status).toBe(404);
    expect((await api().get('/uploads/venues/' + 'a'.repeat(32) + '.webp')).status).toBe(404);
    expect((await api().get('/uploads/venues/thumb/not-a-photo.png')).status).toBe(404);
  });

  it('startup rescue: imports an old disk photo that still exists, removes dead ones, fixes the cover and tells the owner', async () => {
    const { owner, venue } = await makeVenue();
    const dir = path.join(UPLOAD_ROOT, 'venues'); await fs.mkdir(dir, { recursive: true });
    const alive = 'b'.repeat(32) + '.webp', dead = 'c'.repeat(32) + '.webp';
    await fs.writeFile(path.join(dir, alive), await sharp(await png(50)).webp().toBuffer());
    await pool.query(`INSERT INTO venue_images (venue_id, file, position) VALUES ($1,$2,0), ($1,$3,1)`, [venue.id, dead, alive]);
    await pool.query(`UPDATE venues SET image_url = $2 WHERE id = $1`, [venue.id, '/uploads/venues/' + dead]);

    const res = await rescueLegacyImages();
    expect(res.imported).toBeGreaterThanOrEqual(1);
    const d = (await api().get(`/api/venues/${venue.id}`)).body.venue;
    expect(d.images).toHaveLength(1);
    expect(d.images[0].url).toBe('/uploads/venues/' + alive);
    expect(d.imageUrl).toBe('/uploads/venues/' + alive);                       // cover moved to the surviving photo
    expect((await api().get(d.images[0].url)).status).toBe(200);
    const n = (await pool.query(`SELECT title FROM notifications WHERE user_id = $1 AND type = 'VENUE_PHOTO_LOST'`, [owner.user.id])).rows;
    expect(n).toHaveLength(1);
    await rescueLegacyImages();                                                  // running again changes nothing and does not notify twice
    expect((await pool.query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'VENUE_PHOTO_LOST'`, [owner.user.id])).rowCount).toBe(1);
  });

  it('startup rescue: a venue whose only photo is gone ends with no cover instead of a broken image', async () => {
    const { venue } = await makeVenue();
    const dead = 'd'.repeat(32) + '.webp';
    await pool.query(`INSERT INTO venue_images (venue_id, file, position) VALUES ($1,$2,0)`, [venue.id, dead]);
    await pool.query(`UPDATE venues SET image_url = $2 WHERE id = $1`, [venue.id, '/uploads/venues/' + dead]);
    await rescueLegacyImages();
    const d = (await api().get(`/api/venues/${venue.id}`)).body.venue;
    expect(d.images).toHaveLength(0);
    expect(d.imageUrl).toBeNull();
  });
});

describe('amenities and FAQs: tick ready-made choices', () => {
  it('serves the catalogue', async () => {
    const r = await api().get('/api/catalogue');
    expect(r.status).toBe(200);
    expect(r.body.amenities.length).toBeGreaterThan(10);
    expect(r.body.faqPresets[0]).toHaveProperty('answers');
  });

  it('saves ticked amenities plus a few of the owner\'s own, and rejects unknown ones', async () => {
    const { owner, venue } = await makeVenue();
    const put = (b: object) => api().put(`/api/owner/venues/${venue.id}/amenities`).set(bearer(owner.accessToken)).send(b);
    const ok = await put({ amenities: ['floodlights', 'parking', 'water'], extra: ['Prayer room'] });
    expect(ok.status).toBe(200); expect(ok.body.amenities).toEqual(['Floodlights', 'Parking', 'Drinking water', 'Prayer room']);
    expect((await api().get(`/api/venues/${venue.id}`)).body.venue.amenities).toContain('Prayer room');
    expect((await put({ amenities: ['teleporter'], extra: [] })).status).toBe(400);
    expect((await put({ amenities: [], extra: ['aa', 'bb', 'cc', 'dd', 'ee', 'ff'] })).status).toBe(400);
    const stranger = await registerUser();
    expect((await api().put(`/api/owner/venues/${venue.id}/amenities`).set(bearer(stranger.accessToken)).send({ amenities: [], extra: [] })).status).toBe(403);
  });

  it('saves FAQs picked from presets (choose an answer, or write your own) and fully custom ones', async () => {
    const { owner, venue } = await makeVenue();
    const put = (items: object[]) => api().put(`/api/owner/venues/${venue.id}/faqs`).set(bearer(owner.accessToken)).send({ items });
    const ok = await put([
      { presetId: 'parking', answerIndex: 0 },
      { presetId: 'equipment', answer: 'Bats and balls on rent, Rs. 50 per hour' },
      { question: 'Do you have a prayer room?', answer: 'Yes, next to the washrooms.' },
    ]);
    expect(ok.status).toBe(200);
    expect(ok.body.faqs.map((f: any) => f.answer)).toEqual(['Yes, free parking on site', 'Bats and balls on rent, Rs. 50 per hour', 'Yes, next to the washrooms.']);
    expect((await api().get(`/api/venues/${venue.id}`)).body.venue.faqs).toHaveLength(3);
    expect((await put([{ presetId: 'nope', answerIndex: 0 }])).status).toBe(400);
    expect((await put([{ presetId: 'parking' }])).status).toBe(400);
    expect((await put([{ presetId: 'parking', answerIndex: 0 }, { presetId: 'parking', answerIndex: 1 }])).status).toBe(400);
    expect((await put([{ question: 'Only a question?' }])).status).toBe(400);
    expect((await put(Array.from({ length: 13 }, (_, i) => ({ question: `Question number ${i}?`, answer: 'An answer.' })))).status).toBe(400);
    expect((await put([])).body.faqs).toEqual([]);
  });
});
