import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { PoolClient } from 'pg';

export type Role = 'PLAYER' | 'VENUE_OWNER' | 'TOURNAMENT_ORGANIZER' | 'ADMIN';
export interface AccessClaims { sub: string; role: Role }

export function signAccessToken(userId: string, role: Role): string {
  return jwt.sign({ role }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: `${env.ACCESS_TOKEN_TTL_MIN}m`,
    algorithm: 'HS256',
  });
}
export function verifyAccessToken(token: string): AccessClaims {
  const p = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  return { sub: String(p.sub), role: p.role as Role };
}

export const hashToken = (t: string) => crypto.createHash('sha256').update(t).digest('hex');

export async function issueRefreshToken(client: PoolClient, userId: string, familyId?: string) {
  const token = crypto.randomBytes(48).toString('base64url');
  const family = familyId ?? crypto.randomUUID();
  const expires = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400_000);
  await client.query(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at) VALUES ($1,$2,$3,$4)`,
    [userId, family, hashToken(token), expires],
  );
  return { token, expires };
}
