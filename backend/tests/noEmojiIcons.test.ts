import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Icons are one inline SVG set (frontend/js/icons.js). Emoji, arrows and dingbats used as icons must not come back.
const root = path.resolve(__dirname, '../..');
const ICON_GLYPHS = /[\u{1F300}-\u{1FAFF}\u2190-\u21FF\u2600-\u27BF\u25A0-\u25FF\u2B00-\u2BFF]|\\u(2[1-7][0-9a-fA-F]{2}|2B[0-9a-fA-F]{2})|\\[0-9a-fA-F]*(1F[0-9A-F]{3}|2600|2190)/iu;

const files = (dir: string, ext: RegExp): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name), ext) : ext.test(e.name) ? [path.join(dir, e.name)] : []);

describe('no emoji or symbol icons', () => {
  const targets = [
    ...files(path.join(root, 'frontend/js'), /\.js$/),
    ...files(path.join(root, 'frontend'), /\.css$/).filter((f) => !f.includes('/js/')),
    path.join(root, 'backend/src/domain/engagement.ts'),
    path.join(root, 'scripts/build-dist.mjs'),
  ];
  for (const f of targets) {
    it(path.relative(root, f), () => {
      const bad = fs.readFileSync(f, 'utf8').split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => ICON_GLYPHS.test(l));
      expect(bad.map(([n, l]) => `${n}: ${l.trim().slice(0, 80)}`)).toEqual([]);
    });
  }

  it('badges are returned as icon names the frontend knows', () => {
    const names = fs.readFileSync(path.join(root, 'frontend/js/icons.js'), 'utf8');
    const badges = fs.readFileSync(path.join(root, 'backend/src/domain/engagement.ts'), 'utf8');
    for (const m of badges.matchAll(/icon: '([a-z-]+)'/g)) expect(names).toContain(`${m[1]}:`);
  });
});
