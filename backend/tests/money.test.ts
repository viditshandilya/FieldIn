import { describe, it, expect } from 'vitest';
import { couponValue, hourPrice, isOffPeak, leaderboardPoints, refundPercent, splitAmount, trustScore, whatsappLink } from '../src/domain/money.js';

describe('splitAmount', () => {
  it('never loses or invents a paise, for many totals and group sizes', () => {
    for (let total = 0; total < 3000; total += 37) for (let n = 1; n <= 12; n++) {
      const s = splitAmount(total, n);
      expect(s.reduce((a, b) => a + b, 0)).toBe(total);
      expect(s.length).toBe(n);
      expect(Math.max(...s) - Math.min(...s)).toBeLessThanOrEqual(1);
      expect(s[0]).toBe(Math.max(...s)); // captain never pays less than anyone else
    }
  });
  it('splits 10000 three ways as 3334/3333/3333', () => expect(splitAmount(10000, 3)).toEqual([3334, 3333, 3333]));
  it('rejects bad input', () => { expect(() => splitAmount(100, 0)).toThrow(); expect(() => splitAmount(-1, 2)).toThrow(); expect(() => splitAmount(10.5, 2)).toThrow(); });
});

describe('off-peak pricing and coupons', () => {
  // 2030-01-07 is a Monday, 2030-01-12 a Saturday
  it('weekday mornings (<= 8am) and 11am-3pm are off-peak; evenings and weekends are not', () => {
    expect([6, 8, 11, 15].map((h) => isOffPeak('2030-01-07', h))).toEqual([true, true, true, true]);
    expect([9, 10, 16, 18, 21].map((h) => isOffPeak('2030-01-07', h))).toEqual([false, false, false, false, false]);
    expect(isOffPeak('2030-01-12', 7)).toBe(false);
  });
  it('off-peak hours are 20% cheaper', () => { expect(hourPrice(100000, '2030-01-07', 7)).toEqual({ pricePaise: 80000, offPeak: true, flash: false }); expect(hourPrice(100000, '2030-01-07', 19).pricePaise).toBe(100000); });
  it('coupons: off50 is capped at the subtotal, free400 needs all-off-peak', () => {
    expect(couponValue('off50', 100000, false)).toBe(5000); expect(couponValue('off50', 3000, false)).toBe(3000);
    expect(couponValue('free400', 80000, true)).toBe(40000); expect(couponValue('free400', 30000, true)).toBe(30000); expect(couponValue('free400', 80000, false)).toBe(0);
    expect(couponValue('bottle', 80000, true)).toBe(0);
  });
});

describe('trust score', () => {
  it('new players start at 60, experience raises it, no-shows lower it', () => {
    expect(trustScore(0, 0).score).toBe(60);
    expect(trustScore(20, 0).score).toBe(100);
    expect(trustScore(5, 0).score).toBeGreaterThan(trustScore(0, 0).score);
    expect(trustScore(5, 3).score).toBeLessThan(trustScore(5, 0).score);
    expect(trustScore(0, 5).score).toBeLessThan(40);
  });
  it('stays within 0..100', () => { for (const [a, n] of [[0, 99], [999, 0], [3, 3]]) { const s = trustScore(a, n).score; expect(s).toBeGreaterThanOrEqual(0); expect(s).toBeLessThanOrEqual(100); } });
});

describe('misc rules', () => {
  it('refunds fully only when 6+ hours remain', () => {
    const now = new Date('2030-01-01T10:00:00Z');
    expect(refundPercent(new Date('2030-01-01T17:00:00Z'), now)).toBe(100);
    expect(refundPercent(new Date('2030-01-01T15:00:00Z'), now)).toBe(0);
  });
  it('leaderboard points never go negative', () => { expect(leaderboardPoints(0, 0, 9)).toBe(0); expect(leaderboardPoints(3, 4.5, 1)).toBe(30 + 9 - 15); });
  it('builds a WhatsApp link', () => expect(whatsappLink('a b&c')).toBe('https://wa.me/?text=a%20b%26c'));
});

import { flashApplies, hourPrice as hp2, FLASH_PCT } from '../src/domain/money.js';
describe('flash slots', () => {
  const now = Date.UTC(2026, 9, 21, 10, 0, 0);
  it('applies only to hours starting within the next 3 hours', () => {
    expect(flashApplies(now + 3600_000, now)).toBe(true);
    expect(flashApplies(now + 3 * 3600_000, now)).toBe(true);
    expect(flashApplies(now + 3 * 3600_000 + 1, now)).toBe(false);
    expect(flashApplies(now - 1, now)).toBe(false);
  });
  it('is 25% off a peak hour and does not stack with off-peak', () => {
    expect(hp2(100000, '2026-10-24', 19, true).pricePaise).toBe(75000);            // Saturday peak
    expect(hp2(100000, '2026-10-21', 12, true).pricePaise).toBe(100000 - 25000);   // weekday off-peak: bigger discount wins, not 45%
    expect(hp2(100000, '2026-10-21', 12, false).pricePaise).toBe(80000);
    expect(FLASH_PCT).toBe(25);
  });
});
