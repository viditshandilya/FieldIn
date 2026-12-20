import { pool } from '../config/db.js';
import { runMigrations } from '../utils/migrate.js';
import { generateRvmCodes, RVM_DEFAULT_COINS } from '../services/rvmService.js';

// Usage: npm run rvm-codes -- 50            (50 codes, 25 coins each)
//        npm run rvm-codes -- 50 40 "Jaipur Junction Dec"   (50 codes, 40 coins each, batch label)
const [countArg, coinsArg, batch] = process.argv.slice(2);
const count = Number(countArg), coins = coinsArg ? Number(coinsArg) : RVM_DEFAULT_COINS;
if (!countArg || !Number.isInteger(count)) { console.error('Usage: npm run rvm-codes -- <how many> [coins each] ["batch label"]'); process.exit(1); }
await runMigrations(false);
const out = await generateRvmCodes(null, count, coins, batch);
console.log(`Made ${out.codes.length} codes worth ${out.coins} coins each${out.batch ? ` (batch: ${out.batch})` : ''}. Print them on the machine receipts:\n`);
console.log(out.codes.join('\n'));
await pool.end();
