/** Loyalty tiers, badges and trust decay. Pure functions: no database, easy to test. */

/** Tier is decided by leaderboard points (real attended games and hours), so it cannot be bought or faked. */
export const TIERS = [
  { key: 'BRONZE', label: 'Bronze', from: 0 },
  { key: 'SILVER', label: 'Silver', from: 100 },
  { key: 'GOLD', label: 'Gold', from: 300 },
  { key: 'PLATINUM', label: 'Platinum', from: 700 },
] as const;

export function tierFor(points: number) {
  const p = Math.max(0, points);
  let i = 0;
  TIERS.forEach((t, k) => { if (p >= t.from) i = k; });
  const next = TIERS[i + 1];
  return { key: TIERS[i]!.key, label: TIERS[i]!.label, next: next ? { label: next.label, pointsNeeded: next.from - p } : null };
}

export interface BadgeFacts { games: number; noShows: number; venues: number; sports: number; bestWeeklyStreak: number; }
export const BADGES = [
  { key: 'FIRST_GAME', label: 'First game', icon: 'sparkles', how: 'Play your first game', ok: (f: BadgeFacts) => f.games >= 1 },
  { key: 'REGULAR', label: 'Regular', icon: 'repeat', how: 'Play 10 games', ok: (f: BadgeFacts) => f.games >= 10 },
  { key: 'CLUB_25', label: '25-game club', icon: 'medal', how: 'Play 25 games', ok: (f: BadgeFacts) => f.games >= 25 },
  { key: 'CENTURY', label: '100-game club', icon: 'trophy', how: 'Play 100 games', ok: (f: BadgeFacts) => f.games >= 100 },
  { key: 'EXPLORER', label: 'Explorer', icon: 'compass', how: 'Play at 5 different venues', ok: (f: BadgeFacts) => f.venues >= 5 },
  { key: 'ALL_ROUNDER', label: 'All-rounder', icon: 'target', how: 'Play 3 different sports', ok: (f: BadgeFacts) => f.sports >= 3 },
  { key: 'RELIABLE', label: 'Always on time', icon: '⏱️', how: '10 games with no no-shows', ok: (f: BadgeFacts) => f.games >= 10 && f.noShows === 0 },
  { key: 'STREAK_4', label: 'Month streak', icon: 'flame', how: 'Play 4 weeks in a row', ok: (f: BadgeFacts) => f.bestWeeklyStreak >= 4 },
] as const;

export const badgesFor = (f: BadgeFacts) => BADGES.map((b) => ({ key: b.key, label: b.label, icon: b.icon, how: b.how, earned: b.ok(f) }));

/**
 * Trust decays very slowly while a player is inactive: nothing for 60 days, then 1 point per further 30 days, at most 10 points.
 * It is shown on the profile and recovers fully with the next attended game. Players with no games yet are not touched.
 */
export function decayedTrust(score: number, lastAttendedAt: Date | null, now = new Date()) {
  if (!lastAttendedAt) return { score, decay: 0 };
  const idleDays = Math.floor((now.getTime() - lastAttendedAt.getTime()) / 86_400_000);
  const decay = idleDays <= 60 ? 0 : Math.min(10, 1 + Math.floor((idleDays - 61) / 30));
  return { score: Math.max(0, score - decay), decay };
}
