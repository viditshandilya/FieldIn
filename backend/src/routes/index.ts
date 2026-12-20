import { Router } from 'express';
import { z } from 'zod';
import * as c from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { authLimiter, loginAccountLimiter } from '../middleware/rateLimit.js';
import { loginSchema, refreshSchema, registerSchema, updateProfileSchema, strongPassword, languageSchema } from '../validators/auth.js';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import marketplace from './marketplace.js';
import community from './community.js';
import clubs from './clubs.js';
import leagues from './leagues.js';
import insight from './insight.js';
import news from './news.js';
import womenHours from './womenHours.js';
import sos from './sos.js';
import rain from './rain.js';
import ai from './ai.js';
import * as ev from '../services/emailVerificationService.js';
import * as pr from '../services/passwordResetService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { setLanguage } from '../services/userService.js';

const r = Router();

// Liveness: "is the process up?" Never touches the database, so a DB blip does not make a load balancer kill healthy servers.
r.get('/live', (_req, res) => { res.set('Cache-Control', 'no-store').json({ status: 'ok' }); });
// Readiness: "can it serve real traffic?" (includes the database).
r.get('/health', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', db: 'up' }); }
  catch { res.status(503).json({ status: 'degraded', db: 'down' }); }
});
// Which build is live? Render fills RENDER_GIT_COMMIT with the commit it deployed. Open /api/version after a push: if the commit
// does not match the one on GitHub, the new deploy has not gone live (build failed, auto-deploy off, or wrong branch).
const STARTED_AT = new Date().toISOString();
r.get('/version', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({
    commit: (process.env.RENDER_GIT_COMMIT || 'unknown').slice(0, 7),
    branch: process.env.RENDER_GIT_BRANCH || 'unknown',
    startedAt: STARTED_AT,
  });
});
// Public, non-secret settings the web app needs (lets it warn visitors while payments are still simulated).
r.get('/config', (_req, res) => { res.set('Cache-Control', 'public, max-age=60').json({ paymentsSimulated: env.PAYMENT_PROVIDER === 'mock', googleClientId: env.GOOGLE_CLIENT_ID }); });

r.post('/auth/register', authLimiter, validateBody(registerSchema), c.register);
r.post('/auth/google', authLimiter, c.google);
r.post('/auth/login', authLimiter, validateBody(loginSchema), loginAccountLimiter, c.login);
r.post('/auth/email/send-verification', requireAuth, authLimiter, asyncHandler(async (req, res) => { res.json(await ev.sendVerificationEmail(req.auth!.userId)); }));
r.post('/auth/email/verify', authLimiter, validateBody(z.object({ token: z.string().min(20).max(100) })), asyncHandler(async (req, res) => { res.json(await ev.verifyEmailToken(req.body.token)); }));
r.post('/auth/forgot-password', authLimiter, validateBody(z.object({ email: z.string().trim().toLowerCase().email().max(254) })), asyncHandler(async (req, res) => {
  await pr.requestPasswordReset(req.body.email);
  res.json({ ok: true, message: 'If that email has a FieldIn account, we have sent a link to reset the password.' }); // identical for known and unknown emails
}));
r.post('/auth/reset-password', authLimiter, validateBody(z.object({ token: z.string().min(20).max(100), newPassword: strongPassword })), asyncHandler(async (req, res) => { await pr.resetPassword(req.body.token, req.body.newPassword); res.json({ ok: true }); }));
r.post('/auth/refresh', authLimiter, validateBody(refreshSchema), c.refresh);
r.post('/auth/logout', validateBody(refreshSchema), c.logout);
r.post('/auth/change-password', requireAuth, validateBody(z.object({
  currentPassword: z.string().min(1).max(72), newPassword: strongPassword,
})), c.changePassword);

r.get('/users/me', requireAuth, c.me);
r.patch('/users/me', requireAuth, validateBody(updateProfileSchema), c.updateMe);
r.put('/users/me', requireAuth, validateBody(updateProfileSchema), c.updateMe);
r.put('/users/me/language', requireAuth, validateBody(languageSchema), asyncHandler(async (req, res) => { res.json(await setLanguage(req.auth!.userId, req.body.language)); }));

r.get('/sports', (_req, res, next) => { res.set('Cache-Control', 'public, max-age=60'); next(); }, c.sports); // the sport list almost never changes
r.use(marketplace);
r.use(community);
r.use(clubs);
r.use(leagues);
r.use(insight);
r.use(news);
r.use(womenHours);
r.use(sos);
r.use(rain);
r.use(ai);

export default r;
