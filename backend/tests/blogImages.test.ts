import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Every /blog-img/... file that a built page links to must exist in dist/, or the image 404s in production.
const root = path.resolve(__dirname, '../..');
const dist = path.join(root, 'dist');

describe.skipIf(!fs.existsSync(dist))('blog images ship in dist', () => {
  it('every linked /blog-img file exists', () => {
    const missing = new Set<string>();
    for (const f of fs.readdirSync(dist).filter((n) => /^blog.*\.html$/.test(n))) {
      const html = fs.readFileSync(path.join(dist, f), 'utf8');
      for (const m of html.matchAll(/(?:src|content)="(?:https?:\/\/[^"/]+)?(\/blog-img\/[^"?#]+)"/g)) {
        if (!fs.existsSync(path.join(dist, m[1]))) missing.add(m[1]);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
