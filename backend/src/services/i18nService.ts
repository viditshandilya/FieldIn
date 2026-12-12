import fs from 'node:fs';
import path from 'node:path';
import { pool, tx } from '../config/db.js';
import { env } from '../config/env.js';
import { badRequest, notFound } from '../utils/errors.js';

// English and Hindi are built into the website. These are the other languages we can collect translations for.
export const LANGS: Record<string, string> = { ta: 'தமிழ்', te: 'తెలుగు', kn: 'ಕನ್ನಡ', ml: 'മലയാളം', mr: 'मराठी', gu: 'ગુજરાતી', bn: 'বাংলা', pa: 'ਪੰਜਾਬੀ', or: 'ଓଡ଼ିଆ', as: 'অসমীয়া', kok: 'कोंकणी' };
export const MIN_COVERAGE = 0.95; // a language can go live only when at least 95% of the text is translated

let source: { en: string; hi: string }[] | undefined;
export function sourceStrings() {
  if (!source) source = JSON.parse(fs.readFileSync(path.join(env.STATIC_DIR, 'i18n-source.json'), 'utf8')).strings;
  return source!;
}
function checkLang(lang: string) { if (!LANGS[lang]) throw notFound('Unknown language'); }
// Remove control characters; the website always shows text as plain text, never as HTML.
const clean = (s: string) => s.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();

export async function reviewedLanguages() {
  const r = await pool.query(`SELECT lang FROM translation_languages WHERE status = 'reviewed' ORDER BY lang`);
  return r.rows.map((x) => ({ code: x.lang as string, name: LANGS[x.lang] }));
}

export async function publicPack(lang: string) {
  checkLang(lang);
  const st = await pool.query(`SELECT 1 FROM translation_languages WHERE lang = $1 AND status = 'reviewed'`, [lang]);
  if (!st.rows[0]) throw notFound('Language not available');
  const r = await pool.query(`SELECT source, value FROM translations WHERE lang = $1`, [lang]);
  return Object.fromEntries(r.rows.map((x) => [x.source, x.value]));
}

export async function summary() {
  const total = sourceStrings().length;
  const rows = (await pool.query(
    `SELECT l.lang, l.status, l.reviewer_name, l.reviewed_at, (SELECT COUNT(*)::int FROM translations t WHERE t.lang = l.lang) AS done FROM translation_languages l`)).rows;
  const by = new Map(rows.map((x) => [x.lang, x]));
  return Object.keys(LANGS).map((code) => {
    const x = by.get(code);
    return { code, name: LANGS[code], status: (x?.status ?? 'draft') as string, translated: x?.done ?? 0, total, reviewerName: x?.reviewer_name ?? null, reviewedAt: x?.reviewed_at ?? null };
  });
}

export async function exportRows(lang: string) {
  checkLang(lang);
  const r = await pool.query(`SELECT source, value FROM translations WHERE lang = $1`, [lang]);
  const have = new Map(r.rows.map((x) => [x.source, x.value]));
  return sourceStrings().map((s) => ({ en: s.en, hi: s.hi, value: have.get(s.en) ?? '' }));
}

/** Saves corrected strings as DRAFT. If the language was live, it goes back to draft until someone reviews it again. */
/**
 * A file saved in the wrong encoding (Excel's plain "CSV", or an old Notepad save) turns every Tamil / Hindi letter into a literal "?".
 * That text is destroyed and cannot be repaired, so it must never be stored. A value that is mostly "?" is garbled.
 */
export const isGarbled = (v: string) => {
  const s = v.replace(/\s/g, ''), q = (s.match(/\?/g) ?? []).length;
  return q >= 3 && q * 2 > s.length;
};

export async function importRows(adminId: string, lang: string, rows: { en: string; value: string }[]) {
  checkLang(lang);
  const filled = rows.filter((r) => clean(r.value));
  const bad = filled.filter((r) => isGarbled(clean(r.value))).length;
  if (bad > 0 && bad * 5 >= filled.length) throw badRequest(`This file lost its letters when it was saved: ${bad} of ${filled.length} texts are just question marks. Nothing was saved. Save the file as "CSV UTF-8" (in Excel) or download it as .csv from Google Sheets, then upload it again.`);
  const known = new Set(sourceStrings().map((s) => s.en));
  let saved = 0, unknown = 0, empty = 0;
  await tx(async (c) => {
    await c.query(`INSERT INTO translation_languages (lang) VALUES ($1) ON CONFLICT DO NOTHING`, [lang]);
    for (const row of rows) {
      const core = clean(row.value);
      // keep the same leading/trailing space as the English text (e.g. " per hour"), so words never stick together on screen
      const value = core ? (/^\s/.test(row.en) ? ' ' : '') + core + (/\s$/.test(row.en) ? ' ' : '') : '';
      if (!known.has(row.en)) { unknown++; continue; }
      if (!value || isGarbled(value)) { empty++; continue; }
      await c.query(
        `INSERT INTO translations (lang, source, value, updated_by) VALUES ($1,$2,$3,$4)
         ON CONFLICT (lang, source) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [lang, row.en, value, adminId]);
      saved++;
    }
    await c.query(`UPDATE translation_languages SET status = 'draft', reviewed_at = NULL, reviewed_by = NULL, reviewer_name = NULL, updated_at = now() WHERE lang = $1`, [lang]);
  });
  return { saved, unknown, empty };
}

export async function markReviewed(adminId: string, lang: string, reviewerName: string) {
  checkLang(lang);
  const total = sourceStrings().length;
  const r = await pool.query(`SELECT COUNT(*)::int AS n FROM translations WHERE lang = $1`, [lang]);
  const done = r.rows[0].n as number;
  if (done < Math.ceil(total * MIN_COVERAGE)) throw badRequest(`Only ${done} of ${total} texts are translated. At least ${Math.ceil(total * MIN_COVERAGE)} are needed before this language can go live.`);
  await pool.query(
    `INSERT INTO translation_languages (lang, status, reviewer_name, reviewed_by, reviewed_at) VALUES ($1,'reviewed',$2,$3,now())
     ON CONFLICT (lang) DO UPDATE SET status = 'reviewed', reviewer_name = $2, reviewed_by = $3, reviewed_at = now(), updated_at = now()`,
    [lang, reviewerName, adminId]);
  return { status: 'reviewed' };
}
export async function hide(lang: string) {
  checkLang(lang);
  await pool.query(`UPDATE translation_languages SET status = 'draft', updated_at = now() WHERE lang = $1`, [lang]);
  return { status: 'draft' };
}
