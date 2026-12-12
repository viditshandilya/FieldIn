import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { badRequest } from '../utils/errors.js';
import * as L from '../services/leagueService.js';
import * as v from '../validators/marketplace.js';

// Seasonal leagues: register a team, organiser starts it (fixtures are made), enters results, table updates.
const r = Router();
const q = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
const me = (req: any) => req.auth!.userId as string;
const role = (req: any) => req.auth!.role as string;
const uuid = (x: string) => { if (!/^[0-9a-f-]{36}$/i.test(x)) throw badRequest('Invalid id'); return x; };

r.get('/leagues', optionalAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ leagues: await L.listLeagues({ sport: q(req.query.sport), city: q(req.query.city) }, req.auth?.userId) }); }));
r.get('/leagues/:id', optionalAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ league: await L.getLeague(uuid(req.params.id), req.auth?.userId) }); }));
r.post('/leagues', requireAuth, validateBody(v.leagueSchema), h(async (req, res) => { res.status(201).json({ league: await L.createLeague(me(req), req.body) }); }));
r.post('/leagues/:id/register', requireAuth, validateBody(v.teamSchema), h(async (req, res) => { res.json({ league: await L.registerTeam(me(req), uuid(req.params.id), req.body.teamName) }); }));
r.delete('/leagues/:id/register', requireAuth, h(async (req, res) => { res.json({ league: await L.withdrawTeam(me(req), uuid(req.params.id)) }); }));
r.post('/leagues/:id/start', requireAuth, h(async (req, res) => { res.json({ league: await L.startLeague(me(req), role(req), uuid(req.params.id)) }); }));
r.post('/leagues/:id/matches/:mid/result', requireAuth, validateBody(v.leagueResultSchema), h(async (req, res) => { res.json({ league: await L.recordResult(me(req), role(req), uuid(req.params.id), uuid(req.params.mid), req.body.homeScore, req.body.awayScore) }); }));
r.post('/leagues/:id/cancel', requireAuth, h(async (req, res) => { res.json({ league: await L.cancelLeague(me(req), role(req), uuid(req.params.id)) }); }));

export default r;
