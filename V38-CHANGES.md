# v38 changes (on top of v37)

## Fixed
- **Empty cell in the desktop sports grid.** The bento grid had a hard-coded "tile 7 spans 3 columns" rule written for 7 sports.
  With Pickleball and Padel there are 9, so the last row had a hole. Removed that rule; the last tile now stretches over
  whatever is left of the final row, so any number of sports (7 to 12) fills the grid. 9 sports fill it exactly.
  Phones/tablets (2 columns): an odd leftover tile spans the full row. Very small screens (under 300 px): the big 2x2 tile
  no longer creates a hidden second column.
- Pickleball and Padel tiles now have their own accent colours (they were falling back to green).
- Hero headline: the purple stop of the animated gradient could fall to about 2.4:1 over the cyan glow (large text needs 3:1).
  Lightened to #A78BFA (about 3.75:1 at the worst point).
- `/api/version` shows the commit Render deployed. `render.yaml` has `autoDeployTrigger: commit`. See DEPLOY-TROUBLESHOOT.md.

## Contrast, calculated from the CSS colours (no browser available here)
- Dark and light body text, muted text, links, green pills, amber/red pills, red badge, button text on the green gradient: all pass 4.5:1.
- Hero (dark in both themes): white headline, grey paragraph, green eyebrow pass at the worst corners of the gradient.
- Sport tiles: bottom-left text passes. The worst-case figures at the tile's top-right corner are lower but no text sits there.
- Amber (#D98C1F / #F59E0B) is about 2.7 / 2.2:1 on white. It is only used as the fill of the "busy" meter bar, never as text,
  so it needs a label next to it (not checked here).
- These are numbers, not a visual review. Please still look at both themes on a real phone.

## Not done (cannot be done in this environment: no network, no browser, no Docker)
- Page-by-page spacing review, live security probes, `npm audit` / dependency upgrades (zod v4 is a breaking change, untested upgrades are risky),
  Docker build, real-network speed. TypeScript and the test suite were not run either (no node_modules installed here).
- `dist/` in this zip is the old build. Docker rebuilds it from `frontend/` on every deploy, so nothing to do on Render.

# v38, round 2: theme, charts, top bar

## Theme follows the browser automatically
- Default is **automatic**: the site uses the browser/OS light or dark setting and changes live when that setting changes.
- The sun/moon button still works. A tap that picks the *opposite* of the browser setting is remembered. A tap that matches the
  browser setting goes back to automatic. The button's tooltip says which mode is active.
- The old saved choice (key `fieldin-theme`) is ignored once, so nobody stays stuck on a theme they tapped long ago. New key: `fieldin-theme-v2`.
- The page tells the browser which theme it is showing (`<meta name="color-scheme">` and the root `color-scheme`), so browsers with a
  "force dark" feature do not darken an already-light page a second time. (Not tested on every browser's force-dark mode.)
- The hero search box is dark glass in both themes; it now declares `color-scheme: dark`, so the calendar icon and the sport list are visible in the light theme.
- Code: `scripts/build-dist.mjs` (theme script), `frontend/design.css`.

## Profile "athlete resume": real charts
- Hours by sport: donut chart with a legend (hours, games, percent). Games per month: column chart for the last 6 months.
  Trust score: ring gauge. All drawn as SVG with theme variables, readable in light and dark, with text labels and screen-reader summaries.
- New data field `gamesByMonth` (last 6 months, India time, zero-filled) in `backend/src/services/profileService.ts`. **The SQL was not run here (no database).**
- New file `frontend/js/charts.js`; used by My profile and by other players' profile pages.
- The PDF resume is unchanged.

## Other fixes
- Light theme: the scrolling chips on the home page were 4.3:1; now pass.
- Top bar: when logged in, the bar needed about 1245 px but was capped at 1180 px, which squeezed the language dropdown to just its arrow
  and pushed buttons out of the pill. Cap raised to 1260 px on wide screens, tighter link padding, long names end with "...". Also fixes a 2 px overflow at 320 px.

## Checks run (real browser, mocked data, no live backend)
- Theme script: 12 checks pass (follows browser live, tap logic, survives reload, old key ignored).
- Contrast: 0 low-contrast text on solid backgrounds across 14 pages x light/dark x desktop/phone. Text on gradients and images was not measured by this check.
- Top bar: no overflow at 15 widths from 320 to 1920 px, logged in and out. Profile page: no sideways scroll.
