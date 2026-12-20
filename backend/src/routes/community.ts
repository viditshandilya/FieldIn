import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { badRequest } from '../utils/errors.js';
import { requireVerifiedEmail } from '../services/emailVerificationService.js';
import * as V from '../services/venueService.js';
import * as W from '../services/weatherService.js';
import * as K from '../services/pickupService.js';
import * as v from '../validators/marketplace.js';

// Weather, Live Cam, open pickup games, skill ratings.
const r = Router();
const q = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
const num = (x: unknown) => { const s = q(x); if (s === undefined) return undefined; const n = Number(s); return Number.isFinite(n) ? n : NaN; };
const me = (req: any) => req.auth!.userId as string;
const role = (req: any) => req.auth!.role as string;
const ownerOnly = [requireAuth, requireRole('VENUE_OWNER', 'ADMIN')];
const uuidParam = (x: string) => { if (!/^[0-9a-f-]{36}$/i.test(x)) throw badRequest('Invalid id'); return x; };

r.get('/weather', h(async (req, res) => {
  res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
  const lat = num(req.query.lat), lng = num(req.query.lng);
  if ((lat !== undefined && Number.isNaN(lat)) || (lng !== undefined && Number.isNaN(lng))) throw badRequest('Invalid location');
  res.json(await W.weatherFor({ lat, lng, city: q(req.query.city) }));
}));

r.put('/owner/venues/:id/live', ...ownerOnly, validateBody(v.liveInfoSchema), h(async (req, res) => { res.json(await V.setLiveInfo(me(req), role(req), uuidParam(req.params.id), req.body)); }));
r.get('/venues/:id/live-cam', requireAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await V.liveCamUrl(uuidParam(req.params.id))); }));

r.get('/pickup', optionalAuth, h(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ games: await K.listPickup({ sport: q(req.query.sport), city: q(req.query.city), area: q(req.query.area) }, req.auth?.userId) });
}));
r.get('/pickup/:id', optionalAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ game: await K.getPickup(uuidParam(req.params.id), req.auth?.userId) }); }));
r.post('/pickup', requireAuth, validateBody(v.pickupSchema), h(async (req, res) => {
  await requireVerifiedEmail(me(req)); // a confirmed email keeps fake posts out
  res.status(201).json({ game: await K.createPickup(me(req), req.body) });
}));
r.post('/pickup/:id/join', requireAuth, h(async (req, res) => { res.json({ game: await K.joinPickup(me(req), uuidParam(req.params.id)) }); }));
r.delete('/pickup/:id/join', requireAuth, h(async (req, res) => { res.json({ game: await K.leavePickup(me(req), uuidParam(req.params.id)) }); }));
r.post('/pickup/:id/cancel', requireAuth, h(async (req, res) => { res.json({ game: await K.cancelPickup(me(req), uuidParam(req.params.id)) }); }));
r.post('/pickup/:id/balance', requireAuth, h(async (req, res) => { res.json({ game: await K.balancePickup(me(req), uuidParam(req.params.id)) }); }));
r.post('/pickup/:id/result', requireAuth, validateBody(v.pickupResultSchema), h(async (req, res) => { res.json({ game: await K.recordResult(me(req), uuidParam(req.params.id), req.body.result) }); }));

r.get('/ratings/me', requireAuth, h(async (req, res) => { res.json(await K.ratingsFor(me(req))); }));
r.get('/players/:id/ratings', h(async (req, res) => { res.set('Cache-Control', 'public, max-age=30'); res.json(await K.ratingsFor(uuidParam(req.params.id))); }));

export default r;
