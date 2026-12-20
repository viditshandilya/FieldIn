import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound } from '../utils/errors.js';

const r = Router();
// Owner (or admin) sets which hours of the day are women-only at their venue. An empty list clears them.
r.put('/owner/venues/:id/women-hours', requireAuth, requireRole('VENUE_OWNER', 'ADMIN'),
  validateBody(z.object({ hours: z.array(z.number().int().min(0).max(23)).max(24) })),
  asyncHandler(async (req, res) => {
    const hours = [...new Set<number>(req.body.hours)].sort((a, b) => a - b);
    const q = await pool.query(
      `UPDATE venues SET women_hours = $3 WHERE id::text = $1 AND (owner_id = $2 OR $4) RETURNING id`,
      [req.params.id, req.auth!.userId, hours, req.auth!.role === 'ADMIN']);
    if (!q.rowCount) throw notFound('Venue not found');
    res.json({ hours });
  }));
export default r;
