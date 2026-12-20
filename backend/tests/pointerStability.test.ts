import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Regression: .card:hover / :active used to lift and tilt the card, so a button inside moved between mouse-down and mouse-up.
const css = readFileSync(join(__dirname, '../../frontend/design.css'), 'utf8');

describe('cards keep still under the pointer', () => {
  it('has no transform on hover or press for generic cards', () => {
    expect(css).toMatch(/\.card:hover,\.card:active[^{]*\{transform:none\}/);
  });
  it('cancels the press transform on clickable tiles', () => {
    expect(css).toMatch(/\.venue-card:active[^{]*\{transform:none\}/);
  });
});
