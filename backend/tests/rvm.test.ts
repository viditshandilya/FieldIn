import { describe, it, expect, afterAll } from 'vitest';
import { api, bearer, makeAdmin, registerUser } from './helpers.js';
import { pool } from '../src/config/db.js';
import { newRvmCode, normaliseRvmCode, RVM_DAILY_LIMIT } from '../src/services/rvmService.js';

afterAll(async () => { await pool.end(); });

const wallet = async (token: string) => (await api().get('/api/rewards/wallet').set(bearer(token))).body;
const redeem = (token: string, code: string) => api().post('/api/rewards/rvm').set(bearer(token)).send({ code });
async function seedCode(coins = 25) {
  const code = newRvmCode();
  await pool.query(`INSERT INTO rvm_codes (code, coins, batch) VALUES ($1,$2,'test')`, [code, coins]);
  return code;
}

describe('Eco-Rewards: public machine (RVM) codes', () => {
  it('generates codes in the expected shape, all different', () => {
    const codes = new Set(Array.from({ length: 500 }, newRvmCode));
    expect(codes.size).toBe(500);
    for (const c of codes) expect(c).toMatch(/^RVM-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('normalises case and spaces', () => {
    expect(normaliseRvmCode(' rvm-7kq2 -m9xa ')).toBe('RVM-7KQ2-M9XA');
  });

  it('adds the coins live to the wallet and says how many', async () => {
    const u = await registerUser(); const code = await seedCode(25);
    const before = (await wallet(u.accessToken)).coins;
    const res = await redeem(u.accessToken, code);
    expect(res.status).toBe(200);
    expect(res.body.coinsAdded).toBe(25);
    expect(res.body.coins).toBe(before + 25);
    expect((await wallet(u.accessToken)).coins).toBe(before + 25);
    expect((await wallet(u.accessToken)).ledger[0]).toMatchObject({ delta: 25 });
  });

  it('accepts the code typed in lower case with spaces', async () => {
    const u = await registerUser(); const code = await seedCode();
    const res = await redeem(u.accessToken, ' ' + code.toLowerCase() + ' ');
    expect(res.status).toBe(200);
  });

  it('works only once: a second try, by anyone, is refused and adds nothing', async () => {
    const a = await registerUser(), b = await registerUser(); const code = await seedCode();
    expect((await redeem(a.accessToken, code)).status).toBe(200);
    const again = await redeem(a.accessToken, code);
    expect(again.status).toBe(409); expect(again.body.error?.code ?? again.body.code).toBe('RVM_USED');
    expect((await redeem(b.accessToken, code)).status).toBe(409);
    expect((await wallet(a.accessToken)).coins).toBe(25);
    expect((await wallet(b.accessToken)).coins).toBe(0);
  });

  it('rejects a code that does not exist', async () => {
    const u = await registerUser();
    const res = await redeem(u.accessToken, 'RVM-NOPE-NOPE');
    expect(res.status).toBe(400);
    expect((await wallet(u.accessToken)).coins).toBe(0);
  });

  it('rejects odd characters before touching the database', async () => {
    const u = await registerUser();
    expect((await redeem(u.accessToken, "RVM'; DROP TABLE users;--")).status).toBe(400);
  });

  it('needs a login', async () => {
    expect((await api().post('/api/rewards/rvm').send({ code: 'RVM-AAAA-BBBB' })).status).toBe(401);
  });

  it('two people racing for the same code: exactly one wins', async () => {
    const a = await registerUser(), b = await registerUser(); const code = await seedCode();
    const [ra, rb] = await Promise.all([redeem(a.accessToken, code), redeem(b.accessToken, code)]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const total = (await wallet(a.accessToken)).coins + (await wallet(b.accessToken)).coins;
    expect(total).toBe(25);
  });

  it(`stops after ${RVM_DAILY_LIMIT} codes in one day`, async () => {
    const u = await registerUser();
    for (let i = 0; i < RVM_DAILY_LIMIT; i++) expect((await redeem(u.accessToken, await seedCode())).status).toBe(200);
    const sixth = await redeem(u.accessToken, await seedCode());
    expect(sixth.status).toBe(429);
    expect((await wallet(u.accessToken)).coins).toBe(25 * RVM_DAILY_LIMIT);
  });

  it('admin can make a batch; ordinary users cannot; the new codes work', async () => {
    const user = await registerUser();
    expect((await api().post('/api/admin/rvm-codes').set(bearer(user.accessToken)).send({ count: 3 })).status).toBe(403);
    const admin = await makeAdmin();
    const made = await api().post('/api/admin/rvm-codes').set(bearer(admin.accessToken)).send({ count: 3, coins: 40, batch: 'Jaipur Junction' });
    expect(made.status).toBe(200);
    expect(made.body.codes).toHaveLength(3); expect(new Set(made.body.codes).size).toBe(3);
    const res = await redeem(user.accessToken, made.body.codes[0]);
    expect(res.body.coinsAdded).toBe(40);
    const st = await api().get('/api/admin/rvm-codes').set(bearer(admin.accessToken));
    expect(st.body.redeemed).toBeGreaterThanOrEqual(1);
  });

  it('refuses silly batch sizes', async () => {
    const admin = await makeAdmin();
    expect((await api().post('/api/admin/rvm-codes').set(bearer(admin.accessToken)).send({ count: 0 })).status).toBe(400);
    expect((await api().post('/api/admin/rvm-codes').set(bearer(admin.accessToken)).send({ count: 501 })).status).toBe(400);
  });
});
