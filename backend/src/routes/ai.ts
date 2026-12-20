import { Router } from 'express';
import { z } from 'zod';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { aiConfigured } from '../providers/ai.js';
import { AppError } from '../utils/errors.js';
import * as A from '../services/aiService.js';
import { ownerInsights } from '../services/aiInsightsService.js';

const r = Router();
const text = (n: number) => z.string().trim().min(1).max(n);

// Public: lets the web app decide whether to show the assistant.
r.get('/ai/status', (_req, res) => { res.set('Cache-Control', 'public, max-age=60').json({ enabled: true, model: aiConfigured() }); });

const chatSchema = z.object({ messages: z.array(z.object({ role: z.enum(['user', 'assistant']), content: text(600) })).min(1).max(12) })
  .refine((b) => b.messages[b.messages.length - 1].role === 'user', { message: 'The last message must be from the user' });

r.post('/ai/chat', optionalAuth, aiLimiter, validateBody(chatSchema), h(async (req, res) => {
  const msgs = (req.body as z.infer<typeof chatSchema>).messages;
  try { res.json(await A.chat(msgs, req.auth?.userId)); }
  catch (e) {
    // Model down, capped or slow: fall back to plain search so the person still gets an answer.
    if (e instanceof AppError && ['AI_BUSY', 'AI_FAILED', 'AI_OFF'].includes(e.code)) { res.json(await A.basicChat(msgs[msgs.length - 1].content, req.auth?.userId)); return; }
    throw e;
  }
}));

// Owners: draft the venue description from facts they already entered.
r.post('/ai/venue-copy', requireAuth, requireRole('VENUE_OWNER', 'ADMIN'), aiLimiter, validateBody(z.object({
  name: text(80), area: text(60), sports: z.array(text(30)).min(1).max(9), amenities: z.array(text(40)).max(20).default([]), notes: z.string().trim().max(300).optional(),
})), h(async (req, res) => { res.json(await A.venueCopy(req.body)); }));

// Captains: draft the squad request message.
r.post('/ai/squad-post', requireAuth, aiLimiter, validateBody(z.object({
  sport: text(30), area: text(60), when: z.string().trim().max(60).optional(), positions: z.array(text(30)).min(1).max(12), level: z.string().trim().max(30).optional(), notes: z.string().trim().max(200).optional(), kind: z.enum(['title', 'message']).default('message'),
})), h(async (req, res) => { res.json(await A.squadPost(req.body)); }));

// Anyone: the best slot on each of the next 7 days and the best days to play. Read-only; logged-in players get their favourite sport.
r.post('/ai/plan-week', optionalAuth, aiLimiter, validateBody(z.object({
  text: z.string().trim().max(300).optional(), sport: z.string().trim().max(30).optional(), place: z.string().trim().max(60).optional(),
  budgetRupees: z.number().int().min(100).max(100000).optional(), players: z.number().int().min(1).max(30).optional(),
  from: z.number().int().min(0).max(23).optional(), to: z.number().int().min(1).max(24).optional(), sessions: z.number().int().min(1).max(5).optional(),
})), h(async (req, res) => { res.json(await A.planWeek(req.body, req.auth?.userId)); }));

// Owners: demand heat map, quiet and full hours and what to do about them. ?narrate=1 adds a short written briefing.
r.get('/ai/owner-insights/:venueId', requireAuth, requireRole('VENUE_OWNER', 'ADMIN'), aiLimiter, h(async (req, res) => {
  const ins = await ownerInsights(req.auth!.userId, req.auth!.role, String(req.params.venueId));
  const brief = req.query.narrate === '1' ? await A.narrateInsights(ins, ins.venue.name) : undefined;
  res.json({ ...ins, ...(brief ? { briefing: brief.text, briefingSource: brief.source } : {}) });
}));

export default r;
