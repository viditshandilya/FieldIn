import { describe, it, expect } from 'vitest';
import { buildInsights, runs } from '../src/domain/aiOwner.js';

const base = { openHour: 6, closeHour: 22, pricePerHourPaise: 100000, weeks: 4, last14: { bookings: 10, revenuePaise: 1_000_000 }, prev14: { bookings: 10, revenuePaise: 1_000_000 } };

describe('owner insights', () => {
  it('says it is too early when there are almost no bookings', () => {
    const r = buildInsights({ ...base, rows: [] });
    expect(r.bookings).toBe(0);
    expect(r.suggestions[0].title).toMatch(/Not enough bookings/);
    expect(r.heat).toHaveLength(7);
    expect(r.heat[0]).toHaveLength(16);
  });

  it('turns counts into fill percentages (3 of 4 weeks = 75%)', () => {
    const r = buildInsights({ ...base, rows: [{ dow: 6, hour: 19, n: 3, revenuePaise: 300000 }, { dow: 1, hour: 7, n: 1, revenuePaise: 100000 }] });
    expect(r.heat[6][19 - 6]).toBe(75);
    expect(r.heat[1][7 - 6]).toBe(25);
    expect(r.peak[0]).toMatchObject({ dow: 6, hour: 19, fillPct: 75 });
    expect(r.bestDay).toBe(6);
  });

  it('flags quiet weekday evenings and full hours with estimates', () => {
    const rows = [18, 19, 20].map((hour) => ({ dow: 6, hour, n: 4, revenuePaise: 400000 })); // Saturday evening always full
    const r = buildInsights({ ...base, rows });
    expect(r.suggestions.some((s) => s.kind === 'fill' && (s.estGainRupees ?? 0) > 0)).toBe(true);
    const price = r.suggestions.find((s) => s.kind === 'price');
    expect(price?.detail).toMatch(/Sat/);
    expect(price?.estGainRupees).toBeGreaterThan(0);
  });

  it('warns when revenue falls 15% or more', () => {
    const r = buildInsights({ ...base, rows: [{ dow: 2, hour: 10, n: 4, revenuePaise: 400000 }, { dow: 3, hour: 10, n: 4, revenuePaise: 400000 }, { dow: 4, hour: 10, n: 4, revenuePaise: 1 }], last14: { bookings: 4, revenuePaise: 500_000 }, prev14: { bookings: 8, revenuePaise: 1_000_000 } });
    expect(r.trend.revenueChangePct).toBe(-50);
    expect(r.suggestions.some((s) => s.kind === 'trend')).toBe(true);
    expect(r.headline).toMatch(/down 50%/);
  });

  it('ignores rows with an impossible weekday and groups neighbouring hours', () => {
    expect(buildInsights({ ...base, rows: [{ dow: 9, hour: 8, n: 5, revenuePaise: 1 }] }).bookings).toBe(0);
    expect(runs([{ dow: 1, hour: 18 }, { dow: 1, hour: 19 }, { dow: 1, hour: 21 }])).toEqual([{ dow: 1, from: 18, to: 20 }, { dow: 1, from: 21, to: 22 }]);
  });
});
