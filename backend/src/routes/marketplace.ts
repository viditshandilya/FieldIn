import express, { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { heavyLimiter, rvmLimiter } from '../middleware/rateLimit.js';
import { badRequest } from '../utils/errors.js';
import { getUserById } from '../services/userService.js';
import * as V from '../services/venueService.js';
import * as B from '../services/bookingService.js';
import * as S from '../services/socialService.js';
import * as P from '../services/profileService.js';
import * as R from '../services/rewardsService.js';
import * as Z from '../services/puzzleService.js';
import * as ST from '../services/streakService.js';
import * as RV from '../services/rvmService.js';
import * as A from '../services/adminService.js';
import * as E from '../services/engagementService.js';
import * as T from '../services/tournamentService.js';
import * as M from '../services/mediaService.js';
import * as C from '../services/chatService.js';
import * as I from '../services/i18nService.js';
import { AMENITIES, FAQ_PRESETS } from '../domain/catalogue.js';
import { buildResumePdf } from '../services/resumePdf.js';
import * as v from '../validators/marketplace.js';

const r = Router();
const q = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined);
const me = (req: any) => req.auth!.userId as string;
const role = (req: any) => req.auth!.role as string;
const intQ = (x: unknown) => { const n = Number(q(x)); return Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined; };

// ---- venues (public browse) ----
r.get('/venues', h(async (req, res) => {
  res.set('Cache-Control', 'public, max-age=15, s-maxage=30, stale-while-revalidate=60'); // public data: lets Cloudflare/CDN absorb traffic
  res.json({ venues: await V.listVenues({ sport: q(req.query.sport), city: q(req.query.city), area: q(req.query.area), q: q(req.query.q), date: q(req.query.date), maxPrice: intQ(req.query.maxPrice) }) });
}));
r.get('/venues/:id', optionalAuth, h(async (req, res) => { res.json({ venue: await V.getVenue(req.params.id, req.auth) }); }));
r.get('/venues/:id/slots', h(async (req, res) => {
  const date = q(req.query.date); if (!date) throw badRequest('date is required');
  res.json(await V.getSlots(req.params.id, date));
}));
r.get('/social-proof', h(async (req, res) => {
  const city = q(req.query.city), area = q(req.query.area); if (!city || !area) throw badRequest('city and area are required');
  res.json(await V.areaSocialProof(city, area, q(req.query.sport)));
}));

// ---- venue photos, amenities, FAQs (owners tick ready-made choices instead of typing) ----
r.get('/catalogue', (_req, res) => { res.set('Cache-Control', 'public, max-age=3600'); res.json({ amenities: AMENITIES, faqPresets: FAQ_PRESETS }); });
const ownerOnly = [requireAuth, requireRole('VENUE_OWNER', 'ADMIN')];
const imageBody = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' });
r.post('/owner/venues/:id/images', ...ownerOnly, imageBody, h(async (req, res) => { res.status(201).json({ images: await M.addVenueImage(me(req), role(req), req.params.id, req.body) }); }));
r.delete('/owner/venues/:id/images/:imageId', ...ownerOnly, h(async (req, res) => { res.json({ images: await M.deleteVenueImage(me(req), role(req), req.params.id, req.params.imageId) }); }));
r.post('/owner/venues/:id/images/:imageId/cover', ...ownerOnly, h(async (req, res) => { res.json({ images: await M.setCoverImage(me(req), role(req), req.params.id, req.params.imageId) }); }));
r.put('/owner/venues/:id/amenities', ...ownerOnly, validateBody(v.amenitiesSchema), h(async (req, res) => { res.json({ amenities: await M.setAmenities(me(req), role(req), req.params.id, req.body.amenities, req.body.extra) }); }));
r.put('/owner/venues/:id/faqs', ...ownerOnly, validateBody(v.faqsSchema), h(async (req, res) => { res.json({ faqs: await M.setFaqs(me(req), role(req), req.params.id, req.body.items) }); }));

// ---- venue owners ----
r.post('/venues', requireAuth, validateBody(v.venueSchema), h(async (req, res) => { res.status(201).json({ venue: await V.submitVenue(me(req), role(req), req.body) }); }));
r.get('/owner/venues', requireAuth, requireRole('VENUE_OWNER', 'ADMIN'), h(async (req, res) => { res.json({ venues: await V.ownerVenues(me(req)) }); }));
r.get('/owner/venues/:id/bookings', requireAuth, requireRole('VENUE_OWNER', 'ADMIN'), h(async (req, res) => { res.json({ bookings: await V.ownerBookings(me(req), req.params.id) }); }));
r.post('/owner/venues/:id/blocks', requireAuth, requireRole('VENUE_OWNER', 'ADMIN'), validateBody(v.blockSchema), h(async (req, res) => {
  res.status(201).json(await V.blockSlot(me(req), req.params.id, req.body.date, req.body.startHour, req.body.hours, req.body.note));
}));
r.put('/owner/venues/:id', ...ownerOnly, validateBody(v.venueUpdateSchema), h(async (req, res) => { res.json({ venue: await V.updateVenue(me(req), role(req), req.params.id, req.body) }); }));
r.delete('/owner/blocks/:id', requireAuth, requireRole('VENUE_OWNER', 'ADMIN'), h(async (req, res) => { await V.unblock(me(req), req.params.id); res.status(204).end(); }));

// ---- bookings & payments ----
r.post('/bookings', requireAuth, validateBody(v.bookingSchema), h(async (req, res) => { res.status(201).json({ booking: await B.createBooking(me(req), req.body) }); }));
r.get('/bookings', requireAuth, h(async (req, res) => { res.json({ bookings: await B.myBookings(me(req)) }); }));
r.get('/bookings/:id', requireAuth, h(async (req, res) => { res.json({ booking: await B.getBooking(req.params.id, me(req), role(req)) }); }));
r.post('/bookings/:id/cancel', requireAuth, h(async (req, res) => { res.json({ booking: await B.cancelBooking(me(req), role(req), req.params.id, req.body?.refundTo === 'BANK' ? 'BANK' : 'CREDIT') }); }));
r.get('/bookings/:id/advance-pay', requireAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json(await B.advancePayInfo(me(req), req.params.id)); }));
r.post('/bookings/:id/advance/claim', requireAuth, validateBody(v.claimSchema), h(async (req, res) => { res.json({ booking: await B.claimAdvance(me(req), req.params.id, req.body.utr) }); }));
r.post('/owner/bookings/:id/advance/confirm', ...ownerOnly, h(async (req, res) => { res.json({ booking: await B.confirmAdvance(me(req), role(req), req.params.id) }); }));
r.post('/owner/bookings/:id/advance/reject', ...ownerOnly, h(async (req, res) => { res.json({ booking: await B.rejectAdvance(me(req), role(req), req.params.id) }); }));
r.put('/owner/venues/:id/upi', ...ownerOnly, validateBody(v.upiSchema), h(async (req, res) => { res.json(await V.setUpi(me(req), role(req), req.params.id, req.body.upiId)); }));
r.post('/bookings/:id/complete', requireAuth, h(async (req, res) => { res.json({ booking: await B.completeBooking(me(req), role(req), req.params.id) }); }));
r.post('/bookings/:id/attendance', requireAuth, validateBody(v.attendanceSchema), h(async (req, res) => { res.json(await B.markAttendance(me(req), role(req), req.params.id, req.body.marks)); }));
r.get('/shares/:token', h(async (req, res) => { res.json({ share: await B.shareByToken(req.params.token) }); }));
r.post('/shares/:token/order', requireAuth, h(async (req, res) => { res.json(await B.createPaymentOrder(me(req), req.params.token)); }));
r.post('/shares/:token/pay', requireAuth, validateBody(v.paySchema), h(async (req, res) => {
  const { razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: signature } = req.body;
  const proof = orderId && paymentId && signature ? { orderId, paymentId, signature } : undefined;
  res.json({ booking: await B.payShare(me(req), req.params.token, req.body.idempotencyKey ?? (req.headers['idempotency-key'] as string | undefined), proof) });
}));

// ---- players, solo hub, resume ----
r.get('/players/:id/resume', requireAuth, h(async (req, res) => { res.json({ resume: await P.getResume(req.params.id) }); }));
r.get('/players/:id/resume.pdf', requireAuth, heavyLimiter, h(async (req, res) => {
  const pdf = await buildResumePdf(req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="fieldin-resume.pdf"');
  res.send(pdf);
}));
r.get('/solo', requireAuth, h(async (req, res) => {
  res.json({ players: await P.soloPlayers(me(req), { sport: q(req.query.sport), city: q(req.query.city), area: q(req.query.area), maxBudgetPaise: intQ(req.query.maxBudgetPaise) }) });
}));
r.put('/solo/me', requireAuth, validateBody(v.soloSchema), h(async (req, res) => { res.json(await P.setSolo(me(req), req.body.available, req.body.budgetPaise)); }));

// ---- chat (private: never cached) ----
const noStore = (_q: any, res: any, next: any) => { res.set('Cache-Control', 'no-store'); next(); };
r.get('/chats/unread', requireAuth, noStore, h(async (req, res) => { res.json({ unread: await C.unreadTotal(me(req)) }); }));
r.get('/chats', requireAuth, noStore, h(async (req, res) => { res.json({ conversations: await C.listConversations(me(req)) }); }));
r.post('/chats', requireAuth, validateBody(v.openChatSchema), h(async (req, res) => { res.json({ conversation: await C.openConversation(me(req), req.body.userId) }); }));
r.get('/chats/:id/messages', requireAuth, noStore, h(async (req, res) => { const a = q(req.query.after); res.json(await C.getMessages(me(req), req.params.id, a === undefined ? undefined : Number(a))); }));
r.post('/chats/:id/messages', requireAuth, validateBody(v.chatMessageSchema), h(async (req, res) => { res.status(201).json({ message: await C.sendMessage(me(req), req.params.id, req.body.body) }); }));
r.post('/chats/:id/read', requireAuth, h(async (req, res) => { await C.markRead(me(req), req.params.id); res.json({ ok: true }); }));
r.put('/users/:id/block', requireAuth, h(async (req, res) => { await C.blockUser(me(req), req.params.id); res.json({ ok: true }); }));
r.delete('/users/:id/block', requireAuth, h(async (req, res) => { await C.unblockUser(me(req), req.params.id); res.json({ ok: true }); }));

// ---- tournaments ----
r.get('/tournaments', optionalAuth, h(async (req, res) => { res.json({ tournaments: await T.listTournaments({ sport: q(req.query.sport), city: q(req.query.city), area: q(req.query.area) }, req.auth?.userId) }); }));
r.get('/tournaments/:id', optionalAuth, h(async (req, res) => { res.json({ tournament: await T.getTournament(req.params.id, req.auth?.userId) }); }));
r.post('/tournaments', requireAuth, validateBody(v.tournamentSchema), h(async (req, res) => { res.status(201).json({ tournament: await T.createTournament(me(req), req.body) }); }));
r.post('/tournaments/:id/register', requireAuth, validateBody(v.teamSchema), h(async (req, res) => { res.json({ tournament: await T.registerTeam(me(req), req.params.id, req.body.teamName) }); }));
r.delete('/tournaments/:id/register', requireAuth, h(async (req, res) => { res.json({ tournament: await T.withdrawTeam(me(req), req.params.id) }); }));
r.post('/tournaments/:id/cancel', requireAuth, h(async (req, res) => { res.json({ tournament: await T.cancelTournament(me(req), role(req), req.params.id) }); }));

// ---- squads ----
r.get('/squads', h(async (req, res) => { res.json({ squads: await S.listSquads({ sport: q(req.query.sport), city: q(req.query.city), area: q(req.query.area) }) }); }));
r.get('/squads/mine', requireAuth, h(async (req, res) => { res.json(await S.mySquads(me(req))); }));
r.post('/squads', requireAuth, validateBody(v.squadSchema), h(async (req, res) => { res.status(201).json({ squad: await S.createSquad(me(req), req.body) }); }));
r.get('/squads/:id', requireAuth, h(async (req, res) => { res.json({ squad: await S.getSquad(req.params.id, me(req)) }); }));
r.post('/squads/:id/requests', requireAuth, validateBody(v.joinSchema), h(async (req, res) => { res.status(201).json(await S.requestToJoin(me(req), req.params.id, req.body.position, req.body.message)); }));
r.post('/squads/:id/invites', requireAuth, validateBody(v.inviteSchema), h(async (req, res) => { res.status(201).json(await S.invitePlayer(me(req), req.params.id, req.body.userId, req.body.position)); }));
r.post('/squads/:id/close', requireAuth, h(async (req, res) => { await S.closeSquad(me(req), req.params.id); res.status(204).end(); }));
r.post('/squad-requests/:id/decision', requireAuth, validateBody(v.decisionSchema), h(async (req, res) => { res.json(await S.decideRequest(me(req), req.params.id, req.body.accept)); }));
r.post('/squad-invites/:id/response', requireAuth, validateBody(v.decisionSchema), h(async (req, res) => { res.json(await S.respondInvite(me(req), req.params.id, req.body.accept)); }));

// ---- friends & notifications ----
r.get('/friends', requireAuth, h(async (req, res) => { res.json(await S.listFriends(me(req))); }));
r.post('/friends/requests', requireAuth, validateBody(v.friendSchema), h(async (req, res) => { res.status(201).json(await S.sendFriendRequest(me(req), req.body.userId)); }));
r.post('/friends/requests/:id/accept', requireAuth, h(async (req, res) => { res.json(await S.acceptFriend(me(req), req.params.id)); }));
r.delete('/friends/requests/:id', requireAuth, h(async (req, res) => { await S.declineFriend(me(req), req.params.id); res.status(204).end(); }));
r.get('/notifications', requireAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); const [n, chatUnread] = await Promise.all([S.listNotifications(me(req)), C.unreadTotal(me(req))]); res.json({ ...n, chatUnread }); })); // one request carries both counts
r.post('/notifications/read', requireAuth, h(async (req, res) => { await S.markRead(me(req), Number(req.body?.id) || undefined); res.status(204).end(); }));

// ---- leaderboard & rewards ----
r.get('/leaderboard', optionalAuth, h(async (req, res) => {
  const viewer = req.auth ? await getUserById(req.auth.userId) : undefined;
  const scope = q(req.query.scope) === 'all' ? 'all' : 'nearby';
  const limit = Math.min(100, intQ(req.query.limit) ?? 25);
  res.json({ ...(await P.leaderboard(viewer ? { userId: viewer.id, city: viewer.city, area: viewer.area } : undefined, scope, limit)), online: await P.onlineNow(viewer?.city) });
}));
r.get('/rewards/wallet', requireAuth, h(async (req, res) => { res.json(await R.getWallet(me(req))); }));
r.get('/streak', requireAuth, h(async (req, res) => { res.json(await ST.streakStatus(me(req))); }));
r.post('/streak/checkin', requireAuth, h(async (req, res) => { res.json(await ST.checkIn(me(req))); }));
r.get('/puzzle/status', requireAuth, h(async (req, res) => { res.json(await Z.puzzleStatus(me(req))); }));
r.post('/puzzle/start', requireAuth, h(async (req, res) => { res.json(await Z.startPuzzle(me(req))); }));
r.post('/puzzle/submit', requireAuth, validateBody(v.puzzleSubmitSchema), h(async (req, res) => { res.json(await Z.submitPuzzle(me(req), req.body.attemptId, req.body.grid)); }));
r.post('/rewards/redeem', requireAuth, validateBody(v.redeemSchema), h(async (req, res) => { res.json(await R.redeemItem(me(req), req.body.itemId)); }));
r.post('/rewards/rvm', requireAuth, rvmLimiter, validateBody(v.rvmSchema), h(async (req, res) => { res.json(await RV.redeemRvmCode(me(req), req.body.code)); }));
r.post('/rewards/referral', requireAuth, validateBody(v.referralSchema), h(async (req, res) => { res.json(await R.useReferral(me(req), req.body.code)); }));

// ---- languages: only languages a native speaker has reviewed are ever served ----
r.get('/i18n/languages', h(async (_req, res) => { res.set('Cache-Control', 'no-cache'); res.json({ languages: await I.reviewedLanguages() }); }));
r.get('/i18n/:lang', h(async (req, res) => { res.set('Cache-Control', 'no-cache'); res.json(await I.publicPack(req.params.lang)); }));

r.get('/recommendations/venues', requireAuth, h(async (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ venues: await E.recommendVenues(me(req)) }); }));

// ---- admin ----
const admin = [requireAuth, requireRole('ADMIN')];
r.get('/admin/settlement', ...admin, h(async (req, res) => { res.json(await A.settlement(q(req.query.month))); }));
r.get('/admin/demand-heatmap', ...admin, h(async (_req, res) => { res.json(await E.demandHeatmap()); }));
r.get('/admin/stats', ...admin, h(async (_req, res) => { res.json(await A.stats()); }));
r.get('/admin/venues', ...admin, h(async (req, res) => { res.json({ venues: await V.adminListVenues(q(req.query.status)) }); }));
r.post('/admin/venues/:id/approve', ...admin, h(async (req, res) => { await V.adminDecideVenue(me(req), req.params.id, true); res.json({ status: 'APPROVED' }); }));
r.post('/admin/venues/:id/reject', ...admin, validateBody(v.rejectSchema), h(async (req, res) => { await V.adminDecideVenue(me(req), req.params.id, false, req.body.reason); res.json({ status: 'REJECTED' }); }));
r.get('/admin/rvm-codes', ...admin, h(async (_req, res) => { res.json(await RV.rvmStats()); }));
r.post('/admin/rvm-codes', ...admin, validateBody(v.rvmGenerateSchema), h(async (req, res) => { res.json(await RV.generateRvmCodes(me(req), req.body.count, req.body.coins, req.body.batch)); }));
r.get('/admin/i18n', ...admin, h(async (_req, res) => { res.json({ languages: await I.summary() }); }));
r.get('/admin/i18n/:lang/export', ...admin, h(async (req, res) => { res.json({ rows: await I.exportRows(req.params.lang) }); }));
r.post('/admin/i18n/:lang/import', ...admin, validateBody(v.i18nImportSchema), h(async (req, res) => { res.json(await I.importRows(me(req), req.params.lang, req.body.rows)); }));
r.post('/admin/i18n/:lang/review', ...admin, validateBody(v.i18nReviewSchema), h(async (req, res) => { res.json(await I.markReviewed(me(req), req.params.lang, req.body.reviewerName)); }));
r.post('/admin/i18n/:lang/hide', ...admin, h(async (req, res) => { res.json(await I.hide(req.params.lang)); }));
r.get('/admin/users', ...admin, h(async (req, res) => { res.json({ users: await A.listUsers(q(req.query.q)) }); }));
r.post('/admin/users/:id/status', ...admin, validateBody(v.statusSchema), h(async (req, res) => { await A.setUserStatus(me(req), req.params.id, req.body.status); res.json({ status: req.body.status }); }));

export default r;
