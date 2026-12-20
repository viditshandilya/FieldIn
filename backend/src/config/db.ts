import pg from 'pg';
import { env, isTest } from './env.js';

pg.types.setTypeParser(20, (v) => parseInt(v, 10));   // int8 -> number
pg.types.setTypeParser(1700, (v) => parseFloat(v));    // numeric -> number
pg.types.setTypeParser(1082, (v) => v);            // date -> 'YYYY-MM-DD' text, so the day never shifts with the server's timezone (a Date object did)

const connectionString = isTest && env.TEST_DATABASE_URL ? env.TEST_DATABASE_URL : env.DATABASE_URL;
export const pool = new pg.Pool({
  connectionString, max: env.DB_POOL_MAX,
  idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000, // fail fast instead of piling up when the DB is saturated
  statement_timeout: 15_000,                                  // a runaway query can never hold a connection forever
});
pool.on('error', (e) => console.error('idle pg client error', e.message)); // a DB blip must not crash the process

export async function tx<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
