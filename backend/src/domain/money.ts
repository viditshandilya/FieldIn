// Pure money + scoring logic. All amounts are integer paise (never floats).

export const formatINR = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Price for a booking after a percentage discount, rounded to the nearest paise. */
export function applyDiscount(basePaise: number, pct: number): number {
  const p = Math.min(100, Math.max(0, Math.trunc(pct)));
  return basePaise - Math.round((basePaise * p) / 100);
}

/**
 * Split a total across `people` shares with no paise lost or invented.
 * The remainder goes one paise at a time to the earliest shares, so the
 * captain (share #1) never pays less than anyone else.
 */
export function splitAmount(totalPaise: number, people: number): number[] {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) throw new Error('total must be a non-negative integer');
  if (!Number.isInteger(people) || people < 1) throw new Error('people must be a positive integer');
  const base = Math.floor(totalPaise / people);
  const rem = totalPaise - base * people;
  return Array.from({ length: people }, (_, i) => base + (i < rem ? 1 : 0));
}

/** Off-peak (weekday, hour <= 8 or 11-15 IST) hours are 20% cheaper. `date` is an IST YYYY-MM-DD. */
export const OFFPEAK_PCT = 20;
export function isOffPeak(date: string, hour: number): boolean {
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  const weekday = dow >= 1 && dow <= 5;
  return weekday && (hour <= 8 || (hour >= 11 && hour <= 15));
}
/** Flash Slots: an unbooked hour that starts within the next 3 hours is 25% off, so empty courts fill and players get a last-minute deal. */
export const FLASH_PCT = 25;
export const FLASH_WINDOW_MS = 3 * 3600_000;
export function flashApplies(startsAtMs: number, nowMs: number): boolean {
  const d = startsAtMs - nowMs;
  return d > 0 && d <= FLASH_WINDOW_MS;
}
/** Off-peak and flash never stack: the player gets whichever discount is bigger. */
export function hourPrice(listPaise: number, date: string, hour: number, flash = false) {
  const off = isOffPeak(date, hour);
  const pct = Math.max(off ? OFFPEAK_PCT : 0, flash ? FLASH_PCT : 0);
  return { pricePaise: Math.round(listPaise * (100 - pct) / 100), offPeak: off, flash };
}

/**
 * FieldIn-funded rewards (Sudoku %, coupons) can never push a booking below 65% of the venue's list price,
 * whatever else is stacked on it. Off-peak and flash are venue-approved prices; everything on top is FieldIn's money.
 */
export const MAX_STACK_PCT = 35;
export function promoRoomPaise(listPaise: number, basePaise: number): number {
  return Math.max(0, basePaise - Math.ceil((listPaise * (100 - MAX_STACK_PCT)) / 100));
}

/** Coins economy (matches the prototype). */
export const COINS = { PER_BOOKED_HOUR: 10, PER_GAME: 5, REFERRAL: 50 } as const;
export type StoreItem = { id: string; name: string; cost: number; kind: 'coupon' | 'pickup'; desc: string };
export const STORE: StoreItem[] = [
  { id: 'off50', name: '₹50 off a booking', cost: 100, kind: 'coupon', desc: 'Applies at checkout on any venue.' },
  { id: 'free400', name: 'Off-peak hour reward', cost: 400, kind: 'coupon', desc: 'Up to ₹400 off, only when every selected slot is off-peak. Total discounts on one booking never go above 35%.' },
  { id: 'bottle', name: 'FieldIn sipper bottle', cost: 250, kind: 'pickup', desc: 'Show the code at a partner venue to collect.' },
  { id: 'tape', name: 'Sports tape and grip pack', cost: 150, kind: 'pickup', desc: 'Show the code at a partner venue to collect.' },
];
/** Rupee value of a coupon against a booking. free400 only works when every hour is off-peak. */
export function couponValue(itemId: string, subtotalPaise: number, allOffPeak: boolean): number {
  if (itemId === 'off50') return Math.min(5000, subtotalPaise);
  if (itemId === 'free400') return allOffPeak ? Math.min(40000, subtotalPaise) : 0;
  return 0;
}

/**
 * Trust score 0-100 = 60% reliability + 40% experience.
 *  reliability = (attended + 3) / (attended + noShows + 3)   (new players start at 100%, one no-show hurts)
 *  experience  = min(attended, 20) / 20
 */
export function trustScore(attended: number, noShows: number) {
  const a = Math.max(0, attended), n = Math.max(0, noShows);
  const onTimeRate = (a + 3) / (a + n + 3);
  const experience = Math.min(a, 20) / 20;
  return { score: Math.round(60 * onTimeRate + 40 * experience), onTimeRate: Math.round(onTimeRate * 100) / 100 };
}

/** Leaderboard points from real activity only. */
export const leaderboardPoints = (attended: number, hours: number, noShows: number) =>
  Math.max(0, attended * 10 + Math.round(hours * 2) - noShows * 15);

/** Refund policy: full refund up to 6h before start, nothing after. */
export function refundPercent(startsAt: Date, now = new Date()): number {
  return startsAt.getTime() - now.getTime() >= 6 * 3600_000 ? 100 : 0;
}

export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
