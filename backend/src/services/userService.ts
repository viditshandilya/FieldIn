import type { PoolClient } from 'pg';
import { pool, tx } from '../config/db.js';
import { badRequest, notFound } from '../utils/errors.js';

export async function setUserSports(client: Pick<PoolClient, 'query'>, userId: string, slugs: string[]) {
  const unique = [...new Set(slugs)];
  await client.query(`DELETE FROM profile_sports WHERE user_id = $1`, [userId]);
  if (!unique.length) return;
  const r = await client.query(`SELECT id, slug FROM sports WHERE slug = ANY($1) AND is_active`, [unique]);
  if (r.rowCount !== unique.length) {
    const found = new Set(r.rows.map((x) => x.slug));
    throw badRequest(`Unknown sport: ${unique.filter((s) => !found.has(s)).join(', ')}`);
  }
  await client.query(
    `INSERT INTO profile_sports (user_id, sport_id) SELECT $1, UNNEST($2::smallint[])`,
    [userId, r.rows.map((x) => x.id)]);
}

export async function getUserById(id: string) {
  const r = await pool.query(
    `SELECT u.id, u.email, u.mobile, u.full_name, u.role, u.status, u.created_at, u.referral_code, u.email_verified_at, u.preferred_language,
            p.avatar_url, p.bio, p.city, p.area, p.skill_level, p.preferred_position,
            p.playing_style, p.availability, p.gender,
            COALESCE((SELECT array_agg(s.slug ORDER BY s.name) FROM profile_sports ps
                      JOIN sports s ON s.id = ps.sport_id WHERE ps.user_id = u.id), '{}') AS sports
     FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`, [id]);
  const x = r.rows[0];
  if (!x) throw notFound('User not found');
  return {
    id: x.id, email: x.email, mobile: x.mobile, fullName: x.full_name, role: x.role, status: x.status,
    gender: (x.gender ?? null) as 'FEMALE' | 'MALE' | 'OTHER' | null, createdAt: x.created_at, emailVerified: true, language: x.preferred_language as string | null, referralCode: x.referral_code, avatarUrl: x.avatar_url, bio: x.bio, city: x.city, area: x.area,
    skillLevel: x.skill_level, preferredPosition: x.preferred_position, playingStyle: x.playing_style,
    availability: x.availability, sports: x.sports as string[],
  };
}

export async function updateProfile(userId: string, patch: Record<string, any>) {
  await tx(async (c) => {
    if (patch.fullName !== undefined) await c.query(`UPDATE users SET full_name = $2 WHERE id = $1`, [userId, patch.fullName]);
    const map: Record<string, string> = {
      bio: 'bio', city: 'city', area: 'area', avatarUrl: 'avatar_url', skillLevel: 'skill_level',
      preferredPosition: 'preferred_position', playingStyle: 'playing_style', gender: 'gender',
    };
    const sets: string[] = []; const vals: unknown[] = [userId];
    for (const [k, col] of Object.entries(map)) {
      if (patch[k] !== undefined) { vals.push(patch[k]); sets.push(`${col} = $${vals.length}`); }
    }
    if (patch.availability !== undefined) { vals.push(JSON.stringify(patch.availability)); sets.push(`availability = $${vals.length}::jsonb`); }
    if (sets.length) await c.query(`UPDATE profiles SET ${sets.join(', ')} WHERE user_id = $1`, vals);
    if (patch.sports !== undefined) await setUserSports(c, userId, patch.sports);
  });
  return getUserById(userId);
}

export async function listSports() {
  const r = await pool.query(`SELECT id, slug, name, team_size FROM sports WHERE is_active ORDER BY name`);
  return r.rows.map((s) => ({ id: s.id, slug: s.slug, name: s.name, teamSize: s.team_size }));
}

/** Save the person's language. Only English, Hindi or a language a native speaker has reviewed is accepted. */
export async function setLanguage(userId: string, language: string) {
  const { reviewedLanguages } = await import('./i18nService.js');
  const ok = language === 'en' || language === 'hi' || (await reviewedLanguages()).some((l) => l.code === language);
  if (!ok) throw badRequest('That language is not available yet');
  await pool.query(`UPDATE users SET preferred_language = $2 WHERE id = $1`, [userId, language]);
  return { language };
}
