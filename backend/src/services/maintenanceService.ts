import { pool } from '../config/db.js';

/**
 * Housekeeping so tables that only ever grow stay small and fast. Every statement deletes in bounded batches,
 * so it never holds a long lock or blocks real traffic. Safe to run on any schedule, from any server.
 */
async function deleteBatches(sql: string, maxRounds = 20): Promise<number> {
  let total = 0;
  for (let i = 0; i < maxRounds; i++) {
    const r = await pool.query(sql);
    total += r.rowCount ?? 0;
    if ((r.rowCount ?? 0) < 5000) break;
  }
  return total;
}

export async function purgeStale() {
  // Every login and every 15-minute token refresh adds a row; without this the table grows by millions per month.
  // Expired rows are useless. Revoked rows are kept 7 days (enough to spot a replayed stolen token), then dropped.
  const tokens = await deleteBatches(
    `DELETE FROM refresh_tokens WHERE id IN (
       SELECT id FROM refresh_tokens WHERE expires_at < now() OR revoked_at < now() - interval '7 days' LIMIT 5000)`);
  const notifications = await deleteBatches(
    `DELETE FROM notifications WHERE id IN (SELECT id FROM notifications WHERE created_at < now() - interval '90 days' LIMIT 5000)`);
  const puzzles = await deleteBatches(
    `DELETE FROM puzzle_attempts WHERE id IN (SELECT id FROM puzzle_attempts WHERE solved_at IS NULL AND started_at < now() - interval '7 days' LIMIT 5000)`);
  return { tokens, notifications, puzzles };
}
