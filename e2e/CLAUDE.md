# e2e: Playwright

- Runs against the production build (`pnpm build && vite preview` on :4173) in two projects:
  `desktop` and `phone` (Pixel 7). A server is never reused, so a stale build can't hide changes.
- `window.__cw` exposes the app context for assertions; read state with `state(page)`. Drive the UI
  through roles and labels, as a user would.
- "The map works" means pixels: `waitForRender()` waits for OL `rendercomplete`, and `paintedFraction()`
  samples the canvas. Canvas pixels can only be read when every visible layer is CORS-enabled; for
  non-CORS layers (THREDDS), assert on tile load events instead.
- Every visible feature gets an e2e test, plus an axe scan of new panels (no serious or critical
  WCAG 2.1 AA violations).
- These tests hit real tile servers (Esri, GIBS, NOAA). If a provider is down, a test can fail;
  check the trace before changing code.
- `playwright.config.ts` seeds localStorage `cw.tour.v1` so the first-visit tour prompt never shows; a test that wants it uses `test.use({ storageState: { cookies: [], origins: [] } })`. Notices are tested by routing `**/config/notices.json` to a fixture with dates relative to today.
