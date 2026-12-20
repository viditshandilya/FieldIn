import { describe, it, expect } from 'vitest';
import { pool } from '../src/config/db.js';
import { rewardOwnerReferral } from '../src/services/rewardsService.js';
const add = async (n: string, by: string | null = null) => (await pool.query(`INSERT INTO users (email, mobile, password_hash, full_name, role, referred_by) VALUES ($1,$2,'x','T','PLAYER',$3) RETURNING id`, [`${n}${Date.now()}@t.in`, String(Math.floor(6e9 + Math.random() * 3e9)), by])).rows[0].id;
describe('owner referral', () => {
  it('pays the inviter once per owner', async () => {
    const inviter = await add('a'); const owner = await add('b', inviter);
    await rewardOwnerReferral(pool, owner); await rewardOwnerReferral(pool, owner);
    const r = await pool.query(`SELECT count(*)::int AS n FROM wallet_ledger WHERE user_id = $1`, [inviter]);
    expect(r.rows[0].n).toBe(1);
  });
});
