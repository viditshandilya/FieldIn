import { rewardOwnerReferral } from './rewardsService.js';
import { pool, tx } from '../config/db.js';
import { badRequest, conflict, forbidden, notFound, tooMany } from '../utils/errors.js';
import { invalidateAuthCache } from '../middleware/auth.js';
import { istDate, istInstant, isValidDate } from '../utils/time.js';
import { hourPrice, flashApplies } from '../domain/money.js';
import { listImages, listFaqs } from './mediaService.js';
import { requireVerifiedEmail } from './emailVerificationService.js';
import { notify } from './notify.js';
import { ttlCache } from '../utils/cache.js';

const venuesCache = ttlCache<any[]>(15_000, 500);
const proofCache = ttlCache<any>(60_000, 1000);

const venueSelect = `
  SELECT v.id, v.owner_id, v.name, v.description, v.city, v.area, v.address, v.price_paise,
         v.open_hour, v.close_hour, v.amenities, v.image_url, v.status, v.rejection_reason, v.created_at, v.upi_id,
         v.is_outdoor, v.turf_quality, v.live_cam_url, v.lat, v.lng,
         COALESCE((SELECT array_agg(s.slug ORDER BY s.name) FROM venue_sports vs JOIN sports s ON s.id = vs.sport_id
                   WHERE vs.venue_id = v.id), '{}') AS sports
  FROM venues v`;

export const mapVenue = (x: any) => ({
  id: x.id, ownerId: x.owner_id, name: x.name, description: x.description, city: x.city, area: x.area,
  address: x.address, pricePerHourPaise: x.price_paise, openHour: x.open_hour, closeHour: x.close_hour,
  amenities: x.amenities, imageUrl: x.image_url, status: x.status, rejectionReason: x.rejection_reason,
  sports: x.sports as string[], createdAt: x.created_at, advanceAvailable: !!x.upi_id, // the UPI ID itself stays private until a booking needs it
  isOutdoor: x.is_outdoor, turfQuality: x.turf_quality ?? null, liveCam: !!x.live_cam_url, // the camera link itself is only given to logged-in players
  lat: x.lat === null || x.lat === undefined ? null : Number(x.lat), lng: x.lng === null || x.lng === undefined ? null : Number(x.lng),
  ...(x.booked_hours !== undefined ? {
    occupancyPct: Math.min(100, Math.round((Number(x.booked_hours) / (x.close_hour - x.open_hour)) * 100)),
  } : {}),
});

export interface VenueFilter { sport?: string; city?: string; area?: string; q?: string; date?: string; maxPrice?: number }

export function listVenues(f: VenueFilter) {
  // Public browse page: identical for everyone with the same filters, so compute once per 15s.
  return venuesCache(JSON.stringify(f), () => listVenuesQuery(f));
}
async function listVenuesQuery(f: VenueFilter) {
  const date = f.date && isValidDate(f.date) ? f.date : istDate();
  const dayStart = istInstant(date, 0), dayEnd = new Date(dayStart.getTime() + 86400_000);
  const where = [`v.status = 'APPROVED'`]; const vals: unknown[] = [dayStart, dayEnd];
  const add = (sql: string, v: unknown) => { vals.push(v); where.push(sql.replaceAll('?', `$${vals.length}`)); };
  if (f.sport) add(`EXISTS (SELECT 1 FROM venue_sports vs JOIN sports s ON s.id = vs.sport_id WHERE vs.venue_id = v.id AND s.slug = ?)`, f.sport.toLowerCase());
  if (f.city) add(`lower(v.city) = lower(?)`, f.city);
  if (f.area) add(`lower(v.area) = lower(?)`, f.area);
  if (f.maxPrice) add(`v.price_paise <= ?`, f.maxPrice);
  if (f.q) add(`(v.name ILIKE ? OR v.area ILIKE ?)`, `%${f.q.replace(/[%_]/g, '')}%`);
  const r = await pool.query(
    `SELECT t.*, COALESCE((
        SELECT SUM(EXTRACT(EPOCH FROM (LEAST(b.ends_at, $2) - GREATEST(b.starts_at, $1))) / 3600)
        FROM bookings b WHERE b.venue_id = t.id AND b.status IN ('PENDING_PAYMENT','CONFIRMED','COMPLETED','BLOCKED')
          AND NOT (b.status = 'PENDING_PAYMENT' AND b.expires_at < now())
          AND b.starts_at < $2 AND b.ends_at > $1), 0) AS booked_hours
     FROM (${venueSelect} WHERE ${where.join(' AND ')}) t ORDER BY t.name LIMIT 100`, vals);
  return r.rows.map(mapVenue);
}

export async function getVenue(id: string, viewer?: { userId: string; role: string }) {
  const r = await pool.query(`${venueSelect} WHERE v.id = $1`, [id]);
  const x = r.rows[0];
  if (!x) throw notFound('Venue not found');
  if (x.status !== 'APPROVED' && !(viewer && (viewer.role === 'ADMIN' || viewer.userId === x.owner_id))) throw notFound('Venue not found');
  const own = viewer && (viewer.role === 'ADMIN' || viewer.userId === x.owner_id);
  return { ...mapVenue(x), ...(own ? { upiId: x.upi_id } : {}), images: await listImages(id), faqs: await listFaqs(id) };
}

/** Hour-by-hour availability for a venue on a given IST date. */
export async function getSlots(venueId: string, date: string) {
  if (!isValidDate(date)) throw badRequest('date must be YYYY-MM-DD');
  const v = await pool.query(`SELECT open_hour, close_hour, price_paise, status, women_hours FROM venues WHERE id = $1`, [venueId]);
  const venue = v.rows[0];
  if (!venue || venue.status !== 'APPROVED') throw notFound('Venue not found');
  const from = istInstant(date, venue.open_hour), to = istInstant(date, venue.close_hour);
  const b = await pool.query(
    `SELECT starts_at, ends_at FROM bookings
     WHERE venue_id = $1 AND status IN ('PENDING_PAYMENT','CONFIRMED','COMPLETED','BLOCKED')
       AND NOT (status = 'PENDING_PAYMENT' AND expires_at < now())
       AND starts_at < $3 AND ends_at > $2`, [venueId, from, to]);
  const now = Date.now();
  const slots = [];
  for (let h = venue.open_hour; h < venue.close_hour; h++) {
    const s = istInstant(date, h), e = new Date(s.getTime() + 3600_000);
    const taken = b.rows.some((x) => x.starts_at < e && x.ends_at > s);
    const hp = hourPrice(venue.price_paise, date, h, flashApplies(s.getTime(), now));
    slots.push({ hour: h, startsAt: s.toISOString(), endsAt: e.toISOString(), pricePaise: hp.pricePaise, offPeak: hp.offPeak, flash: hp.flash, womenOnly: venue.women_hours.includes(h), available: !taken && s.getTime() > now });
  }
  return { date, venueId, slots };
}

export interface VenueInput {
  name: string; description?: string; city: string; area: string; address: string; pricePerHourPaise: number;
  openHour: number; closeHour: number; amenities: string[]; imageUrl?: string | null; sports: string[];
}

async function setVenueSports(c: any, venueId: string, slugs: string[]) {
  const unique = [...new Set(slugs)];
  const r = await c.query(`SELECT id, slug FROM sports WHERE slug = ANY($1) AND is_active`, [unique]);
  if (r.rowCount !== unique.length) throw badRequest('One or more sports are not supported');
  await c.query(`DELETE FROM venue_sports WHERE venue_id = $1`, [venueId]);
  await c.query(`INSERT INTO venue_sports (venue_id, sport_id) SELECT $1, UNNEST($2::smallint[])`, [venueId, r.rows.map((x: any) => x.id)]);
}

/** Self-listing: any signed-in user can submit; it stays PENDING until an admin approves it. */
export const MAX_PENDING_VENUES = 5;
export async function submitVenue(ownerId: string, role: string, i: VenueInput) {
  await requireVerifiedEmail(ownerId);
  const id = await tx(async (c) => {
    await c.query(`SELECT 1 FROM users WHERE id = $1 FOR UPDATE`, [ownerId]); // serialise parallel submissions from one account
    const pending = (await c.query(`SELECT COUNT(*)::int AS n FROM venues WHERE owner_id = $1 AND status = 'PENDING'`, [ownerId])).rows[0].n;
    if (pending >= MAX_PENDING_VENUES) throw tooMany(`You already have ${MAX_PENDING_VENUES} venues waiting for review. We will review those first.`);
    const r = await c.query(
      `INSERT INTO venues (owner_id, name, description, city, area, address, price_paise, open_hour, close_hour, amenities, image_url)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [ownerId, i.name, i.description ?? '', i.city, i.area, i.address, i.pricePerHourPaise, i.openHour, i.closeHour, i.amenities, i.imageUrl ?? null]);
    await setVenueSports(c, r.rows[0].id, i.sports);
    if (role === 'PLAYER') await c.query(`UPDATE users SET role = 'VENUE_OWNER' WHERE id = $1`, [ownerId]);
    // Tell every admin, so a new owner never waits in silence for a review nobody knows about.
    const admins = await c.query(`SELECT id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'`);
    for (const a of admins.rows) await notify(c, a.id, 'ADMIN_VENUE_PENDING', 'New venue to review', `${i.name} (${i.area}, ${i.city}) is waiting for approval.`, { venueId: r.rows[0].id });
    return r.rows[0].id as string;
  });
  invalidateAuthCache(ownerId); // their role may have just changed to VENUE_OWNER
  return getVenue(id, { userId: ownerId, role });
}

export async function ownerVenues(ownerId: string) {
  const r = await pool.query(`${venueSelect} WHERE v.owner_id = $1 ORDER BY v.created_at DESC`, [ownerId]);
  return r.rows.map((x) => ({ ...mapVenue(x), upiId: x.upi_id }));
}

/** The owner's UPI ID (or null to switch half-payment off). Players pay the advance straight to it. */
export async function setUpi(ownerId: string, role: string, venueId: string, upiId: string | null) {
  const v = (await pool.query(`SELECT owner_id FROM venues WHERE id = $1`, [venueId])).rows[0];
  if (!v) throw notFound('Venue not found');
  if (v.owner_id !== ownerId && role !== 'ADMIN') throw forbidden();
  await pool.query(`UPDATE venues SET upi_id = $2 WHERE id = $1`, [venueId, upiId]);
  return { upiId, advanceAvailable: !!upiId };
}

export async function setLiveInfo(ownerId: string, role: string, venueId: string, i: { liveCamUrl?: string | null; isOutdoor?: boolean; turfQuality?: number | null; lat?: number | null; lng?: number | null }) {
  const v = (await pool.query(`SELECT owner_id FROM venues WHERE id = $1`, [venueId])).rows[0];
  if (!v) throw notFound('Venue not found');
  if (v.owner_id !== ownerId && role !== 'ADMIN') throw forbidden('You can only change your own venue');
  const sets: string[] = []; const vals: unknown[] = [venueId];
  const put = (col: string, val: unknown) => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
  if (i.liveCamUrl !== undefined) put('live_cam_url', i.liveCamUrl);
  if (i.isOutdoor !== undefined) put('is_outdoor', i.isOutdoor);
  if (i.turfQuality !== undefined) put('turf_quality', i.turfQuality);
  if (i.lat !== undefined) put('lat', i.lat);
  if (i.lng !== undefined) put('lng', i.lng);
  if (!sets.length) throw badRequest('Nothing to change');
  await pool.query(`UPDATE venues SET ${sets.join(', ')} WHERE id = $1`, vals);
  return { ok: true };
}

/** The camera link is shown only to logged-in players of an approved venue, so a bot cannot harvest every camera. */
export async function liveCamUrl(venueId: string) {
  const v = (await pool.query(`SELECT live_cam_url, status FROM venues WHERE id = $1`, [venueId])).rows[0];
  if (!v || v.status !== 'APPROVED' || !v.live_cam_url) throw notFound('This venue has no live camera');
  return { url: v.live_cam_url as string };
}

/** Owner edits price, hours, name, address or description. New prices apply to new bookings only; hours cannot cut off a booking that already exists. */
export async function updateVenue(ownerId: string, role: string, venueId: string, i: { name?: string; description?: string; address?: string; pricePerHourPaise?: number; openHour?: number; closeHour?: number }) {
  await tx(async (c) => {
    const v = (await c.query(`SELECT owner_id, open_hour, close_hour FROM venues WHERE id = $1 FOR UPDATE`, [venueId])).rows[0];
    if (!v) throw notFound('Venue not found');
    if (v.owner_id !== ownerId && role !== 'ADMIN') throw forbidden('You can only change your own venue');
    const open = i.openHour ?? v.open_hour, close = i.closeHour ?? v.close_hour;
    if (close <= open) throw badRequest('Closing time must be after opening time');
    if (open > v.open_hour || close < v.close_hour) {
      const clash = await c.query(
        `SELECT 1 FROM bookings WHERE venue_id = $1 AND status IN ('CONFIRMED','PENDING_PAYMENT','BLOCKED') AND ends_at > now()
           AND (EXTRACT(EPOCH FROM (starts_at AT TIME ZONE 'Asia/Kolkata' - date_trunc('day', starts_at AT TIME ZONE 'Asia/Kolkata'))) / 3600 < $2
             OR EXTRACT(EPOCH FROM (ends_at AT TIME ZONE 'Asia/Kolkata' - date_trunc('day', starts_at AT TIME ZONE 'Asia/Kolkata'))) / 3600 > $3) LIMIT 1`, [venueId, open, close]);
      if (clash.rowCount) throw conflict('You already have a booking outside those hours. Cancel or finish it first.', 'HOURS_CLASH');
    }
    const sets: string[] = []; const vals: unknown[] = [venueId];
    const put = (col: string, val: unknown) => { vals.push(val); sets.push(`${col} = $${vals.length}`); };
    if (i.name !== undefined) put('name', i.name);
    if (i.description !== undefined) put('description', i.description);
    if (i.address !== undefined) put('address', i.address);
    if (i.pricePerHourPaise !== undefined) put('price_paise', i.pricePerHourPaise);
    if (i.openHour !== undefined) put('open_hour', i.openHour);
    if (i.closeHour !== undefined) put('close_hour', i.closeHour);
    await c.query(`UPDATE venues SET ${sets.join(', ')} WHERE id = $1`, vals);
  });
  return getVenue(venueId, { userId: ownerId, role });
}

export async function ownerBookings(ownerId: string, venueId: string) {
  const v = await pool.query(`SELECT owner_id FROM venues WHERE id = $1`, [venueId]);
  if (!v.rows[0]) throw notFound('Venue not found');
  if (v.rows[0].owner_id !== ownerId) throw forbidden();
  const r = await pool.query(
    `SELECT b.id, b.starts_at, b.ends_at, b.status, b.total_paise, b.payment_option, b.due_at_venue_paise, b.advance_utr, b.advance_claimed_at, b.note, b.created_at,
            (SELECT s.amount_paise FROM booking_shares s WHERE s.booking_id = b.id AND s.seq = 1) AS advance_paise,
            u.full_name AS host_name, u.mobile AS host_mobile
     FROM bookings b JOIN users u ON u.id = b.host_id
     WHERE b.venue_id = $1 AND b.starts_at >= now() - interval '1 day' AND b.status <> 'EXPIRED' AND b.status <> 'CANCELLED'
     ORDER BY b.starts_at LIMIT 1000`, [venueId]);
  return r.rows.map((x) => ({ id: x.id, startsAt: x.starts_at, endsAt: x.ends_at, status: x.status,
    totalPaise: x.total_paise, createdAt: x.created_at, note: x.status === 'BLOCKED' ? x.note : null, hostName: x.host_name, hostMobile: x.host_mobile,
    paymentOption: x.payment_option, ...(x.payment_option === 'ADVANCE' ? { advancePaise: x.advance_paise, dueAtVenuePaise: x.due_at_venue_paise, utr: x.advance_utr, claimed: !!x.advance_claimed_at } : {}) }));
}

/** Owner blocks a window (maintenance / private use). Uses the same exclusion constraint as bookings. */
export async function blockSlot(ownerId: string, venueId: string, date: string, startHour: number, hours: number, note?: string) {
  const v = await pool.query(`SELECT owner_id, status, open_hour, close_hour FROM venues WHERE id = $1`, [venueId]);
  const venue = v.rows[0];
  if (!venue) throw notFound('Venue not found');
  if (venue.owner_id !== ownerId) throw forbidden();
  if (!isValidDate(date)) throw badRequest('date must be YYYY-MM-DD');
  if (startHour < venue.open_hour || startHour + hours > venue.close_hour) throw badRequest('Outside opening hours');
  const s = istInstant(date, startHour), e = new Date(s.getTime() + hours * 3600_000);
  if (e.getTime() <= Date.now()) throw badRequest('That time has already passed');
  try {
    const r = await pool.query(
      `INSERT INTO bookings (venue_id, host_id, starts_at, ends_at, status, base_paise, total_paise, note)
       VALUES ($1,$2,$3,$4,'BLOCKED',0,0,$5) RETURNING id`, [venueId, ownerId, s, e, note ?? 'Blocked by owner']);
    return { id: r.rows[0].id, startsAt: s.toISOString(), endsAt: e.toISOString() };
  } catch (err: any) {
    if (err.code === '23P01') throw conflict('That time already has a booking', 'SLOT_TAKEN');
    throw err;
  }
}

export async function unblock(ownerId: string, bookingId: string) {
  const r = await pool.query(
    `UPDATE bookings b SET status = 'CANCELLED', cancelled_at = now()
     FROM venues v WHERE b.id = $1 AND b.venue_id = v.id AND v.owner_id = $2 AND b.status = 'BLOCKED' RETURNING b.id`, [bookingId, ownerId]);
  if (!r.rowCount) throw notFound('Block not found');
}

export function areaSocialProof(city: string, area: string, sport?: string) {
  return proofCache(`${city}|${area}|${sport ?? ''}`.toLowerCase(), () => areaSocialProofQuery(city, area, sport));
}
async function areaSocialProofQuery(city: string, area: string, sport?: string) {
  const r = await pool.query(
    `SELECT COUNT(DISTINCT p.user_id)::int AS n FROM profiles p
     ${sport ? 'JOIN profile_sports ps ON ps.user_id = p.user_id JOIN sports s ON s.id = ps.sport_id AND s.slug = $3' : ''}
     WHERE lower(p.city) = lower($1) AND lower(p.area) = lower($2)`, sport ? [city, area, sport] : [city, area]);
  return { city, area, players: r.rows[0].n };
}

// ---- admin ----
export async function adminListVenues(status?: string) {
  const r = await pool.query(`${venueSelect} ${status ? 'WHERE v.status = $1' : ''} ORDER BY v.created_at DESC LIMIT 200`, status ? [status] : []);
  return r.rows.map(mapVenue);
}
export async function adminDecideVenue(adminId: string, venueId: string, approve: boolean, reason?: string) {
  await tx(async (c) => {
    const r = await c.query(
      `UPDATE venues SET status = $2, rejection_reason = $3 WHERE id = $1 AND status = 'PENDING' RETURNING owner_id, name`,
      [venueId, approve ? 'APPROVED' : 'REJECTED', approve ? null : (reason ?? 'Not approved')]);
    if (!r.rowCount) throw conflict('Venue is not pending review', 'NOT_PENDING');
    await c.query(`INSERT INTO admin_actions (admin_id, action, target_type, target_id, details) VALUES ($1,$2,'venue',$3,$4)`,
      [adminId, approve ? 'VENUE_APPROVED' : 'VENUE_REJECTED', venueId, JSON.stringify({ reason: reason ?? null })]);
    await c.query(`INSERT INTO notifications (user_id, type, title, body, data) VALUES ($1,'VENUE_REVIEW',$2,$3,$4)`,
      [r.rows[0].owner_id, approve ? 'Your venue is live' : 'Your venue was not approved',
       approve ? `${r.rows[0].name} is now bookable on FieldIn.` : (reason ?? 'Not approved'), JSON.stringify({ venueId })]);
  if (approve) await rewardOwnerReferral(c, r.rows[0].owner_id);
  });
}
