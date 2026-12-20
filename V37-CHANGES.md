# v37 changes (on top of v36)

## Tests: 280 of 280 pass
- Elo test now uses a 50-game player (code uses factor 20 there; 28 at 20 games).
- Marathi draft: added the missing home-page subtitle row (written by Claude, needs a native-speaker review).
- Marathi test reader now handles quoted CSV fields correctly.

## Dependencies
- Fixed body-parser and qs advisories (`npm audit fix`); nodemailer 6 -> 10.
  **Send one real email through your SMTP before launch** (only the console email path is tested).
- Still open: zod advisory (needs breaking v4 upgrade; mitigated by the 100 KB JSON limit). Dev-only advisories (vitest/vite/esbuild) remain.

## Speed (measured in headless Chrome on the real backend, slow-4G + 4x slower CPU profile)
- Home page data (languages, sports, venues) and script chunks are now requested together by the HTML, not one after another.
- "Demo mode" banner is in the first HTML from the server (no API call, no late paint, no layout shift). Layout shift 0 on every page tested.
- /api/sports is cached 60 s.
- Service worker no longer re-downloads hashed files the page just loaded.
- The 3D WebGL ball starts after first paint, when the browser is idle (startup long task ~1.2 s -> ~0.4 s).
- Scroll-reveal no longer hides content that is already on screen (FAQ main content counted at ~1.5 s; now ~0.3-0.5 s).
- Hero headline words are never hidden any more; they only rise slightly.
- Home page total load on the harsh profile: 6.6 s -> about 3 s.

## Not done / not verified
- Page-by-page spacing and box review; light-theme contrast flags; hero text contrast re-measure.
- Live security probes were not re-run in this round (v36 header/CSP work is unchanged).
- Docker build and real-network speed test (not possible here). "0.02 s" is not achievable over a real network.
- Measurements on the first page load of a fresh browser are noisy (cold start); repeat loads were 0.2-0.5 s first paint on the throttled profile.
- Set PUBLIC_URL to your real https domain on the host.
