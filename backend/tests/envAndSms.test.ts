import { describe, it, expect } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { isDisposableEmail } from '../src/utils/disposableEmail.js';
import { ConsoleSmsProvider, getSmsProvider } from '../src/providers/sms.js';
import { api, newUserPayload } from './helpers.js';

describe('friendly env errors', () => {
  it('names each missing variable and shows the command to make a secret', () => {
    const r = spawnSync(process.execPath, ['--import', 'tsx', '-e', "import('./src/config/env.ts')"], {
      cwd: path.resolve(__dirname, '..'), encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'development', DATABASE_URL: '', JWT_ACCESS_SECRET: '' } as any,
    });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('DATABASE_URL: is MISSING');
    expect(r.stderr).toContain('JWT_ACCESS_SECRET: is MISSING');
    expect(r.stderr).toContain('randomBytes(48)');
    expect(r.stderr).toContain('.env.example');
    expect(r.stderr).not.toMatch(/Required\b/);
  });
});

describe('disposable emails', () => {
  it('detects listed domains and their sub-domains', () => {
    expect(isDisposableEmail('a@mailinator.com')).toBe(true);
    expect(isDisposableEmail('A@x.Yopmail.com')).toBe(true);
    expect(isDisposableEmail('a@gmail.com')).toBe(false);
    expect(isDisposableEmail('a@notmailinator.com')).toBe(false);
  });
  it('rejects signup with a throwaway email', async () => {
    const res = await api().post('/api/auth/register').send(newUserPayload({ email: `x${Date.now()}@mailinator.com` }));
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/real email/i);
  });
});

describe('SmsProvider', () => {
  it('defaults to the console driver and sends without error', async () => {
    const p = getSmsProvider();
    expect(p).toBeInstanceOf(ConsoleSmsProvider);
    await expect(p.send('+919876543210', 'Your FieldIn code is 123456')).resolves.toBeUndefined();
  });
});
