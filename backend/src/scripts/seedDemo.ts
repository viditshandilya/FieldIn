import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';
import { runMigrations } from '../utils/migrate.js';

// DEMO DATA ONLY. Every record is labelled "(demo)" so it is obvious it is not real. Safe to re-run.
// Usage: npm run seed:demo      Demo owner login: demo.owner@fieldin.test / DemoPass123
await runMigrations(false);
const hash = await bcrypt.hash('DemoPass123', 10);
const o = await pool.query(
  `INSERT INTO users (email, mobile, password_hash, full_name, role) VALUES ('demo.owner@fieldin.test','9000000001',$1,'Demo Owner (demo)','VENUE_OWNER')
   ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`, [hash]);
await pool.query(`INSERT INTO profiles (user_id, city, area) VALUES ($1,'Jaipur','Vaishali Nagar') ON CONFLICT DO NOTHING`, [o.rows[0].id]);
const venues: [string, string, string, number, string[]][] = [
  ['Green Arena Turf (demo)', 'Vaishali Nagar', 'Demo address, Vaishali Nagar', 120000, ['cricket', 'football']],
  ['Smash Court Badminton (demo)', 'Malviya Nagar', 'Demo address, Malviya Nagar', 40000, ['badminton', 'table-tennis']],
  ['Hoops Basketball Court (demo)', 'Mansarovar', 'Demo address, Mansarovar', 60000, ['basketball', 'volleyball']],
];
for (const [name, area, address, price, sports] of venues) {
  const ex = await pool.query(`SELECT id FROM venues WHERE name = $1`, [name]);
  if (ex.rowCount) continue;
  const v = await pool.query(`INSERT INTO venues (owner_id, name, description, city, area, address, price_paise, open_hour, close_hour, amenities, status)
    VALUES ($1,$2,'Demo listing for testing the booking flow.','Jaipur',$3,$4,$5,6,23,$6,'APPROVED') RETURNING id`, [o.rows[0].id, name, area, address, price, ['Floodlights', 'Parking', 'Washroom']]);
  await pool.query(`INSERT INTO venue_sports (venue_id, sport_id) SELECT $1, id FROM sports WHERE slug = ANY($2)`, [v.rows[0].id, sports]);
}
// Demo RVM codes for showing the Eco-Rewards screen (each works once, 25 coins). Never seeded in production.
if (process.env.NODE_ENV !== 'production') {
  for (const code of ['RVM-2026', 'RVM-2027', 'RVM-2028', 'RVM-2029', 'RVM-2030']) {
    await pool.query(`INSERT INTO rvm_codes (code, coins, batch) VALUES ($1, 25, 'demo') ON CONFLICT DO NOTHING`, [code]);
  }
  console.log('Demo machine codes added: RVM-2026 ... RVM-2030 (25 coins each, one use each).');
}
console.log('Demo venues added.');
await pool.end();
