import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError, notFound, forbidden } from '../utils/errors.js';
import { weatherAt } from '../services/weatherService.js';
import { cancelBooking } from '../services/bookingService.js';

const r = Router();
// Host of a game starting within 3 hours at an outdoor venue, with heavy rain forecast, gets everything back as credit.
r.post('/bookings/:id/rain-cancel', requireAuth, asyncHandler(async (req, res) => {
  const b = (await pool.query(
    `SELECT b.host_id, b.starts_at, v.is_outdoor, v.lat, v.lng FROM bookings b JOIN venues v ON v.id = b.venue_id WHERE b.id::text = $1`, [req.params.id])).rows[0];
  if (!b) throw notFound('Booking not found');
  if (b.host_id !== req.auth!.userId) throw forbidden('Only the host can cancel');
  const no = (msg: string) => new AppError(409, 'RAIN_NOT_ELIGIBLE', msg);
  if (!b.is_outdoor) throw no('This venue is indoor');
  if (new Date(b.starts_at).getTime() - Date.now() > 3 * 3600_000) throw no('Rain cancel opens 3 hours before the game');
  if (b.lat == null || b.lng == null) throw no('This venue has no map location, so the weather cannot be checked');
  const w = await weatherAt(Number(b.lat), Number(b.lng));
  if (!w.available || (w.rainChancePct ?? 0) < 70) throw no('Heavy rain is not forecast right now');
  res.json({ booking: await cancelBooking(req.auth!.userId, req.auth!.role, req.params.id, 'CREDIT', true) });
}));
export default r;
