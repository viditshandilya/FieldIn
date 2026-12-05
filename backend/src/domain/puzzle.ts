// Sudoku levels. Everything is derived from a server-side seed, so the client never receives the solution.
import crypto from 'node:crypto';

export const MAX_LEVEL = 5;         // level N cleared = N% off, capped at 5%: a welcome reward, not a permanent price cut
export const DAILY_LIMIT = 5;       // new levels per day (IST), keeps the game a daily habit
export const EXPIRE_HOURS = 3;      // an issued puzzle must be solved within this time

export const discountPct = (cleared: number) => Math.min(MAX_LEVEL, Math.max(0, Math.trunc(cleared) || 0));
export const cluesForLevel = (level: number) => Math.max(30, 46 - Math.ceil(level * 0.8));
/** Anti-bot floor: nobody solves a real sudoku faster than about 1.2 seconds per empty cell. */
export const minSecondsFor = (puzzle: number[]) => Math.round(puzzle.filter((x) => x === 0).length * 1.2);

function rng(seed: string) {
  let a = crypto.createHash('sha256').update(seed).digest().readUInt32LE(0);
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle<T>(arr: T[], r: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}

function solvedGrid(r: () => number): number[] {
  const bands = shuffle([0, 1, 2], r);
  const rows = bands.flatMap((b) => shuffle([0, 1, 2], r).map((x) => b * 3 + x));
  const cols = shuffle([0, 1, 2], r).flatMap((b) => shuffle([0, 1, 2], r).map((x) => b * 3 + x));
  const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], r);
  const g: number[] = [];
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) g.push(nums[(3 * (rows[y]! % 3) + Math.floor(rows[y]! / 3) + cols[x]!) % 9]!);
  return g;
}

/** Counts solutions up to `limit` (backtracking, always branching on the most constrained cell). */
export function countSolutions(grid: number[], limit = 2): number {
  const g = grid.slice(), row = new Array(9).fill(0), col = new Array(9).fill(0), box = new Array(9).fill(0);
  const b = (i: number) => Math.floor(i / 27) * 3 + Math.floor(((i % 9)) / 3);
  for (let i = 0; i < 81; i++) if (g[i]) { const m = 1 << g[i]!; row[Math.floor(i / 9)] |= m; col[i % 9] |= m; box[b(i)] |= m; }
  let count = 0;
  const go = (): void => {
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const free = ~(row[Math.floor(i / 9)] | col[i % 9] | box[b(i)]) & 0x3fe;
      let n = 0; for (let m = free; m; m &= m - 1) n++;
      if (n < bestN) { best = i; bestMask = free; bestN = n; if (n <= 1) break; }
    }
    if (best === -1) { count++; return; }
    for (let d = 1; d <= 9 && count < limit; d++) {
      const m = 1 << d; if (!(bestMask & m)) continue;
      g[best] = d; row[Math.floor(best / 9)] |= m; col[best % 9] |= m; box[b(best)] |= m;
      go();
      g[best] = 0; row[Math.floor(best / 9)] &= ~m; col[best % 9] &= ~m; box[b(best)] &= ~m;
    }
  };
  go();
  return count;
}

/** Deterministic puzzle with exactly one solution. Harder levels start with fewer given numbers. */
export function generatePuzzle(seed: string, level: number): { puzzle: number[]; solution: number[] } {
  const r = rng(seed), solution = solvedGrid(r), puzzle = solution.slice();
  const target = cluesForLevel(level);
  let clues = 81;
  for (const i of shuffle(Array.from({ length: 81 }, (_, k) => k), r)) {
    if (clues <= target) break;
    const keep = puzzle[i]!; puzzle[i] = 0;
    if (countSolutions(puzzle, 2) === 1) clues--; else puzzle[i] = keep;
  }
  return { puzzle, solution };
}
