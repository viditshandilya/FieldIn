import type { Pool, PoolClient } from 'pg';
type Q = Pick<Pool | PoolClient, 'query'>;

export async function notify(q: Q, userId: string, type: string, title: string, body = '', data: Record<string, unknown> = {}) {
  await q.query(`INSERT INTO notifications (user_id, type, title, body, data) VALUES ($1,$2,$3,$4,$5)`,
    [userId, type, title.slice(0, 120), body.slice(0, 300), JSON.stringify(data)]);
}
