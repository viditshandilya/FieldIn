// Sign in with Google: verifies the ID token against Google's public keys (no extra dependency).
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { unauthorized } from '../utils/errors.js';

let cache: { keys: any[]; until: number } = { keys: [], until: 0 };
export async function verifyGoogleToken(token: string): Promise<{ email: string; name: string }> {
  const bad = () => unauthorized('Google sign-in failed. Please try again.');
  const [h, p, s] = token.split('.');
  if (!env.GOOGLE_CLIENT_ID || !s) throw bad();
  let head: any, body: any;
  try { head = JSON.parse(Buffer.from(h, 'base64url').toString()); body = JSON.parse(Buffer.from(p, 'base64url').toString()); } catch { throw bad(); }
  if (Date.now() > cache.until || !cache.keys.some((k) => k.kid === head.kid)) {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(5000) });
    if (!r.ok) throw bad();
    cache = { keys: ((await r.json()) as any).keys, until: Date.now() + 3_600_000 };
  }
  const jwk = cache.keys.find((k) => k.kid === head.kid);
  if (!jwk || head.alg !== 'RS256') throw bad();
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'));
  if (!ok || body.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(body.iss)
    || !(body.exp * 1000 > Date.now()) || body.email_verified !== true) throw bad();
  return { email: String(body.email).toLowerCase(), name: String(body.name || '') };
}
