import { describe, it, expect, beforeAll } from 'vitest';
import { api, registerUser, makeAdmin, bearer } from './helpers.js';
import { sourceStrings, MIN_COVERAGE } from '../src/services/i18nService.js';

let admin: any, player: any;
const fill = (n: number, prefix = 'ta:') => sourceStrings().slice(0, n).map((s) => ({ en: s.en, value: prefix + s.hi }));
async function importAll(lang: string, rows: { en: string; value: string }[]) {
  for (let i = 0; i < rows.length; i += 100) {
    const r = await api().post(`/api/admin/i18n/${lang}/import`).set(bearer(admin.accessToken)).send({ rows: rows.slice(i, i + 100) });
    if (r.status !== 200) console.log('IMPORT FAIL', r.status, JSON.stringify(r.body).slice(0,300));
    expect(r.status).toBe(200);
  }
}
beforeAll(async () => { admin = await makeAdmin(); player = await registerUser(); });

describe('languages: draft until a native speaker has reviewed', () => {
  it('has a source list of strings to translate', () => { expect(sourceStrings().length).toBeGreaterThan(300); });

  it('shows no extra language to the public at the start', async () => {
    const r = await api().get('/api/i18n/languages');
    expect(r.status).toBe(200);
    expect(r.body.languages).toEqual([]);
  });

  it('only admins can use the language admin screens (no role escalation)', async () => {
    expect((await api().get('/api/admin/i18n')).status).toBe(401);
    expect((await api().get('/api/admin/i18n').set(bearer(player.accessToken))).status).toBe(403);
    expect((await api().post('/api/admin/i18n/ta/import').set(bearer(player.accessToken)).send({ rows: fill(1) })).status).toBe(403);
    expect((await api().post('/api/admin/i18n/ta/review').set(bearer(player.accessToken)).send({ reviewerName: 'Hacker' })).status).toBe(403);
  });

  it('exports every string with the Hindi reference for the translator', async () => {
    const r = await api().get('/api/admin/i18n/ta/export').set(bearer(admin.accessToken));
    expect(r.status).toBe(200);
    expect(r.body.rows.length).toBe(sourceStrings().length);
    expect(r.body.rows[0]).toHaveProperty('hi');
    expect(r.body.rows[0].value).toBe('');
  });

  it('rejects unknown languages, built-in languages and bad payloads', async () => {
    for (const code of ['xx', 'en', 'hi']) expect((await api().get(`/api/admin/i18n/${code}/export`).set(bearer(admin.accessToken))).status).toBe(404);
    expect((await api().post('/api/admin/i18n/ta/import').set(bearer(admin.accessToken)).send({ rows: [] })).status).toBe(400);
    expect((await api().post('/api/admin/i18n/ta/import').set(bearer(admin.accessToken)).send({ rows: [{ en: 'a', value: 'x'.repeat(501) }] })).status).toBe(400);
  });

  it('imported strings stay hidden (draft); the pack is not served', async () => {
    await importAll('ta', fill(50));
    expect((await api().get('/api/i18n/ta')).status).toBe(404);
    expect((await api().get('/api/i18n/languages')).body.languages).toEqual([]);
    const s = (await api().get('/api/admin/i18n').set(bearer(admin.accessToken))).body.languages.find((x: any) => x.code === 'ta');
    expect(s).toMatchObject({ status: 'draft', translated: 50 });
  });

  it('ignores unknown source text and empty values, and removes control characters', async () => {
    const first = sourceStrings()[0];
    const r = await api().post('/api/admin/i18n/ta/import').set(bearer(admin.accessToken)).send({ rows: [{ en: 'not a real string', value: 'x' }, { en: sourceStrings()[1].en, value: '  ' }, { en: first.en, value: 'ok\u0000\u0007 text' }] });
    expect(r.body).toEqual({ saved: 1, unknown: 1, empty: 1 });
    const ex = (await api().get('/api/admin/i18n/ta/export').set(bearer(admin.accessToken))).body.rows[0];
    expect(ex.value).toBe('ok text');
  });

  it('refuses a file whose letters were turned into question marks (wrong save encoding) and stores nothing', async () => {
    const all = sourceStrings();
    const before = (await api().get('/api/admin/i18n/ta/export').set(bearer(admin.accessToken))).body.rows.filter((x: any) => x.value).length;
    const rows = all.slice(0, 40).map((s) => ({ en: s.en, value: '????? ???? ??????' }));
    const r = await api().post('/api/admin/i18n/ta/import').set(bearer(admin.accessToken)).send({ rows });
    expect(r.status).toBe(400);
    expect(r.body.error?.message ?? r.body.message).toMatch(/question marks/);
    const after = (await api().get('/api/admin/i18n/ta/export').set(bearer(admin.accessToken))).body.rows.filter((x: any) => x.value).length;
    expect(after).toBe(before);
  });
  it('a real "?" in a translated question is fine', async () => {
    const first = sourceStrings()[0];
    const r = await api().post('/api/admin/i18n/ta/import').set(bearer(admin.accessToken)).send({ rows: [{ en: first.en, value: 'எப்படி இருக்கிறீர்கள்?' }] });
    expect(r.status).toBe(200); expect(r.body.saved).toBe(1);
  });

  it('cannot go live with too few translations', async () => {
    const r = await api().post('/api/admin/i18n/ta/review').set(bearer(admin.accessToken)).send({ reviewerName: 'Meena K' });
    expect(r.status).toBe(400);
    expect(r.body.error?.message ?? r.body.message).toMatch(/needed before this language can go live/);
    expect((await api().get('/api/i18n/ta')).status).toBe(404);
  });

  it('goes live after the reviewer name is recorded and enough text is translated', async () => {
    const all = sourceStrings();
    await importAll('ta', all.slice(0, Math.ceil(all.length * MIN_COVERAGE)).map((s) => ({ en: s.en, value: 'ta:' + s.hi })));
    expect((await api().post('/api/admin/i18n/ta/review').set(bearer(admin.accessToken)).send({})).status).toBe(400); // name is required
    const ok = await api().post('/api/admin/i18n/ta/review').set(bearer(admin.accessToken)).send({ reviewerName: 'Meena K' });
    expect(ok.status).toBe(200);
    const langs = (await api().get('/api/i18n/languages')).body.languages;
    expect(langs).toEqual([{ code: 'ta', name: 'தமிழ்' }]);
    const pack = await api().get('/api/i18n/ta');
    expect(pack.status).toBe(200);
    expect(pack.body[all[2].en]).toBe('ta:' + all[2].hi);
    expect((await api().get('/api/i18n/te')).status).toBe(404); // other draft languages stay hidden
  });

  it('a new import puts a live language back to draft until it is reviewed again', async () => {
    const r = await api().post('/api/admin/i18n/ta/import').set(bearer(admin.accessToken)).send({ rows: fill(1, 'fixed:') });
    expect(r.status).toBe(200);
    expect((await api().get('/api/i18n/ta')).status).toBe(404);
  });

  it('admin can hide a live language at any time', async () => {
    await api().post('/api/admin/i18n/ta/review').set(bearer(admin.accessToken)).send({ reviewerName: 'Meena K' });
    expect((await api().get('/api/i18n/ta')).status).toBe(200);
    expect((await api().post('/api/admin/i18n/ta/hide').set(bearer(admin.accessToken))).status).toBe(200);
    expect((await api().get('/api/i18n/ta')).status).toBe(404);
  });
});

describe('language saved on the account', () => {
  it('saves English/Hindi and shows it on the profile', async () => {
    const u = await registerUser();
    expect((await api().get('/api/users/me').set(bearer(u.accessToken))).body.user.language).toBeNull();
    const r = await api().put('/api/users/me/language').set(bearer(u.accessToken)).send({ language: 'hi' });
    expect(r.status).toBe(200);
    expect((await api().get('/api/users/me').set(bearer(u.accessToken))).body.user.language).toBe('hi');
  });
  it('refuses a language that is not live yet, or junk', async () => {
    const u = await registerUser();
    expect((await api().put('/api/users/me/language').set(bearer(u.accessToken)).send({ language: 'te' })).status).toBe(400);
    expect((await api().put('/api/users/me/language').set(bearer(u.accessToken)).send({ language: '<script>' })).status).toBe(400);
  });
  it('needs a login, and one user cannot change another user\'s language', async () => {
    expect((await api().put('/api/users/me/language').send({ language: 'hi' })).status).toBe(401);
    const a = await registerUser(); const b = await registerUser();
    await api().put('/api/users/me/language').set(bearer(a.accessToken)).send({ language: 'hi' });
    expect((await api().get('/api/users/me').set(bearer(b.accessToken))).body.user.language).toBeNull();
  });
});

describe('Marathi first draft file', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const text: string = fs.readFileSync(path.resolve(__dirname, '../../translations/marathi-FIRST-DRAFT.csv'), 'utf8').replace(/^\ufeff/, '');
  // Minimal RFC 4180 reader: quoted fields, doubled quotes unescaped.
  const parseCsv = (t: string) => { const out: string[][] = []; let row: string[] = [], f = '', q = false;
    for (let i = 0; i < t.length; i++) { const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { row.push(f); f = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; if (row.length > 1 || row[0] !== '') out.push(row); row = []; }
      else f += ch; }
    if (f || row.length) { row.push(f); out.push(row); } return out; };
  const rows = parseCsv(text).slice(1).map((c) => ({ en: c[0], value: c[2] }));
  it('has one Marathi text for every source text, in the same order', () => {
    const src = sourceStrings();
    expect(rows.length).toBe(src.length);
    expect(rows.every((r, i) => r.en === src[i].en && r.value.trim().length > 0)).toBe(true);
  });
  it('keeps the space at the start/end of texts like " per hour"', async () => {
    const lang = 'mr';
    await importAll(lang, rows);
    const ex = (await api().get(`/api/admin/i18n/${lang}/export`).set(bearer(admin.accessToken))).body.rows;
    const perHour = ex.find((r: any) => r.en === ' per hour');
    expect(perHour.value.startsWith(' ')).toBe(true);
    expect(ex.find((r: any) => r.en === 'New here? ').value.endsWith(' ')).toBe(true);
    expect(ex.filter((r: any) => !r.value).length).toBe(0);
  });
});
