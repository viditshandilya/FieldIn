import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError, tooMany } from '../utils/errors.js';
import { getSmsProvider } from '../providers/sms.js';

const r = Router();
const contact = z.object({ name: z.string().trim().min(2).max(60), mobile: z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10 digit mobile number') });
const spot = z.object({ lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() });

r.get('/sos/contact', requireAuth, asyncHandler(async (req, res) => {
  const q = await pool.query('SELECT name, mobile FROM emergency_contacts WHERE user_id = $1', [req.auth!.userId]);
  res.json({ contact: q.rows[0] ?? null });
}));
r.put('/sos/contact', requireAuth, validateBody(contact), asyncHandler(async (req, res) => {
  await pool.query(
    `INSERT INTO emergency_contacts (user_id, name, mobile) VALUES ($1,$2,$3)
     ON CONFLICT (user_id) DO UPDATE SET name = $2, mobile = $3`, [req.auth!.userId, req.body.name, req.body.mobile]);
  res.json({ ok: true });
}));
r.post('/sos/alert', requireAuth, validateBody(spot), asyncHandler(async (req, res) => {
  const id = req.auth!.userId;
  const q = await pool.query(
    `SELECT e.mobile, u.full_name,
       (SELECT COUNT(*)::int FROM sos_alerts a WHERE a.user_id = $1 AND a.created_at > now() - interval '10 minutes') AS recent
     FROM emergency_contacts e JOIN users u ON u.id = e.user_id WHERE e.user_id = $1`, [id]);
  const row = q.rows[0];
  if (!row) throw new AppError(400, 'NO_CONTACT', 'Save an emergency contact first. In danger, call 112 now.');
  if (row.recent >= 3) throw tooMany('Alert limit reached. Call 112 now.', 'SOS_LIMIT');
  const { lat, lng } = req.body;
  const where = lat !== undefined && lng !== undefined ? ` Location: https://maps.google.com/?q=${lat},${lng}` : '';
  await getSmsProvider().send(`+91${row.mobile}`, `SOS from ${row.full_name} via FieldIn. Please call them now.${where}`);
  await pool.query('INSERT INTO sos_alerts (user_id) VALUES ($1)', [id]);
  res.json({ ok: true });
}));
export default r;
