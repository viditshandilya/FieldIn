import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { pool, tx } from '../config/db.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { amenityLabelById, faqPresetById } from '../domain/catalogue.js';
import { notify } from './notify.js';
import { logger } from '../config/logger.js';

export const UPLOAD_ROOT = path.resolve(env.UPLOAD_DIR);
const VENUE_DIR = path.join(UPLOAD_ROOT, 'venues'); // only read now, to rescue photos saved by older versions
export const MAX_IMAGES = 8;
export const MAX_FAQS = 12;
const urlOf = (file: string) => `/uploads/venues/${file}`;

async function ownVenue(c: { query: Function }, userId: string, role: string, venueId: string, lock = false) {
  const v = (await c.query(`SELECT owner_id FROM venues WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [venueId])).rows[0];
  if (!v) throw notFound('Venue not found');
  if (v.owner_id !== userId && role !== 'ADMIN') throw forbidden('You can only change your own venue');
}

export async function listImages(venueId: string) {
  const r = await pool.query(`SELECT id, file FROM venue_images WHERE venue_id = $1 AND data IS NOT NULL ORDER BY position, created_at`, [venueId]);
  return r.rows.map((x) => ({ id: x.id as string, url: urlOf(x.file) }));
}

async function syncCover(c: { query: Function }, venueId: string) {
  const first = (await c.query(`SELECT file FROM venue_images WHERE venue_id = $1 AND data IS NOT NULL ORDER BY position, created_at LIMIT 1`, [venueId])).rows[0];
  if (first) await c.query(`UPDATE venues SET image_url = $2 WHERE id = $1`, [venueId, urlOf(first.file)]);
  else await c.query(`UPDATE venues SET image_url = NULL WHERE id = $1 AND image_url LIKE '/uploads/%'`, [venueId]);
}

/** Resize to a WebP of at most `size` px. Never trust the upload: decode it for real, strip metadata (EXIF GPS), re-encode. */
const toWebp = (input: Buffer, size: number, quality: number) =>
  sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true }).webp({ quality }).toBuffer();

/** Photos are stored in PostgreSQL (full size + a small thumbnail), so they survive redeploys and are covered by database backups. */
export async function addVenueImage(userId: string, role: string, venueId: string, input: unknown) {
  await ownVenue(pool, userId, role, venueId);
  if (!Buffer.isBuffer(input) || !input.length) throw badRequest('Send a JPEG, PNG or WebP image (up to 5 MB)');
  let full: Buffer, thumb: Buffer;
  try {
    const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    if (!['jpeg', 'png', 'webp'].includes(meta.format ?? '')) throw new Error('format');
    [full, thumb] = await Promise.all([toWebp(input, 1600, 82), toWebp(input, 480, 74)]);
  } catch { throw badRequest('That file is not a valid JPEG, PNG or WebP photo'); }
  const file = crypto.randomBytes(16).toString('hex') + '.webp';
  await tx(async (c) => {
    await ownVenue(c, userId, role, venueId, true); // lock the venue so two uploads cannot both slip past the limit
    const n = (await c.query(`SELECT count(*)::int AS n, COALESCE(max(position), -1) AS mx FROM venue_images WHERE venue_id = $1`, [venueId])).rows[0];
    if (n.n >= MAX_IMAGES) throw conflict(`You can upload up to ${MAX_IMAGES} photos. Delete one first.`, 'IMAGE_LIMIT');
    await c.query(`INSERT INTO venue_images (venue_id, file, position, data, thumb) VALUES ($1,$2,$3,$4,$5)`, [venueId, file, n.mx + 1, full, thumb]);
    await syncCover(c, venueId);
  });
  return listImages(venueId);
}

export async function deleteVenueImage(userId: string, role: string, venueId: string, imageId: string) {
  await ownVenue(pool, userId, role, venueId);
  await tx(async (c) => {
    const r = await c.query(`DELETE FROM venue_images WHERE id = $1 AND venue_id = $2`, [imageId, venueId]);
    if (!r.rowCount) throw notFound('Photo not found');
    await syncCover(c, venueId);
  });
  return listImages(venueId);
}

export async function setCoverImage(userId: string, role: string, venueId: string, imageId: string) {
  await ownVenue(pool, userId, role, venueId);
  await tx(async (c) => {
    const rows = (await c.query(`SELECT id FROM venue_images WHERE venue_id = $1 AND data IS NOT NULL ORDER BY position, created_at`, [venueId])).rows.map((x) => x.id as string);
    if (!rows.includes(imageId)) throw notFound('Photo not found');
    const order = [imageId, ...rows.filter((x) => x !== imageId)];
    for (let i = 0; i < order.length; i++) await c.query(`UPDATE venue_images SET position = $2 WHERE id = $1`, [order[i], i]);
    await syncCover(c, venueId);
  });
  return listImages(venueId);
}

/** Amenities: ticked catalogue ids become their labels; owners may add up to 5 of their own. */
export async function setAmenities(userId: string, role: string, venueId: string, ids: string[], extra: string[]) {
  await ownVenue(pool, userId, role, venueId);
  const unknown = ids.filter((i) => !amenityLabelById.has(i));
  if (unknown.length) throw badRequest('Unknown amenity: ' + unknown[0]);
  const labels = [...new Set(ids)].map((i) => amenityLabelById.get(i)!);
  const custom = [...new Set(extra.map((x) => x.trim()).filter(Boolean))].filter((x) => !labels.some((l) => l.toLowerCase() === x.toLowerCase()));
  if (custom.length > 5) throw badRequest('You can add up to 5 of your own amenities');
  const all = [...labels, ...custom];
  await pool.query(`UPDATE venues SET amenities = $2 WHERE id = $1`, [venueId, all]);
  return all;
}

export interface FaqItem { presetId?: string; answerIndex?: number; question?: string; answer?: string }
/** FAQs: pick a ready-made question and choose an answer (or write your own answer), or write your own question and answer. */
export async function setFaqs(userId: string, role: string, venueId: string, items: FaqItem[]) {
  await ownVenue(pool, userId, role, venueId);
  if (items.length > MAX_FAQS) throw badRequest(`You can add up to ${MAX_FAQS} questions`);
  const rows: { preset: string | null; q: string; a: string }[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    if (it.presetId) {
      const p = faqPresetById.get(it.presetId);
      if (!p) throw badRequest('Unknown question: ' + it.presetId);
      if (seen.has(p.id)) throw badRequest('Each ready-made question can only be added once');
      seen.add(p.id);
      const a = it.answer?.trim() || (it.answerIndex !== undefined ? p.answers[it.answerIndex] : undefined);
      if (!a) throw badRequest(`Choose or write an answer for: ${p.question}`);
      rows.push({ preset: p.id, q: p.question, a });
    } else {
      const q = it.question?.trim(), a = it.answer?.trim();
      if (!q || q.length < 5 || !a || a.length < 2) throw badRequest('Your own questions need both a question and an answer');
      rows.push({ preset: null, q, a });
    }
  }
  await tx(async (c) => {
    await c.query(`DELETE FROM venue_faqs WHERE venue_id = $1`, [venueId]);
    for (let i = 0; i < rows.length; i++) await c.query(`INSERT INTO venue_faqs (venue_id, preset_id, question, answer, position) VALUES ($1,$2,$3,$4,$5)`, [venueId, rows[i].preset, rows[i].q.slice(0, 150), rows[i].a.slice(0, 400), i]);
  });
  return listFaqs(venueId);
}

export async function listFaqs(venueId: string) {
  const r = await pool.query(`SELECT preset_id, question, answer FROM venue_faqs WHERE venue_id = $1 ORDER BY position`, [venueId]);
  return r.rows.map((x) => ({ presetId: x.preset_id as string | null, question: x.question as string, answer: x.answer as string }));
}

const PHOTO_NAME = /^[a-f0-9]{32}\.webp$/;
/** GET /uploads/venues/:file and /uploads/venues/thumb/:file. File names are random and never change, so browsers and Cloudflare may keep them for a year. */
export async function servePhoto(file: string, thumb: boolean, ifNoneMatch: string | undefined) {
  if (!PHOTO_NAME.test(file)) return null;
  const etag = `"${file.slice(0, 32)}${thumb ? '-t' : ''}"`;
  if (ifNoneMatch === etag) return { etag, notModified: true as const };
  const r = await pool.query(`SELECT ${thumb ? 'COALESCE(thumb, data)' : 'data'} AS body FROM venue_images WHERE file = $1 AND data IS NOT NULL`, [file]);
  return r.rows[0] ? { etag, body: r.rows[0].body as Buffer } : null;
}

/**
 * Runs at startup. Fixes photos saved by older versions (file on disk, only the name in the database):
 *  - file still on disk  -> copied into the database, so it can never vanish again
 *  - file already gone   -> the dead row is removed (no more broken image), the cover is recalculated, and the owner is told to re-upload.
 * Also clears any venue cover that points at a photo that no longer exists. Safe to run repeatedly.
 */
export async function rescueLegacyImages() {
  const rows = (await pool.query(`SELECT vi.id, vi.file, vi.venue_id, v.owner_id, v.name FROM venue_images vi JOIN venues v ON v.id = vi.venue_id WHERE vi.data IS NULL`)).rows;
  let imported = 0; const lost = new Map<string, { owner: string; name: string; n: number }>();
  for (const r of rows) {
    try {
      const bytes = await fs.readFile(path.join(VENUE_DIR, path.basename(r.file)));
      const [full, thumb] = await Promise.all([toWebp(bytes, 1600, 82), toWebp(bytes, 480, 74)]);
      await pool.query(`UPDATE venue_images SET data = $2, thumb = $3 WHERE id = $1`, [r.id, full, thumb]);
      imported++;
    } catch {
      await pool.query(`DELETE FROM venue_images WHERE id = $1 AND data IS NULL`, [r.id]);
      const l = lost.get(r.venue_id) ?? { owner: r.owner_id, name: r.name, n: 0 }; l.n++; lost.set(r.venue_id, l);
    }
  }
  for (const [venueId, l] of lost) {
    await tx(async (c) => {
      await syncCover(c, venueId);
      await notify(c, l.owner, 'VENUE_PHOTO_LOST', 'Please add your photos again',
        `${l.n} photo${l.n > 1 ? 's' : ''} of ${l.name} could not be recovered after a server update. Upload them again from My venues. They are now stored safely and will not disappear.`, { venueId });
    });
  }
  // A cover that points at nothing would show a broken image on the venue card.
  const fixed = await pool.query(`UPDATE venues v SET image_url = (SELECT '/uploads/venues/' || vi.file FROM venue_images vi WHERE vi.venue_id = v.id AND vi.data IS NOT NULL ORDER BY vi.position, vi.created_at LIMIT 1)
    WHERE v.image_url LIKE '/uploads/venues/%' AND NOT EXISTS (SELECT 1 FROM venue_images vi WHERE vi.data IS NOT NULL AND v.image_url = '/uploads/venues/' || vi.file)`);
  if (imported || lost.size || fixed.rowCount) logger.info({ imported, venuesWithLostPhotos: lost.size, coversFixed: fixed.rowCount }, 'photo rescue finished');
  return { imported, lostVenues: lost.size, coversFixed: fixed.rowCount ?? 0 };
}
