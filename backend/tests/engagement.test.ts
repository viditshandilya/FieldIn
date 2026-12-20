import { describe, expect, it } from 'vitest';
import { badgesFor, decayedTrust, tierFor } from '../src/domain/engagement.js';

describe('tiers', () => {
  it('moves up at the thresholds and says how far the next tier is', () => {
    expect(tierFor(0).key).toBe('BRONZE');
    expect(tierFor(100).key).toBe('SILVER');
    expect(tierFor(299).next).toEqual({ label: 'Gold', pointsNeeded: 1 });
    expect(tierFor(5000)).toMatchObject({ key: 'PLATINUM', next: null });
  });
});
describe('badges', () => {
  it('earns only what the facts support', () => {
    const e = (f: any) => badgesFor(f).filter((b) => b.earned).map((b) => b.key);
    expect(e({ games: 0, noShows: 0, venues: 0, sports: 0, bestWeeklyStreak: 0 })).toEqual([]);
    expect(e({ games: 10, noShows: 0, venues: 5, sports: 3, bestWeeklyStreak: 4 })).toEqual(['FIRST_GAME', 'REGULAR', 'EXPLORER', 'ALL_ROUNDER', 'RELIABLE', 'STREAK_4']);
    expect(e({ games: 10, noShows: 1, venues: 1, sports: 1, bestWeeklyStreak: 0 })).not.toContain('RELIABLE');
  });
});
describe('trust decay', () => {
  const now = new Date('2026-12-12T00:00:00Z'), ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
  it('is zero for 60 days, then slow, capped at 10, and skips players with no games', () => {
    expect(decayedTrust(80, ago(60), now)).toEqual({ score: 80, decay: 0 });
    expect(decayedTrust(80, ago(61), now).decay).toBe(1);
    expect(decayedTrust(80, ago(91), now).decay).toBe(2);
    expect(decayedTrust(80, ago(2000), now)).toEqual({ score: 70, decay: 10 });
    expect(decayedTrust(40, null, now)).toEqual({ score: 40, decay: 0 });
  });
});
