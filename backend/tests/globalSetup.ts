import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

// Rebuilds the test database schema from the migration files before each run.
export default async function setup() {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://fieldin:fieldin_dev@localhost:5432/fieldin_test';
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  const dir = path.resolve(__dirname, '../../database/migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
  }
  await client.end();
}
