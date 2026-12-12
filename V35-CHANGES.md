# v35 changes
- Responsive: grid minimums now `min(100%, Npx)` (landing.css, scripts/landing.template.css, styles.css) so nothing forces sideways scroll on tiny screens. New <=240px (smartwatch) block at the end of styles.css.
- Tested with Playwright: 21 pages x 10 widths (184, 280, 320, 390, 768, 1024, 1440, 1920, 2560, 3840 px). Result: no horizontal overflow on any page.
- Large screens already use `html{zoom}` steps (styles.css, 1600px up to 5000px); left unchanged.
- NOT changed: backend, crypto, SEO placeholders. See chat summary for the open items.
