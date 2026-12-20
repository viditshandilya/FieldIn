import { describe, it, expect } from 'vitest';
import { balanceTeams, eloDelta, expectedScore, kFactor, clampRating } from '../src/domain/rating.js';
import { conditionFor, describeWeather, playabilityFor } from '../src/domain/weather.js';

describe('Elo rating', () => {
  it('equal sides have a 50% expected score', () => { expect(expectedScore(1000, 1000)).toBeCloseTo(0.5, 5); });
  it('a stronger side is expected to win more often', () => { expect(expectedScore(1200, 1000)).toBeGreaterThan(0.7); expect(expectedScore(1000, 1200)).toBeLessThan(0.3); });
  it('winning an even game gains, losing loses by the same amount, a draw changes nothing', () => {
    expect(eloDelta(1000, 50, 1000, 1000, 1)).toBe(10);
    expect(eloDelta(1000, 50, 1000, 1000, 0)).toBe(-10);
    expect(eloDelta(1000, 50, 1000, 1000, 0.5)).toBe(0);
  });
  it('an upset moves more points than an expected win', () => {
    expect(eloDelta(1000, 20, 900, 1100, 1)).toBeGreaterThan(eloDelta(1000, 20, 1100, 900, 1));
  });
  it('new players move faster than experienced ones', () => { expect(kFactor(0)).toBeGreaterThan(kFactor(15)); expect(kFactor(15)).toBeGreaterThan(kFactor(50)); });
  it('ratings stay inside the allowed range', () => { expect(clampRating(-50)).toBe(100); expect(clampRating(99999)).toBe(4000); expect(clampRating(1000.4)).toBe(1000); });
});

describe('team balancer', () => {
  const mk = (rs: number[]) => rs.map((rating, i) => ({ id: 'p' + String(i).padStart(2, '0'), rating }));
  it('keeps the sizes within one player of each other', () => {
    for (const n of [2, 3, 5, 8, 11, 22]) {
      const t = balanceTeams(mk(Array.from({ length: n }, (_, i) => 800 + i * 37)));
      expect(Math.abs(t.a.length - t.b.length)).toBeLessThanOrEqual(1);
      expect(t.a.length + t.b.length).toBe(n);
    }
  });
  it('uses every player exactly once', () => {
    const players = mk([1500, 1400, 1300, 1000, 900, 800, 700]);
    const t = balanceTeams(players);
    expect(new Set([...t.a, ...t.b].map((p) => p.id)).size).toBe(players.length);
  });
  it('splits a clear case evenly', () => {
    const t = balanceTeams(mk([1200, 1100, 900, 800]));
    expect(t.diff).toBe(0); // 1200+800 vs 1100+900
  });
  it('is never worse than a naive first-half / second-half split', () => {
    const rs = [1600, 1550, 1500, 1100, 1000, 900, 850, 700, 650, 600];
    const players = mk(rs);
    const t = balanceTeams(players);
    const naive = Math.abs(rs.slice(0, 5).reduce((s, x) => s + x, 0) - rs.slice(5).reduce((s, x) => s + x, 0));
    expect(t.diff).toBeLessThanOrEqual(naive);
  });
  it('gives the same answer for the same players', () => {
    const players = mk([1000, 1000, 1000, 1000, 1000]);
    expect(balanceTeams(players)).toEqual(balanceTeams([...players].reverse()));
  });
  it('handles one or no players without crashing', () => {
    expect(balanceTeams([]).diff).toBe(0);
    expect(balanceTeams(mk([1000])).a.length).toBe(1);
  });
});

describe('weather words', () => {
  it('maps weather codes to plain English', () => { expect(conditionFor(0)).toBe('Clear sky'); expect(conditionFor(63)).toBe('Rain'); expect(conditionFor(95)).toBe('Thunderstorm'); });
  it('clear and dry is good to play', () => { expect(playabilityFor(0, 5, 0)).toBe('good'); });
  it('some chance of rain means a damp surface', () => { expect(playabilityFor(2, 45, 0)).toBe('wet'); expect(playabilityFor(51, 10, 0)).toBe('wet'); });
  it('heavy rain, storms or a high chance mean do not expect to play', () => {
    expect(playabilityFor(63, 10, 0)).toBe('rain'); expect(playabilityFor(95, 0, 0)).toBe('rain'); expect(playabilityFor(3, 80, 0)).toBe('rain'); expect(playabilityFor(3, 0, 2)).toBe('rain');
  });
  it('describeWeather rounds numbers and adds a note', () => {
    const w = describeWeather({ code: 0, tempC: 31.6, rainChancePct: 4.2, precipMm: 0 });
    expect(w).toMatchObject({ available: true, tempC: 32, rainChancePct: 4, condition: 'Clear sky', playability: 'good' });
    expect(w.note).toMatch(/good/i);
  });
});
