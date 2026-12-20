# v26 — logo-true colour theme + contrast fixes (frontend only)

Source of truth: `frontend/logo-mark.png` → mint #52E979 → teal #01D3CD → sky #39AFE3 on deep navy.

## Changed files
- `frontend/styles.css` — final "v26" layer appended (tokens for light AND dark, buttons, hero, focus ring, brand wordmark)
- `frontend/landing.css` — sport landing pages: hero uses shared `--hero-bg`; alternate sections/cards/links use theme tokens (were hard-coded white)
- `frontend/js/pages-booking.js` — hero proof line colour #4ADE80 → #52E979
- `frontend/sw.js` — cache bumped to `fieldin-v26` so returning visitors get the new CSS

## Bugs fixed
1. Dark mode: a later `:root` reset `--ink/--muted/--line` to LIGHT values → headings, card text, labels were dark-on-dark (1.05:1). 75 failing text styles → 0.
2. Dark mode: white text on bright-green buttons/chips/slots (2.5:1) → dark ink on logo gradient.
3. Sport landing pages in dark mode: white section band with dark cards → theme-aware.
4. Palette drift: v25 forest-green + lime (#C8F03C) + cream bg is not in the logo → mint/teal/sky + cool mint-white bg.
5. "In" in the wordmark was #0F7A48 on dark header (~3:1) → logo gradient.
6. Focus ring #86EFAC on light pages (~1.4:1) → #0A7F5A (light) / mint (dark).
7. Skip link was unreadable when focused in dark mode.
8. Native date/select controls now follow `color-scheme`.

## Revert the look only
Delete everything from `/* ==== v26` to the end of `styles.css` (and restore old landing.css).
