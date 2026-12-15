# M13 (draft): one layer card, palette editor window, value marker

Status: **draft for review, 2026-12-15.** Nothing here is built. When approved, fold the milestone table into `PLAN.md` and the decisions into `RESEARCH.md`.

Builds on `feat/layer-palette` (merged: real palette stops in `palettes.json`, `cw-palette-bar`, pure bar maths in `paletteBar.ts`). Do not start before that work is settled in `main`.

## 1. Goal

Three connected changes, each useful on its own:

1. **One layer card.** The Layers list and the Active layers list become one list. A layer row has a view / not-view toggle instead of a checkbox. Turning a layer on shows its legend (colour bar) and its tools. Turning it off hides them.
2. **Palette editor window.** A movable window, opened from an Edit control or by clicking the palette bar, where the palette, the clip and stretch range, the scale and what happens outside the range are edited.
3. **Value marker on the palette bar.** While the pointer is over the map, a marker on the bar shows where that point falls in the palette. It works only where the browser may read the pixels (CORS hosts) and costs nothing elsewhere.

Worldview inspired these. **No Worldview code is used and none is planned**: its recolouring and hover readout read tile pixels, which our NOAA gridded hosts do not allow, and a port would pull NOSA 1.3 copyleft into an Apache-2.0 repo. We reimplement the ideas on our own stack. If that ever changes, read the licence notes in the conversation record of 2026-12-15 first (NOSA 1.3 §3A, §3I, §4B).

## 2. What the code does today (so the plan stays small)

- Layers panel `src/ui/panels/cw-layers-panel.ts`: category tree; each row is a checkbox (`toggleLayer`), name, range line, (i) button, and `cw-palette-bar` when on. Only date-less instances count as "on" in the tree (`active()`).
- Active panel `src/ui/panels/cw-active-panel.ts`: per instance (`uid`): drag handle, hide/show eye (`visible`), select, move up/down, remove, opacity, tool buttons from `layerTools.ts`, and the style editor (palette, range thumbs, manual min/max, scale) for the selected layer. Study layers are extra instances of the same layer id pinned to a date.
- Style model already carries `palette`, `range`, `scale` per instance. URL keys in `src/url/layerFields.ts`: `o` opacity, `h` hidden, `p` palette, `r` range, `s` scale, `d` date. Adding a field means adding an entry there; the codec does not change.
- `threddsParams.ts` already sends `COLORSCALERANGE`, `LOGSCALE`, and any `NUMCOLORBANDS` from the layer config. `threddsWms.ts` already sets `crossOrigin` from `isCorsHost` (the `hosts` flags in `app.json`).
- Movable windows exist (`cw-float-window.ts`, sizes from `app.json` → `ui.windows.<id>`).

So **clip and stretch already exist in basic form** (min/max thumbs and manual entry). What is new is where the control lives (on the palette bar, in its own window) and the "outside the range" behaviour.

## 3. Findings that shape the plan

1. **Every palette-styled layer is on a host without CORS.** Of the layers in `public/config/layers/`, all 161 with a `style` are `thredds-wms` on `coastwatch.noaa.gov`, `cwcgom.aoml.noaa.gov`, `opendap.co-ops.nos.noaa.gov` or `www.ncei.noaa.gov`, all `cors: false`. The CORS-enabled layers (STAR true/false colour tiles, NNVL and NGDC image services, KML, ArcGIS) are RGB imagery or vectors with no palette. **So the value marker will light up on zero layers today.** It is built so that one config change turns it on (section 6); until then it is dormant and the click-to-ERDDAP popup stays the way to read a value.
2. **The marker's reach depends on NOAA, not on us.** `RESEARCH.md` §1 and §6 already name the real fix: ask CoastWatch (coastwatch.info@noaa.gov) to send `Access-Control-Allow-Origin` on THREDDS and ERDDAP.
3. **Study layers and draw order complicate a merged list.** The tree is organised by category and by layer id. The Active list is organised by draw order and by instance. A tree has no natural place for reordering or for several dated copies of one layer. See D1.
4. **Server behaviour for "outside the range" is unverified.** ncWMS and THREDDS WMS document `ABOVEMAXCOLOR` and `BELOWMINCOLOR`, but whether each of our four hosts honours them, their defaults, and which values they accept (`extend`, `transparent`, a hex colour) must be checked live (WP0).

## 4. Decisions

| #  | Decision | Why |
|----|----------|-----|
| D1 | **Two phases for the merge.** Phase 1 puts the toggle, legend and tools in the tree row and leaves the Active panel in place for draw order, reordering and study copies. Phase 2 retires the Active panel once reordering has a home. | Your preferences say changes are incremental, not a redesign. Reordering and study copies need a design decision (D5) that should not block the visible win. |
| D2 | **The toggle keeps checkbox semantics: on = the layer is in the map, off = it is not.** It is a button with `aria-pressed`, an eye icon, and an accessible name such as "Show {title} on map". The separate hide-but-keep state (`h=1` in the URL) stays reachable from the Active panel only. | You asked for a view / not-view button, not a third state. Fewer states on a 165-row list. Old URLs with `h=1` keep working. |
| D3 | **Icon:** muted outline eye when off, filled accent eye when on, plus the existing row highlight; never a red or struck-through eye on 160 rows. Check AA contrast against `theme.css` tokens in both themes. | The icon should read as "this is on", not shout "this is off". |
| D4 | **The editor is the project's movable window, not a blocking modal** (`cw-float-window`, id `palette`, size in `app.json` → `ui.windows.palette`). | The map stays visible and live while you drag the range, which is the point of clip and stretch. It also reuses the existing window behaviour (drag, keyboard move, phone bottom sheet). Say so if you really want a blocking modal. |
| D5 | **Reordering (open).** Candidate: Alt+Up/Down and "Move to top / bottom" on the card, plus an "On (n)" strip at the top of the panel in draw order. Decide during Phase 1, before Phase 2 starts. | Phase 2 cannot start without it. |
| D6 | **Value marker design: read the pixel from the rendered tile (the Worldview approach), only when the layer's host is CORS-enabled; click popup elsewhere.** See section 6 for the options. | Zero extra requests while hovering, no relay, and it flips on by config. |
| D7 | **No relay.** `relay.url` stays `null`; every new feature must work, degraded, without it. | Your decision, and project rule 3. |

## 5. Work packages

Each is its own branch and PR, a small commit per logical change, a unit test next to the code and an e2e assertion where visible. Suggested model split follows your standing preference: cheaper agents implement, you or Opus review before merge.

| WP | Scope | Files (owner of) | Depends on |
|----|-------|------------------|------------|
| **WP0 live probes** | Against the four non-CORS THREDDS hosts and one of each palette: do `ABOVEMAXCOLOR` / `BELOWMINCOLOR` (`extend`, `transparent`, hex) work on tiles and `GetLegendGraphic`? Defaults? Does `NUMCOLORBANDS` change the legend? Do ERDDAP or THREDDS now send `Access-Control-Allow-Origin` (re-run the `fetch(url, {mode:'cors'})` test from `RESEARCH.md` §5)? Output `reports/palette-params-live.md`. Opt-in (`LIVE=1`). | `scripts/`, `reports/` | none |
| **WP1 range model** | Add "outside the range" (below / above: extend or transparent) to `LayerInstance`, `threddsParams.ts` (tiles and legend), a URL field in `layerFields.ts` (not `o h p r s d`; propose `x`), schema and default in layer config, round-trip and legacy-URL tests. Pure code, no UI. Also `NUMCOLORBANDS` as an editable instance field only if WP0 shows it works. | `core/types.ts`, `url/layerFields.ts`, `map/sources/threddsParams.ts`, schemas | WP0 |
| **WP2 palette window** | `tools/paletteWindow.ts` + `cw-palette-window.ts`: large palette bar with two draggable range handles (keyboard: arrows move, Shift larger, labelled), palette picker, manual min/max, scale, outside-range toggles, units conversion (existing `kelvinRange`), reset, debounced changes (about 300 ms) so a drag is not a request per pixel. Move the existing `styleEditor.ts` logic into it, reusing `styleLogic.ts`. Export `openPaletteEditor(ctx, inst, cfg)`. | `ui/tools/paletteWindow*`, `app.json` windows | WP1 |
| **WP3 layer card** | Eye toggle and inline tools in `cw-layers-panel.ts`. Extract the Active panel's tool-button row into `ui/layerCardTools.ts` and use it from both panels (no copies). Tools appear only when the layer is on: add study layer, info, ERDDAP, download, time series at a point, cart. An Edit button next to the palette bar calls `openPaletteEditor` (a no-op stub until WP2 lands). Keep the existing behaviours: tree opens on the active layer, (i) pinned top-right, range line, badges. Update the e2e that use the checkbox (`layers`, `layer-list`, `layer-palette`, `overlays`, `url`). | `ui/panels/cw-layers-panel.ts`, `ui/layerCardTools.ts`, `e2e/*` | none (stub) |
| **WP4 value marker** | `map/valueAtCursor.ts`: `canReadPixels(cfg, app)` (host `cors` flag AND layer has palette stops), pixel read for the layer under the pointer, inverse map colour → position along the bar (linear and log, banded), throttled to one animation frame. `cw-palette-bar` draws the marker and an approximate bin label. Same marker in the editor bar. Off for touch (no hover). Add a fixture layer on a fake CORS host for tests. | `map/valueAtCursor.ts`, `ui/tools/cw-palette-bar.ts` | WP1 (range), palette bar |
| **WP5 docs** | `RESEARCH.md` section for this decision and the CORS flip, `PARITY.md` rows, `src/ui/CLAUDE.md` updates, tour step text if the layer card changes. | docs | all |

Order: **WP0, then WP1, then WP2 and WP3 in parallel, then WP4, then WP5.** WP2 and WP3 do not share files; WP3 calls WP2 only through `openPaletteEditor`. WP4 touches `cw-palette-bar.ts`, so WP3 must not restyle that component in the same wave (WP3 only places it).

Phase 2 (retire the Active panel) is a separate later WP, after D5.

## 6. Value marker: options, the choice, and the CORS flip

| Option | How | Pros | Cons |
|--------|-----|------|------|
| **A. Read the rendered pixel** (chosen) | With `crossOrigin: "anonymous"` the tile canvas is readable. At the pointer, read the colour of the layer's pixel (`forEachLayerAtPixel`), find where it sits on the palette stops, mark that position. | No network requests while hovering. Works for any palette layer once the host allows it. Nothing to deploy. | Approximate: the position is inferred from colour, so quantised to the number of colour bands. Opacity and reprojection can shift colours, so test this in a prototype. Gives a position, not an exact number. |
| **B. `GetFeatureInfo` on hover** | Fetch the value for the pointer position (`pointValue.ts` already builds the URL). | Exact value. | One request per throttled move, and it needs CORS or the relay. Heavy on NOAA servers. Keep it for click, not hover. |
| **C. Click only** | Click opens the existing popup (relay) or the ERDDAP link (no relay). | Works everywhere today. | No live cursor marker. |

**What ships:** A on layers whose host is CORS-enabled and that have palette stops; C everywhere else. B stays the click behaviour. The click popup is unchanged.

**Why this choice:** you chose not to deploy a relay, and a hover marker that fires a request on every mouse move would not be kind to NOAA servers. Option A needs no requests and no backend. It also fits rule 2: `crossOrigin` is set only for hosts marked CORS-enabled.

**If NOAA turns on CORS** for a host such as `coastwatch.noaa.gov`:

1. Re-run the CORS probe from `RESEARCH.md` §5 (and WP0's script) against the real tile, legend and `GetFeatureInfo` URLs, from a non-NOAA origin. Confirm the header is present on tiles, not only on one endpoint.
2. Set `"cors": true` for that host in `public/config/app.json` → `hosts`.
3. That is the whole change. `threddsWms.ts` already derives `crossOrigin` from `isCorsHost`, and `canReadPixels` reads the same flag, so the marker starts working on every palette layer served from that host. No source change, no per-layer edit.
4. Side effects to check, all good news: "export map as PNG" stops being blocked for those layers (`RESEARCH.md` §5), and the point popup and time series can be moved to direct fetches later if you ever want them (a separate decision, not part of this milestone).

If only some endpoints on a host allow CORS (tiles but not `GetFeatureInfo`, for example), option A still works, because it only needs the tiles.

## 7. Risks

- **Dormant feature.** WP4 delivers nothing visible until NOAA acts. Mitigation: a small, well-tested module with a fixture, and a clear note in `PARITY.md`. If that is not worth it, drop WP4 and revisit when a host flips; nothing else depends on it.
- **Server parameters may not behave** (finding 4). WP0 runs first. If a host ignores `ABOVEMAXCOLOR`, hide that control for its layers through config.
- **Merged list on phones.** Tools on each card make rows taller. Use the existing tool row, wrap it, keep the touch targets and test at 320 px.
- **Accessibility.** The toggle is a labelled button with `aria-pressed`; the handles are keyboard operable with visible focus and labels; the marker has a text equivalent (`aria-live` off, a label on the bar). Run axe in e2e.
- **E2E churn.** Five specs find the layer checkbox by role. WP3 updates them in the same PR.
- **Collision with the palette conversation.** WP2 and WP4 sit on files that conversation owns until it merges. Start these WPs from `main` after that merge.

## 8. Open questions

1. **D5:** where does draw-order reordering live in the merged list (card controls plus an "On (n)" strip, or something else)?
2. Where do study copies show in the tree row (a count chip, or indented child cards) when Phase 2 comes?
3. Should the Active layers rail button (the count in a circle) stay, or move its count to the Layers button once Phase 2 lands?
4. Is a window (D4) fine, or do you want a blocking modal?

## 9. Starting the parallel conversation

Open a fresh session on `main` (after the palette work merges) and give it this file plus: "Do WP0, then WP1, one branch each, following `CLAUDE.md`." WP3 can start in a second session at the same time, since it only touches the layer panels and the `openPaletteEditor` stub.
