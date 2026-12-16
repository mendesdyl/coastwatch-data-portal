# Plan: the ERDDAP value table inside the point popup

Status: **built** on `feat/map-popups` (not `feat/point-erddap-frame`). Differences from the plan:

- The lag dependency had landed: WP3 uses `r.newest` (set means ERDDAP lacks the date, so no frame; unknown means the frame mounts).
- Measured with the real `.xhtml` (saved as `e2e/fixtures/erddap-point.xhtml`): the table is 377 x 54 px with default browser styles, so `ui.pointFrame` is `height` 80, `popupWidth` 460 (frame inner width 434), `maxFrames` 3, `slowAfterMs` 8000. ERDDAP's own CSS (not loaded in tests) may pad cells a little; if a real table clips, raise `popupWidth`. On a 320 px phone sheet the table is wider than the frame and clips (the overlay blocks frame scrolling); the text link is the way out.
- The WP5 snapshot "kill switch" was skipped (see section 6 risks): if NOAA starts sending `X-Frame-Options`, the frame goes blank and only the text link and the opt-in `LIVE=1` test (`src/services/pointFrame.live.test.ts`, vitest, writes `reports/point-frame-live.md`) show it.
- The live test is a vitest file, not a Playwright test.

**Changed after live check (2026-12-15):** frame `.xhtml` did not work: NOAA's ERDDAP 2.31.1 declares the XHTML namespace as `https://www.w3.org/1999/xhtml`, so browsers parse it as unknown XML and show the text run together (our fixture had the same typo, so e2e did not notice). Decisions D1 and the "`.xhtml` returns only the table" row are superseded: the frame now shows the `.htmlTable` page (same URL as the link), cropped to `table.erd` with `ui.pointFrame.cropTop` (121) and `cropLeft` (8); `height` 86, `popupWidth` 480; the `xhtml` format is gone from `pointErddapUrl`. The crop depends on NOAA's banner height; the `LIVE=1` test checks the banner still precedes the data table. Fixture: `e2e/fixtures/erddap-point.htmlTable.html`, and e2e asserts the data table lies inside the crop.

## 1. Goal

When the popup (click on the map, or Enter on the focused map) cannot read a value because there is no relay, each gridded layer row today says "NOAA's server can't share values with this site" plus an "Open value in ERDDAP" link. Change that row to show **the ERDDAP table itself** (time, latitude, longitude, value, with units) in a small frame, and make **a click anywhere on that table open the full ERDDAP page in a new tab**. The text link stays as the fallback and the keyboard/screen-reader path.

Display only: the page cannot read numbers out of a cross-origin frame, so the value cannot feed a chart, a unit conversion or a tooltip. With a relay set, nothing changes (the popup keeps its GetFeatureInfo values and shows no frame).

## 2. What was verified (live, 2026-12-15; re-check in WP5 before release)

| Fact                                                                                                                                                                                                   | Evidence                                                     | Consequence                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CORS does not apply to an iframe. Framing is decided by the framed site's `X-Frame-Options` / CSP `frame-ancestors`.                                                                                   | HotSpot value table loaded in the local app (other session). | Works with `relay.url: null`.                                                                                                                                     |
| `coastwatch.noaa.gov/erddap` sends **no** `X-Frame-Options` and no CSP on `.htmlTable` or `.xhtml` (200).                                                                                              | `curl -D -` on the HotSpot point URL.                        | Frameable. It hosts 118 of the 126 ERDDAP URLs in `public/config/layers/` (65 `timeseries`, 53 `erddapSubset`).                                                   |
| `cwcgom.aoml.noaa.gov/erddap` sends **`X-Frame-Options: SAMEORIGIN`**, also on a 200.                                                                                                                  | Seascapes URL, `curl -D -`.                                  | **Not frameable** (a blank frame). 8 URLs (4 layers x 2 templates). Must fall back to the link. `coastwatch.pfeg.noaa.gov` also forbids it, but no layer uses it. |
| **`.xhtml` returns only the table**: 833 bytes, `application/xhtml+xml`, no NOAA banner, footer, links or scripts. `.htmlTable` is 5.1 KB with the banner, a 20-line footer and two analytics scripts. | Both fetched for the same HotSpot point.                     | We do **not** need to crop a cross-origin page. Frame `.xhtml`, link to `.htmlTable`. The table is 3 rows (names, units, one data row).                           |
| A date ERDDAP does not have yet returns **NOAA's full Drupal "gone too deep" 404 page** (`text/html`, 404), not a short error.                                                                         | `.xhtml` for 2026-12-30.                                     | An ungated frame shows a whole website for lagging dates. Gate on the lag check (WP3).                                                                            |
| NOAA's ERDDAP is slow today: three 40 to 110 s timeouts, one 16 s root page.                                                                                                                           | curl while writing this plan.                                | Loading and "slow" states are needed; tests must stub ERDDAP, never hit it.                                                                                       |

## 3. Decisions

| #   | Decision                                                                                                                                                                                                                                                                   | Why                                                                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Frame `.xhtml`; the click target and the text link open the **`.htmlTable`** URL (what `pointErddapUrl` returns today).                                                                                                                                                    | Bare table in the popup, the full ERDDAP page (with download options, NOAA context) in the new tab.                                           |
| D2  | Frameability is **config, per host**: `app.json` `hosts.<host>.frame` (boolean, default false), `true` only for `coastwatch.noaa.gov`. No layer ids in code.                                                                                                               | CLAUDE.md rule 1; the same pattern as `cors`. `cwcgom.aoml.noaa.gov` keeps the link only.                                                     |
| D3  | The click target is a transparent `<a target="_blank" rel="noopener noreferrer">` laid over the frame (`position:absolute; inset:0`, `cursor:pointer`, hover/focus outline).                                                                                               | A cross-origin frame swallows clicks and the page cannot see them, so the overlay is the only way. The frame itself is not interactive.       |
| D4  | The overlay is a pointer convenience: `aria-hidden="true" tabindex="-1"`. The visible "Open value in ERDDAP" link beside the frame is the accessible path and stays in the tab order. The frame has `tabindex="-1"` and a `title` (`ERDDAP value table: {layer}, {date}`). | One link per row for keyboard users, not two; the table is still readable by a screen reader through the frame title. Confirm with axe (WP4). |
| D5  | `sandbox=""` (no scripts, no same-origin, no popups: the table has no links) and `referrerpolicy="no-referrer"`. Stricter than the L2 results frame, which needs `allow-popups`.                                                                                           | Least privilege; the XHTML has nothing to run.                                                                                                |
| D6  | **Only when there is no relay.**                                                                                                                                                                                                                                           | With a relay the real value is shown, so a frame is redundant.                                                                                |
| D7  | Frame only the top `ui.pointFrame.maxFrames` (default 3) visible gridded layers; other rows keep the link.                                                                                                                                                                 | Every frame is one slow ERDDAP request; the popup lists every visible gridded layer.                                                          |
| D8  | Gate on the "ERDDAP lags the map" check. If it says ERDDAP does not have the date, **do not mount the frame**; show that check's message and the link.                                                                                                                     | See the 404 row above.                                                                                                                        |
| D9  | Sizes (frame height, widened popup width, slow-after seconds, maxFrames) come from `app.json` `ui.pointFrame` and the schema.                                                                                                                                              | Rule against hard-coded sizes in components (`src/ui/CLAUDE.md`, movable windows).                                                            |

## 4. Dependencies

- **Land first: the session "Warn when ERDDAP lags the map in the value popup"** (it edits the same `rowView` in `cw-point-popup.ts` and builds the signal D8 needs). This plan was written without reading that session; before starting, read its merged result, reuse its signal and wording, and do not add a second date check.
- Everything else is on this branch.

## 5. Work packages

One logical change per commit, Conventional Commits, a unit test next to each pure change, an e2e assertion for what is visible. Cheaper agents implement, Opus reviews before merge.

**WP1: pure URL and host flag** (no DOM)

- `src/services/timeseries.ts`: add `"xhtml"` to `SeriesFormat`; give `pointErddapUrl(cfg, date, lon, lat, format = "htmlTable")` a format argument that replaces the hard-coded `.htmlTable` in the subset-template branch too. Existing outputs must not change (`fixtures/timeseries-urls.json` still passes).
- `src/core/types.ts` `HostPolicy`: `frame?: boolean`. `src/core/config.ts`: `isFrameHost(app, url)` next to `isCorsHost` (default false).
- `schemas/app.schema.json` (`hosts` has `additionalProperties: false`, so add `frame`) and `public/config/app.json`: `coastwatch.noaa.gov` `"frame": true`; add `ui.pointFrame` `{ maxFrames: 3, height, popupWidth, slowAfterMs }`. Pick `height` and `popupWidth` by measuring (WP2).
- Tests: `timeseries.test.ts` (xhtml for a `timeseries` layer and for an `erddapSubset`-only layer; same query as htmlTable), `config` test for `isFrameHost`, `pnpm validate:config`.

**WP2: `cw-erddap-frame` and the popup row**

- New `src/ui/tools/cw-erddap-frame.ts` (Lit, no decorators, extends `CwElement`): inputs `src` (xhtml), `href` (htmlTable), `label`. Renders the sandboxed iframe, the D3 overlay, a "Loading ERDDAP's table…" `role="status"` line until `load`, and after `ui.pointFrame.slowAfterMs` a "NOAA's ERDDAP is slow to answer; open it in a new tab" note (the frame's own load event fires even for error pages, so it cannot detect failure). White frame background with a border and radius (ERDDAP's CSS is light; in dark theme it reads as a light card, as the L2 frame does).
- `cw-point-popup.ts`: in the `link` state, when `isFrameHost(app, link)` and the row is within `maxFrames`, render the frame above the text link and drop the "can't share values" sentence. Keep `Row.link` as the htmlTable URL and add `frameSrc`. Widen the popup (`--popup-w`) only while a frame is shown. **Measure the widest table first** (4 columns for scalar layers; check vector/current layers and any with a depth/altitude column) so nothing is clipped; the frame cannot scroll under the overlay. On phones the popup is a bottom sheet: check the frame fits at 320 px, else let the sheet scroll.
- Keep Esc, focus-on-open, and `aria-live` behaviour unchanged; a frame finishing must not steal focus.

**WP3: gate on the lag check**: wire D8 using whatever the lag session exposes. If its signal is "unknown" (no snapshot), mount the frame anyway.

**WP4: tests**

- e2e `e2e/point-frame.spec.ts` (add to `e2e/analysis.spec.ts` helpers). Stub with `page.route("**/erddap/griddap/**", ...)` returning a fixture `e2e/fixtures/erddap-point.xhtml` (the 833-byte table above); CI never touches NOAA. Assert: iframe present with `sandbox=""`, `referrerpolicy="no-referrer"`, `src` containing `.xhtml?` and the expected point/date; the overlay opens a new page whose URL contains `.htmlTable?` (`context.waitForEvent("page")`); a layer on `cwcgom.aoml.noaa.gov` shows the link and no iframe; relay set shows no iframe; a fourth layer is link-only; axe has no serious/critical violations; Esc still closes and focuses the map; the old link test (analysis.spec.ts, "without the relay") still passes.
- Opt-in `LIVE=1` test writing `reports/point-frame-live.md`: for each ERDDAP host in the layer config, one `.xhtml` request must be 200, `application/xhtml+xml`, with no `X-Frame-Options` / `frame-ancestors`; flags a host whose `frame` setting no longer matches.

**WP5: docs, release notes, kill switch**

- `RESEARCH.md` (the framing facts in section 2; `.xhtml`), `src/ui/CLAUDE.md` (point popup paragraph: frame rule, D2, D3), `PARITY.md` if a row applies, a line in `release-notes/v0.2.0.md`.
- Optional, recommended: if NOAA ever starts sending `X-Frame-Options`, the frame goes blank and the page cannot tell. Make `pnpm snapshot` (runs every 3 h in the deploy workflow) record each frame host's headers to `public/snapshots/`, and have `isFrameHost` return false when the snapshot says the host forbids framing. Degrades to the link with no release needed. Without this, the link beside the frame is the only recovery.

## 6. Risks and open questions

- ERDDAP's `.xhtml` markup or CSS could change; the live test (WP4) and the snapshot check (WP5) are the early warning.
- Date edge: daily layers use `T12:00:00Z` in the template; that is already in `pointErddapUrl` and must not be touched.
- Privacy: the framed request goes to NOAA with the point and date (as the existing link does) and, with `no-referrer`, without our address. The `.xhtml` page loads no analytics (the `.htmlTable` page loads two, but they cannot run in a sandbox).
- Open: whether 3 auto-loaded frames is the right default (D7), and whether to offer an explicit "Show ERDDAP table" button for the rest instead of link-only.
- A layer with no `timeseries` and no `erddapSubset` template has no link and gets no frame, as today.

## 7. Done when

A click on a gridded layer with no relay shows the bare ERDDAP table for that point and date inside the popup; a click on it opens the ERDDAP page in a new tab; non-frameable hosts, lagging dates and relay mode behave as above; CI (`check`) passes, with e2e stubbed and the live test opt-in.
