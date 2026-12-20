import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const jsDir = path.resolve(__dirname, '../../frontend/js');

describe('CSP guard: the page must not need inline <style> blocks', () => {
  it('no frontend script injects a <style> element', () => {
    const offenders = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js') && /createElement\(['"]style['"]\)/.test(fs.readFileSync(path.join(jsDir, f), 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('field() links each label to its control', () => {
    const core = fs.readFileSync(path.join(jsDir, 'core.js'), 'utf8');
    expect(core).toMatch(/lab\.htmlFor\s*=\s*ctl\.id/);
  });
});
