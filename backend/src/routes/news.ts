import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const r = Router();
const admin = [requireAuth, requireRole('ADMIN')];
const post = z.object({ title: z.string().trim().min(3).max(140), body: z.string().trim().min(10).max(5000) });

r.get('/news', asyncHandler(async (_req, res) => {
  res.json((await pool.query('SELECT id, title, body, created_at AS "createdAt" FROM news_posts ORDER BY id DESC LIMIT 30')).rows);
}));
r.post('/admin/news', ...admin, validateBody(post), asyncHandler(async (req, res) => {
  res.status(201).json((await pool.query('INSERT INTO news_posts (title, body) VALUES ($1,$2) RETURNING id', [req.body.title, req.body.body])).rows[0]);
}));
r.delete('/admin/news/:id', ...admin, asyncHandler(async (req, res) => {
  await pool.query('DELETE FROM news_posts WHERE id = $1', [Number(req.params.id) || 0]);
  res.json({ ok: true });
}));
// Best XI: highest skill rating per sport, only players with 3+ rated games.
r.get('/best-xi', asyncHandler(async (_req, res) => {
  res.json((await pool.query(`
    SELECT sport, name, rating, games FROM (
      SELECT s.name AS sport, u.full_name AS name, p.rating, p.games,
             row_number() OVER (PARTITION BY p.sport_id ORDER BY p.rating DESC, p.games DESC) AS n
      FROM player_ratings p JOIN users u ON u.id = p.user_id JOIN sports s ON s.id = p.sport_id
      WHERE p.games >= 3) t
    WHERE n <= 11 ORDER BY sport, n`)).rows);
}));
export default r;
