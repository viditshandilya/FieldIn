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
- `/api/version` shows the commit Render deployed. `render.yaml` has `autoDeploy: true`. See DEPLOY-TROUBLESHOOT.md.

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
