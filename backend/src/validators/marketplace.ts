import { z } from 'zod';
import { cleanText } from '../utils/sanitize.js';
import { httpsUrl } from './auth.js';

const text = (min: number, max: number) => z.string().transform(cleanText).pipe(z.string().min(min).max(max));
const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const slug = z.string().trim().toLowerCase().min(2).max(40);

export const venueSchema = z.object({
  name: text(3, 120), description: text(0, 1000).optional(), city: text(2, 80), area: text(2, 80), address: text(5, 250),
  pricePerHourPaise: z.number().int().min(10000, 'Minimum price is Rs. 100/hour').max(5_000_000),
  openHour: z.number().int().min(0).max(23), closeHour: z.number().int().min(1).max(24),
  amenities: z.array(text(2, 40)).max(15).default([]),
  imageUrl: httpsUrl.nullable().optional(),
  sports: z.array(slug).min(1, 'Pick at least one sport').max(7),
}).refine((v) => v.closeHour > v.openHour, { message: 'Closing time must be after opening time', path: ['closeHour'] });

export const bookingSchema = z.object({
  venueId: uuid, date, startHour: z.number().int().min(0).max(23), hours: z.number().int().min(1).max(4),
  sport: slug.optional(), paymentOption: z.enum(['PAY_ALL', 'SPLIT', 'ADVANCE']).default('PAY_ALL'),
  people: z.number().int().min(2).max(30).optional(), note: text(0, 200).optional(), couponCode: z.string().trim().min(3).max(12).optional(),
}).refine((v) => v.paymentOption !== 'SPLIT' || v.people !== undefined, { message: 'Tell us how many people are splitting', path: ['people'] });

export const paySchema = z.object({
  idempotencyKey: z.string().min(8).max(80).optional(),
  razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/).optional(),
  razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/).optional(),
  razorpaySignature: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
export const venueUpdateSchema = z.object({
  name: text(3, 120).optional(), description: text(0, 1000).optional(), address: text(5, 250).optional(),
  pricePerHourPaise: z.number().int().min(10000, 'Minimum price is Rs. 100/hour').max(5_000_000).optional(),
  openHour: z.number().int().min(0).max(23).optional(), closeHour: z.number().int().min(1).max(24).optional(),
}).refine((x) => Object.keys(x).length > 0, 'Nothing to change');
export const blockSchema = z.object({ date, startHour: z.number().int().min(0).max(23), hours: z.number().int().min(1).max(12), note: text(0, 100).optional() });
export const attendanceSchema = z.object({
  marks: z.array(z.object({ userId: uuid, status: z.enum(['ATTENDED', 'NO_SHOW']) })).min(1).max(40),
});

export const squadSchema = z.object({
  sport: slug, title: text(3, 100), city: text(2, 80), area: text(2, 80), date, hour: z.number().int().min(0).max(23),
  bookingId: uuid.optional(),
  positions: z.array(z.object({ name: text(2, 40), needed: z.number().int().min(1).max(11) })).min(1).max(10),
});
export const joinSchema = z.object({ position: text(2, 40), message: text(0, 200).optional() });
export const inviteSchema = z.object({ userId: uuid, position: text(2, 40) });
export const decisionSchema = z.object({ accept: z.boolean() });
export const friendSchema = z.object({ userId: uuid });
export const soloSchema = z.object({ available: z.boolean(), budgetPaise: z.number().int().min(0).max(5_000_000).nullable().optional() });
export const redeemSchema = z.object({ itemId: z.enum(['off50', 'free400', 'bottle', 'tape']) });
export const rvmSchema = z.object({ code: z.string().trim().min(4).max(24).regex(/^[A-Za-z0-9 -]+$/, 'Use only letters, numbers and dashes') });
export const rvmGenerateSchema = z.object({ count: z.number().int().min(1).max(500), coins: z.number().int().min(1).max(500).optional(), batch: z.string().trim().max(40).optional() });
export const referralSchema = z.object({ code: z.string().trim().min(4).max(12) });
export const rejectSchema = z.object({ reason: text(3, 300).optional() });
export const statusSchema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) });

export const puzzleSubmitSchema = z.object({ attemptId: z.string().uuid(), grid: z.array(z.number().int().min(0).max(9)).length(81) });

export const tournamentSchema = z.object({
  sport: slug, name: text(3, 120), description: text(0, 1000).optional(), city: text(2, 80), area: text(2, 80), date, hour: z.number().int().min(0).max(23),
  maxTeams: z.number().int().min(2).max(64), entryFeePaise: z.number().int().min(0).max(5_000_000).default(0),
});
export const clubSchema = z.object({ kind: z.enum(['CLUB', 'SOCIETY']).default('CLUB'), name: text(3, 80), sport: slug.optional(), city: text(2, 80), area: text(2, 80), description: text(0, 1000).optional() });
export const leagueSchema = z.object({ sport: slug, name: text(3, 100), description: text(0, 1000).optional(), city: text(2, 80), area: text(2, 80), startsOn: date, maxTeams: z.number().int().min(2).max(32) });
export const leagueResultSchema = z.object({ homeScore: z.number().int().min(0).max(99), awayScore: z.number().int().min(0).max(99) });
export const teamSchema = z.object({ teamName: text(2, 60) });

export const amenitiesSchema = z.object({ amenities: z.array(z.string().max(40)).max(30), extra: z.array(text(2, 40)).max(5).default([]) });
export const faqsSchema = z.object({ items: z.array(z.object({
  presetId: z.string().max(40).optional(), answerIndex: z.number().int().min(0).max(10).optional(),
  question: text(0, 150).optional(), answer: text(0, 400).optional(),
})).max(12) });

export const openChatSchema = z.object({ userId: z.string().min(36).max(36) });
export const chatMessageSchema = z.object({ body: z.string().min(1).max(1200) });

export const upiSchema = z.object({ upiId: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,60}@[a-z][a-z0-9.-]{1,30}$/, 'Enter a UPI ID like name@bank').nullable() });
export const claimSchema = z.object({ utr: z.string().trim().regex(/^[A-Za-z0-9]{8,22}$/, 'Type the UPI reference number from your payment app') });

export const i18nImportSchema = z.object({
  rows: z.array(z.object({ en: z.string().max(500), value: z.string().max(500) })).min(1).max(150),
});
export const i18nReviewSchema = z.object({ reviewerName: z.string().trim().min(2).max(100) });

export const liveInfoSchema = z.object({
  liveCamUrl: httpsUrl.nullable().optional(),
  isOutdoor: z.boolean().optional(),
  turfQuality: z.number().int().min(1).max(5).nullable().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});
export const pickupSchema = z.object({
  sport: slug, title: text(3, 80), placeName: text(3, 120), city: text(2, 80), area: text(2, 80),
  lat: z.number().min(-90).max(90).nullable().optional(), lng: z.number().min(-180).max(180).nullable().optional(),
  startsAt: z.string().datetime({ offset: true }), maxPlayers: z.number().int().min(2).max(30), notes: text(0, 300).optional(), womenOnly: z.boolean().optional(),
});
export const pickupResultSchema = z.object({ result: z.enum(['A', 'B', 'D']) });
