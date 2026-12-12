// Skill rating (Elo) and the auto team balancer. Pure functions: no database, easy to test.

export const START_RATING = 1000;
export const MIN_RATED_PLAYERS = 4; // a "result" with fewer people than this never changes anyone's rating

/** Chance (0..1) that a side rated `a` beats a side rated `b`. */
export const expectedScore = (a: number, b: number) => 1 / (1 + Math.pow(10, (b - a) / 400));

/** New players move faster so they find their level quickly; experienced players move slowly. */
export const kFactor = (games: number) => (games < 10 ? 40 : games < 30 ? 28 : 20);

/** Rating change for one player. score: 1 win, 0.5 draw, 0 loss. Always a whole number. */
export function eloDelta(playerRating: number, playerGames: number, ownTeamAvg: number, otherTeamAvg: number, score: 0 | 0.5 | 1) {
  void playerRating; // the team average is what the result says something about
  return Math.round(kFactor(playerGames) * (score - expectedScore(ownTeamAvg, otherTeamAvg)));
}

export const clampRating = (n: number) => Math.max(100, Math.min(4000, Math.round(n)));

export interface RatedPlayer { id: string; rating: number }

/**
 * Split players into two teams that are as even as possible: sizes differ by at most one,
 * and the rating totals are as close as a greedy pass plus single/double swap improvements can get.
 * Deterministic: the same players always give the same teams (ties are broken by id).
 */
export function balanceTeams(players: RatedPlayer[]): { a: RatedPlayer[]; b: RatedPlayer[]; diff: number } {
  const sorted = [...players].sort((x, y) => y.rating - x.rating || x.id.localeCompare(y.id));
  const capA = Math.ceil(sorted.length / 2), capB = Math.floor(sorted.length / 2);
  const a: RatedPlayer[] = [], b: RatedPlayer[] = [];
  let sa = 0, sb = 0;
  for (const p of sorted) {
    const toA = a.length < capA && (b.length >= capB || sa <= sb);
    if (toA) { a.push(p); sa += p.rating; } else { b.push(p); sb += p.rating; }
  }
  // Improve: swap one player from each side while it makes the totals closer.
  let improved = true, guard = 0;
  while (improved && guard++ < 200) {
    improved = false;
    let best = Math.abs(sa - sb), bi = -1, bj = -1;
    for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
      const d = Math.abs((sa - a[i].rating + b[j].rating) - (sb - b[j].rating + a[i].rating));
      if (d < best) { best = d; bi = i; bj = j; }
    }
    if (bi >= 0) {
      const pa = a[bi], pb = b[bj];
      a[bi] = pb; b[bj] = pa; sa += pb.rating - pa.rating; sb += pa.rating - pb.rating; improved = true;
    }
  }
  return { a, b, diff: Math.abs(sa - sb) };
}
