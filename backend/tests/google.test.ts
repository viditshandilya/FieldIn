import { describe, it, expect, vi } from 'vitest';
import crypto from 'node:crypto';
process.env.GOOGLE_CLIENT_ID = 'cid';
const { verifyGoogleToken } = await import('../src/services/googleService.js');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k' }] })));
const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (over: object = {}) => {
  const d = `${enc({ alg: 'RS256', kid: 'k' })}.${enc({ aud: 'cid', iss: 'accounts.google.com', exp: Date.now() / 1000 + 60, email: 'A@x.com', email_verified: true, ...over })}`;
  return `${d}.${crypto.sign('RSA-SHA256', Buffer.from(d), privateKey).toString('base64url')}`;
};
describe('Google token', () => {
  it('accepts a valid token', async () => expect((await verifyGoogleToken(token())).email).toBe('a@x.com'));
  it.each([{ aud: 'other' }, { exp: 1 }, { email_verified: false }, { iss: 'evil' }])('rejects %o', async (o) => { await expect(verifyGoogleToken(token(o))).rejects.toThrow(); });
});
