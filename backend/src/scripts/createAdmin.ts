import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';
import { runMigrations } from '../utils/migrate.js';

// Usage: npm run create-admin -- you@example.com 9876543210 "Your Name" "StrongPassw0rd"
const [email, mobile, name, password] = process.argv.slice(2);
if (!email || !mobile || !name || !password) { console.error('Usage: npm run create-admin -- <email> <mobile> "<full name>" "<password>"'); process.exit(1); }
if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) { console.error('Password needs 8+ characters with a letter and a number'); process.exit(1); }
await runMigrations(false);
const hash = await bcrypt.hash(password, 12);
const lower = email.toLowerCase();
// Works for a new person AND for an account that already exists (same email OR same mobile): it resets the password and makes the account an active admin.
const found = await pool.query(`SELECT id FROM users WHERE email = $1 OR mobile = $2 ORDER BY (email = $1) DESC LIMIT 1`, [lower, mobile]);
const r = found.rows[0]
  ? await pool.query(`UPDATE users SET email = $2, mobile = $3, password_hash = $4, role = 'ADMIN', status = 'ACTIVE', full_name = $5 WHERE id = $1 RETURNING id`, [found.rows[0].id, lower, mobile, hash, name])
  : await pool.query(`INSERT INTO users (email, mobile, password_hash, full_name, role) VALUES ($1,$2,$3,$4,'ADMIN') RETURNING id`, [lower, mobile, hash, name]);
console.log(found.rows[0] ? 'Existing account updated (password reset, now an active admin).' : 'New admin account created.');
await pool.query(`INSERT INTO profiles (user_id, city, area) VALUES ($1,'Jaipur','City Centre') ON CONFLICT DO NOTHING`, [r.rows[0].id]);
console.log(`Admin ready: ${email}`);
await pool.end();
