import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Pool } from 'pg';
import { pool as defaultPool } from '../config/db.js';
const pool = defaultPool; // used by the CLI block at the bottom
import { env } from '../config/env.js';

const MIGRATION_LOCK = 727000;

export async function runMigrations(log = true, db: Pool = defaultPool): Promise<string[]> {
  // One dedicated connection holds a Postgres advisory lock for the whole run, so two servers booting at the same moment
  // (rolling deploy, autoscale) can never apply the same migration twice or crash-loop on a race.
  const lock = await db.connect();
  try {
    await lock.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    await lock.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const applied = new Set((await lock.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    const files = fs.readdirSync(env.MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    const ran: string[] = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(env.MIGRATIONS_DIR, file), 'utf8');
      try {
        await lock.query('BEGIN');
        await lock.query(sql);
        await lock.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file]);
        await lock.query('COMMIT');
        ran.push(file);
        if (log) console.log(`applied ${file}`);
      } catch (e) {
        await lock.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${(e as Error).message}`);
      }
    }
    if (log && ran.length === 0) console.log('database is up to date');
    return ran;
  } finally {
    await lock.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]).catch(() => {});
    lock.release();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  runMigrations()
    .then(() => pool.end())
    .catch((e) => { console.error(e.message); process.exit(1); });
}
