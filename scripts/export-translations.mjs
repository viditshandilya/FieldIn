// Writes translations/translation-template.csv for native-speaker translators.
// Columns: English (source) | Hindi (reference, already reviewed) | Tamil | Telugu | Marathi (blank, to be filled).
// When a column is filled, add it as a pack in frontend/js/i18n.js (PACKS = { hi, ta, ... }). A language is shown to users only once its pack exists.
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../frontend/js/i18n.js', import.meta.url), 'utf8');
const start = src.indexOf('const hi = {'), end = src.indexOf('\n};', start);
const hi = new Function('return ' + src.slice(start + 'const hi = '.length, end + 2))();
const q = (s) => '"' + String(s ?? '').replace(/"/g, '""') + '"';
const rows = [['English', 'Hindi (reference)', 'Tamil', 'Telugu', 'Marathi'].map(q).join(',')];
// Server-error strings live in i18n-errors.js (Object.assign(PACKS.hi, { ... })); include them so translators see them too.
const errSrc = fs.readFileSync(new URL('../frontend/js/i18n-errors.js', import.meta.url), 'utf8');
const eStart = errSrc.indexOf('Object.assign(PACKS.hi, {'), eEnd = errSrc.lastIndexOf('});');
Object.assign(hi, new Function('return ' + errSrc.slice(eStart + 'Object.assign(PACKS.hi, '.length, eEnd + 1))());
for (const [en, h] of Object.entries(hi)) rows.push([en, h, '', '', ''].map(q).join(','));
fs.mkdirSync(new URL('../translations/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../translations/translation-template.csv', import.meta.url), '\ufeff' + rows.join('\n') + '\n');
fs.writeFileSync(new URL('../frontend/i18n-source.json', import.meta.url), JSON.stringify({ strings: Object.entries(hi).map(([en, h]) => ({ en, hi: h })) }));
console.log(`wrote ${rows.length - 1} strings`);
