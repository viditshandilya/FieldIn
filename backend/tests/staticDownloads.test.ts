import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSite } from '../src/utils/staticSite.js';

describe('static downloads', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  fs.mkdirSync(path.join(dir, 'downloads'));
  fs.writeFileSync(path.join(dir, 'downloads', 'fieldin.apk'), 'PK-fake');
  const site = loadSite(dir, 'https://example.test');

  it('serves the APK with the Android package type', () => {
    const e = site.get('/downloads/fieldin.apk');
    expect(e).toBeTruthy();
    expect(e!.type).toBe('application/vnd.android.package-archive');
  });

  it('caches the APK for an hour so new releases reach people quickly', () => {
    expect(site.get('/downloads/fieldin.apk')!.cache).toBe('public, max-age=3600');
  });
});
