# Build plan: CoastWatch Data Portal (OpenLayers, static)

Status: **approved 2026-12-14**; progress is tracked in the Progress section below. Source of truth: `RESEARCH.md`.

## 0. Catalog extraction (done)

`node scripts/extract-catalog.mjs` ran cleanly on 2026-12-14. `data3.min.js` evaluated in an empty vm context, so **no global stubs were needed**.

- `research/catalog/products.raw.json`: 165 products in 10 categories, 31 fields each, no duplicate ids.
- `research/catalog/swaths.raw.json`: 27 overlays. `research/catalog/inventory.md`: human table.
- Time-code counts match RESEARCH §3 exactly (d=87, t=19, p=10, w=9, m=9, h=5, f=4, c=4, z=4, b=3, x=2, N=2, S=2, e/g/o/v=1).
- `research/source/` is in `.gitignore`.

Findings that change the work:

1. **Swath labels aren't unique.** 8 altimetry overlays all say "Altimetry Sig Wave Height", and the two VIIRS and four SLSTR (asc/desc) overlays repeat too. The generator will build titles from id + label, then we curate them by hand.
2. **No dataset id contains `T5`**, so the `raster/{palette}` style rule in RESEARCH §2.1 matches nothing today. The engine keeps it as a per-layer `styleSyntax` field instead of matching on the id.
3. 70 products have a usable `ncPlotVar` time-series URL. RESEARCH says 72 have the field, so 2 are blank or not URLs; the generator flags them.

## Stack decisions

| Choice      | Decision                                                                                         | Why                                                                                                                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UI          | **Lit** web components (about 6 KB gz) over plain DOM modules                                    | The drawer, legend chips, date bar and modals need reactive re-rendering and focus management. Lit gives that with standard elements, no VDOM framework, and good a11y control. Map and state logic stay in plain TS modules with no Lit imports. |
| State       | One small typed store (`state.ts`, a pub/sub on an immutable object)                             | URL sync, map sync and UI all subscribe to it, and URL state is its serialization.                                                                                                                                                                |
| Map         | OpenLayers latest, EPSG:3857                                                                     | As specified. OCView 4326 tiles are reprojected client-side (star is CORS-enabled).                                                                                                                                                               |
| Validation  | JSON Schema (Ajv) at build time + `pnpm validate:config` in CI; types generated from the schemas | One source for runtime config types.                                                                                                                                                                                                              |
| Charts      | Plotly loaded lazily, only when the relay is set and a chart is opened                           | Keeps the first load small (Lighthouse ≥ 90).                                                                                                                                                                                                     |
| KMZ         | fflate                                                                                           | Small and fast.                                                                                                                                                                                                                                   |
| Tests       | Vitest (unit), Playwright (smoke + axe-core a11y)                                                |                                                                                                                                                                                                                                                   |
| Lint/format | ESLint (typescript-eslint strict) + Prettier                                                     |                                                                                                                                                                                                                                                   |
| Base path   | Vite `base` read from an env var set by the Pages workflow                                       | The repo name isn't fixed yet.                                                                                                                                                                                                                    |

## Milestones

Each milestone is a series of small commits on its own branch, merged into `main` locally after tests and type-check pass. Nothing is pushed until you say so.

| #   | Milestone                                                                                                                                                                                                                                             | Depends on | Done when                                                                                                                                                                                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | Scaffold + app shell: Vite/TS strict/OL, lint, Vitest, Playwright, Pages workflow (inactive until pushed), map, icon rail, layer drawer with search, bottom date bar, legend dock, dark theme, Esri imagery + GIBS basemaps, cursor lat/lon, scalebar | —          | App runs, smoke test passes, keyboard-navigable shell                                                                                                                                       |
| M2  | Config system: schemas, `scripts/gen-config.mjs` (raw → `layers/*.json` with `legacyId`, `status`), `layertree.json`, `palettes.json`, `app.json`                                                                                                     | M1         | 165 + 27 layers validate, no hard-coded layers in `src/`                                                                                                                                    |
| M3  | Time engine: pure `timeTemplate` module + date helpers, one fixture per code                                                                                                                                                                          | M2         | Differential test: our URL == the **original `createFilename` run in a vm** for the same layer and date, for all 165 products on several dates; plus a live check that today's URLs resolve |
| M4  | Gridded layers: TileWMS 3857, palette/range/log/opacity, legend, date refresh, K → °C/°F                                                                                                                                                              | M3         | Report `reports/gridded-smoke.md`: every product's latest-date image checked                                                                                                                |
| M5  | Imagery: OCView TC/FC/landmask (4326 512-px sparse, reprojected), GOES-18/19 10-min, NNVL, DNB marked unavailable                                                                                                                                     | M3         | Each source renders; 404 tiles are silent                                                                                                                                                   |
| M6  | URL state: read/write, legacy keys + `legacyId` mapping, popstate, first-layer bug fixed                                                                                                                                                              | M2, M4     | Unit tests for round-trip and legacy links                                                                                                                                                  |
| M7  | L1/L2 KML/KMZ overlays + all reference layers                                                                                                                                                                                                         | M3         | Each overlay loads for today; non-CORS ones (NDBC, NHC, fire) read from snapshots (M9) or are marked unavailable                                                                            |
| M8  | Study layers (clone at date, drag reorder), Info panel, ERDDAP links, downloads (fileServer/NCSS/ERDDAP × global/view/drawn), cart                                                                                                                    | M4, M6     |                                                                                                                                                                                             |
| M9  | Snapshot Action: latest dates, coverage, `f` sector lists, NDBC, NHC, GOES fire, EPA/SDD CSV → `public/snapshots/`                                                                                                                                    | M2         | Script runs locally; workflow file ready                                                                                                                                                    |
| M10 | Analysis: time series (ERDDAP PNG / Plotly via relay), point value (relay / link), L2 search + footprints (relay / new tab), OceanWatch monitor                                                                                                       | M4, M9     | Every feature works with the relay unset; optional Worker in `relay/`                                                                                                                       |
| M11 | User data (drop CSV/KML/GeoJSON/ArcGIS URL, draw points/tracks with icons, export) + Toolkit modules                                                                                                                                                  | M7         |                                                                                                                                                                                             |
| M12 | Help/tour, notices JSON, attribution, Lighthouse ≥ 90, a11y pass, README with screenshots, CONTRIBUTING, ARCHITECTURE, LICENSE                                                                                                                        | all        | Parity checklist in RESEARCH §4 ticked in `docs/parity.md`                                                                                                                                  |

**Timeline control** (not a FIRMS clone): a bottom bar with prev/next step, a date input, a range toggle (start–end), a scrubbable day strip, and hour + 10-minute steppers that appear only when a sub-daily layer (GOES, `t`/`h` codes) is active. Arrow keys step the date; Shift+arrow steps by the active layer's native period (week, month).

## Working with cheaper agents

You asked for cheaper sub-agents that report back. The split:

- **Me (Opus): orchestration and the hard parts.** M1's shell architecture, the store, the config schemas, and the M3 time engine. These set the contracts everything else builds on, and a mistake there spreads. I also review every agent branch before it's merged.
- **Sonnet agents, one per milestone, each in its own git worktree:** M4, M5, M7, M8, M9, M10, M11, and most of M12. Each gets a brief with its RESEARCH sections, the interfaces it must use, and its done-criteria, and reports back with a summary and a branch. Where dependencies allow, they run in parallel: after M3, **M4 + M5 + M7 + M9** can run at once (separate files). Then **M6 + M8 + M10 + M11**.
- **Haiku agents for mechanical checks:** the NOAA URL sweeps (gridded smoke report, overlay availability, verifying "not tested" CORS rows), and curating the generated titles and descriptions.
- Each merge waits for my review plus green `pnpm typecheck && pnpm test`. I'll check in with you at the end of M3 and after each parallel wave, not after every commit.

## Items to verify live (from RESEARCH "verify" / "not tested")

- cwcgom.aoml and co-ops THREDDS as WMS images in 3857 (M4).
- `maritimeboundaries.noaa.gov` CORS, and the exact MPA FeatureServer year (M7).
- The OCView latest date from directory listings; S-NPP ending 2026-11-20 (M5).
- `ncERDDAP` / `ncPlotVar` templates against live ERDDAP for a sample of products (M8/M10).

## Decisions

1. License: **Apache-2.0** (`LICENSE`, `NOTICE`).
2. The optional Cloudflare Worker relay ships in `relay/` (not deployed by us); every feature works without it.
3. Repo: public on GitHub (`mendesdyl/coastwatch-data-portal`); Pages deploys from `main` via `.github/workflows/deploy.yml`.

## Progress

| Milestone         | State       | Notes                                                                                                                                                                                                                                                                                                                            |
| ----------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 scaffold       | merged      | shell, rail, drawer, date bar, legend, CI                                                                                                                                                                                                                                                                                        |
| M2 config         | merged      | layers generated and validated (218 with imagery and reference)                                                                                                                                                                                                                                                                  |
| M6 URL state      | merged      | generic layer codec, legacy keys, history                                                                                                                                                                                                                                                                                        |
| M3 time engine    | merged      | matches the original's `createFilename()` on 2,640 recorded cases except 7 portal bugs, each confirmed live (`src/time/CLAUDE.md`, `reports/time-live.md`)                                                                                                                                                                       |
| M4 gridded        | merged      | thredds-wms factory, legend, style editor. Full live run in `reports/gridded-smoke.md`: discontinued products marked `ended`, observed lag recorded as `latencyDays`. Still unresolved: acsponppviirscw, acspon20-viirscw, chln21-viirs, nlw410-viirs-w/-m (likely file-name mismatches) and host 500s (ncomeast, cbofs, wcofs). |
| M5 imagery        | merged      | `xyz-time` (OCView, GOES), `arcgis-image` (NNVL); `reports/imagery-live.md`.                                                                                                                                                                                                                                                     |
| M7 reference      | merged      | `kml`, `arcgis-mapserver`, `arcgis-featureserver`, `snapshot-vector`; 27 overlays + 16 reference layers; `reports/overlays-live.md`. NGDC coastline/countries services are gone (unavailable).                                                                                                                                   |
| M9 snapshots      | merged      | `pnpm snapshot` + `.github/workflows/snapshots.yml` (every 3 h; never run on GitHub yet; asks for `actions: write` to trigger the deploy). NDBC stored as compact GeoJSON. NHC untested live (no storms in December).                                                                                                            |
| Latest dates      | merged      | first load opens on the active layer's newest date (`public/snapshots/latest.json`); turning on a lagging layer offers "Go to that date"; Active Layers shows "Latest:".                                                                                                                                                         |
| UI feedback 1     | merged      | layer list open by default (`app.json` → `ui.defaultPanel`), floating and hideable; scale bars bottom-left; theme follows the OS live (`ui.theme`); closable legend; no future dates (latest selectable date = earlier of UTC and local day); status messages beside the drawer.                                                 |
| M8 data access    | branch `m8-data-access` | ERDDAP link, download menu (fileServer / NCSS / ERDDAP subset), 🛒 cart and extent setting (global / view / drawn box). `src/services/dataAccess.ts` matches the original's `downloadData()` and `openERDDAP()` on 660 recorded cases (`gen-data-access-fixtures.mjs`); `reports/data-access-live.md`. Study layers and the Info panel are the other half of M8 (`m8-study-info`).
| M8 study + info, M10, M11, M12 | not started |

## Feedback round 2 and backlog (2026-12-14)

User feedback on the deployed build, plus work queued for later. Each item names its branch once it is picked up.

### UI feedback (in progress)

| #   | Item                                                                                                                                                                                                                                                           | Branch             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| F1  | Legend: the per-layer remove control is a minus-in-a-circle icon; hovering it ~0.5 s shows the tooltip "Remove this layer from the viewer".                                                                                                                    | `ui/legend-round2` |
| F2  | Legend: clicking a layer's name opens or closes that layer's legend; only one layer's legend is open at a time (accordion). Clicking "Legend" still opens/closes the whole legend.                                                                             | `ui/legend-round2` |
| F3  | Legend images: many GetLegendGraphic images have white text. Request dark text where the server supports it (the original sends `LEGEND_OPTIONS=fontColor:0x000000`), otherwise put the image on a dark backing so the text is readable in both themes.        | `ui/legend-round2` |
| F4  | Cursor readout keeps the last lat/lon and shows the zoom level instead of "–" when the pointer leaves the map; it moves to the top-right, just left of the +/− buttons, anchored to the right edge.                                                            | `ui/shell-round2`  |
| F5  | The full-height left navigation bar becomes compact floating icon groups (top group at top-left, Help/Full map at bottom-left), freeing map space. The open panel is joined to its button by a small pointer (caret). Tooltips stay under/next to the buttons. | `ui/shell-round2`  |
| F6  | Attribution line at the bottom of the map, always visible, in the style of the original ArcGIS viewer: `Source: …` listing the basemap's and every active layer's credit, changing as layers change. Per-layer credit comes from config.                       | `ui/shell-round2`  |
| F7  | Everything above works on phones (≤640 px) and tablets.                                                                                                                                                                                                        | all UI branches    |

### Parity work

| #   | Item                                                                                                                                                                                                                                                                                              | Branch           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| P1  | M8: Study Layers (★ clone at a date, drag to reorder → draw order), Info panel (coverage, product page, DOI, ERDDAP, ISO metadata).                                                                                                                                                               | `m8-study-info`  |
| P2  | M8: ERDDAP links (graph page and subset URL for the view and dates), downloads (THREDDS fileServer, NCSS, ERDDAP × global / view / drawn box), download cart (sessionStorage, sequential download, wget/URL list).                                                                                | `m8-data-access` |
| P3  | Sub-daily time is a core feature and must stay supported: hourly and 10-minute products (`t`/`h` codes, GOES, AHI/ABI), hour + 10-minute steppers, latest time per layer, URL `d=YYYY-MM-DDTHH:mmZ`, no future times. Audit every sub-daily product, fix gaps, and add tests so it can't regress. | `feat/sub-daily` |

### Later

| #   | Item                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | Help (?) button: a guided tutorial that walks through the panels, layer types, the date bar, legend and tools (step-by-step tour with highlights, keyboard operable, skippable, remembers it was seen). Part of M12. |
| L2  | README with a screenshot once the display is final (the README stays short: what the site is, the link, licence, credits).                                                                                           |
| L3  | Remaining unresolved gridded layers (see M4 row) and NHC storms live test.                                                                                                                                           |

## Resuming (for the next session or agent)

1. Everything above is merged into `main`; there are no open milestone branches or worktrees.
2. Next: M8 (study layers, info panel, ERDDAP links, downloads, cart), then M10 (analysis), M11 (user data), M12 (help, a11y, docs).
   One agent per milestone in its own worktree, with the same rules: no hard-coded layers, `isCorsHost` for `crossOrigin`,
   the time engine for dates, generic URL codec, opt-in live checks that write to `reports/`, never disable commit signing.
3. Review each branch, run `pnpm check` and `pnpm test:e2e`, check it in the browser, then merge with `--no-ff`.
