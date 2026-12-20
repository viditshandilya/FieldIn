import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { badRequest } from '../utils/errors.js';
import * as C from '../services/clubService.js';
import * as v from '../validators/marketplace.js';

// Clubs and societies: standing groups people can browse, join and leave.
const r = Router();
const q = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
const me = (req: any) => req.auth!.userId as string;
const uuid = (x: string) => { if (!/^[0-9a-f-]{36}$/i.test(x)) throw badRequest('Invalid id'); return x; };

r.get('/clubs', optionalAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ clubs: await C.listClubs({ sport: q(req.query.sport), city: q(req.query.city), kind: q(req.query.kind), q: q(req.query.q) }, req.auth?.userId) }); }));
r.get('/clubs/:id', optionalAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ club: await C.getClub(uuid(req.params.id), req.auth?.userId) }); }));
r.post('/clubs', requireAuth, validateBody(v.clubSchema), h(async (req, res) => { res.status(201).json({ club: await C.createClub(me(req), req.body) }); }));
r.post('/clubs/:id/join', requireAuth, h(async (req, res) => { res.json({ club: await C.joinClub(me(req), uuid(req.params.id)) }); }));
r.delete('/clubs/:id/join', requireAuth, h(async (req, res) => { res.json({ club: await C.leaveClub(me(req), uuid(req.params.id)) }); }));
r.post('/clubs/:id/close', requireAuth, h(async (req, res) => { res.json(await C.closeClub(me(req), (req as any).auth.role, uuid(req.params.id))); }));

export default r;
