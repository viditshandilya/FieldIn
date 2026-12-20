# v84: measured performance, SEO and accessibility pass

Measured with headless Chromium (mobile 390px, 4x CPU slowdown, slow-4G network) before and after; 365 backend tests pass.

## Performance
- Removed `filter: blur()` from the two aurora layers (`design.css` body::before, `styles.css` hero :after). The radial gradients already fade out, so there is no visible change. Main-thread blocking on static pages fell 30-50% from this alone.
- On touch devices (`hover:none` / `pointer:coarse`) the aurora drift, the full-screen grain overlay and the headline shimmer are off. All three are off for `prefers-reduced-motion`.
- `fx-gl.js`: adaptive guard. After a warm-up, if the smoothed frame gap stays above 80 ms (under ~12 fps) WebGL is torn down, `data-gl` is cleared and the existing CSS ball is shown. Healthy devices are not affected.
- Static-page measurements (throttled mobile): cricket-jaipur TBT 1606 -> 330 ms, About 177 -> 3 ms, CLS 0.

## SEO
- Static pages (about, contact, faq, terms, privacy, refunds, cookies, guidelines, disclaimer, ...): added Open Graph + Twitter card tags, robots meta, absolute canonical (`build-pages.mjs`).
- Sport landing pages: added `og:image` and `twitter:card` (`build-landing.mjs`).
- `news.html`: absolute canonical + social tags, `&amp;` in the title.
- Blog posts: `theme-color` added (72 pages), `decoding="async"` on blog images.
- Shortened 8 over-long blog titles (share images regenerate with them); rewrote 5 weak/duplicate meta descriptions (`blog-data*.mjs`, cookies page).

## Accessibility
- Footer column headings are now `<h2>` (were `<h4>` straight after `<h1>`); CSS updated to match.
- axe-core (WCAG 2.0/2.1 A+AA + best-practice), light and dark: no serious or critical violations. No horizontal overflow from 320 to 1920 px.

## Verified, unchanged
- Security headers served by the real backend: strict CSP, HSTS, nosniff, frame-ancestors none, COOP/CORP, no-referrer, Permissions-Policy.

## Still to do (not changed here)
- Run `SITE_URL=https://your-domain npm run build:site && npm run build:dist` for production.
- Many blog descriptions still end with "Simple guide." Worth rewriting by hand.
- `/venues` and `/play` still show one moderate heading-order notice from axe.
- Measure on a real phone with a real GPU: the sandbox uses software rendering, which inflates 3D and compositing cost.
