import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSite } from '../src/utils/staticSite.js';

describe('demo notice', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><body><main>x</main></body></html>');
  it('is in the first HTML only when payments are simulated', () => {
    const on = loadSite(dir, 'https://example.test', { demo: true }).get('/')!.plain.toString();
    const off = loadSite(dir, 'https://example.test', { demo: false }).get('/')!.plain.toString();
    expect(on).toContain('class="demo-notice"');
    expect(off).not.toContain('demo-notice');
  });
  it('is dismissible, uses an SVG icon and no emoji', () => {
    const html = loadSite(dir, 'https://example.test', { demo: true }).get('/')!.plain.toString();
    expect(html).toContain('class="dn-close"');
    expect(html).toContain('aria-label="Dismiss demo notice"');
    expect(html).toContain('<svg');
    expect(html).not.toContain('<details'); // the site's global details styles would leak into the notice
    expect(/\p{Extended_Pictographic}/u.test(html)).toBe(false);
  });
});
