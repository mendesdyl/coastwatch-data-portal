# public/config: the app's data

Everything the app shows is defined here; `src/` has no layer ids.

- `app.json`: view, basemaps, featured layers, relay URL (`null` = off), host CORS table, layer
  files to load, modules on/off.
- `app.json` `ui.windows.<id>`: size (`width`, `height`, `minWidth`, `minHeight`), `phoneHeight` and first `anchor`/`x`/`y` of the movable windows (`timeseries`, `l2results`).
- `app.json` `ui.maxPanelHeight` (fraction of window height, 0.3 to 1, default 0.6): tallest the left drawer may be on desktop (never below 240px; phones use the full sheet). `ui.legend.startCollapsed` (default true): the legend loads showing only its Legend (N) toggle and close button; phones always do.
- `app.json` `ui.dateBar.collapseBelowHeight`: viewport height (CSS px, default 420, 0 = off) below which the date bar retracts to its pill.
- `layertree.json`: drawer groups → ordered layer ids.
- `palettes.json`: palette ids, labels and swatch colours.
- `layers/*.json`: `{ "layers": [LayerConfig, ...] }`. Shapes are in `src/core/types.ts` and
  `schemas/`. `gridded.json` and `swaths.json` are **generated** by `pnpm gen:config` from
  `research/catalog/`; hand edits go in `scripts/config-overrides.json`, or they're lost on regeneration.
- Every file names its schema in `"$schema"`. `pnpm validate:config` checks the schemas plus the
  cross-file rules (unique ids and legacyIds, tree ids exist, palettes exist, default basemap exists).
- Adding a layer = adding JSON. If it needs a new `source.type`, that's a code change in
  `src/map/sources/`.
- `hosts.<host>.outsideRange: true` means the host's WMS honours BELOWMINCOLOR/ABOVEMAXCOLOR (verified in `reports/palette-params-live.md`); the "outside the range" control is hidden for other hosts. A layer's `style.outside` (`below`/`above`: `default`|`extend`|`transparent`) sets its default.
- Hosts: add any new host to `app.json` `hosts` with `cors: true` only after checking for an
  `Access-Control-Allow-Origin` response header.
- `layers/imagery.json` is **hand-curated** (10 entries, not generated): the OCView and GOES true-colour
  radio group (`exclusiveGroup: "imagery"`, `legacyId` = the old radio id). The special-imagery group
  (`exclusiveGroup: "special-imagery"`: DNB, NNVL) lives in generated `gridded.json` and is set through
  `scripts/config-overrides.json`.
- `xyz-time` URL tokens: `{z}` (grid level + `grid.zoomOffset`), `{x}`, `{y}` (row from the top), `{-y}`
  (TMS row from the bottom), and time tokens `{YYYY} {MM} {DD} {YYYYMMDD} {DOY} {HH} {mm}`. Level z has
  tiles of `180/2^z` degrees and resolution `180/tileSize/2^z`. `time.code` is informational for these;
  `time.step` drives the date bar (`PT10M` shows the time input), `time.lagMinutes` sets the default slot.
- `layers/reference.json` is **hand-written** (the catalog has no reference layers). `snapshot-vector` layers name a file under `public/snapshots/`; if it is missing the layer list disables the layer with a reason.
- **Credits (`attribution`)**: shown in the map's "Source:" line, in draw order after the basemap's, de-duplicated. Gridded and swath
  credits are derived by the generator (`CREDIT_RULES` and `SWATH_CREDIT_RULES` in `scripts/gen-config.mjs`: serving host first, then
  product family from the portal id; fallback "NOAA CoastWatch"). Change a single layer through `config-overrides.json`
  (`"attribution": "..."`). Hand-written layers (imagery, reference) carry their own. Keep credits short; no trailing full stop.
- **Toolkit** (`toolkit.json`, schema `toolkit.schema.json`, named by `app.json` → `toolkitFile`; panel hidden when `modules.toolkit` is false): modules of type
  `services` (layers to add), `links`, `info` and `points`. A `points` module names a `snapshot-points` layer and a series snapshot
  (`epa-series.json`, `sdd-series.json`, written by `scripts/snapshot`) and defines its graphs. The layers it names live in `layers/toolkit.json`
  (hand-written, group `toolkit`, also listed in `layertree.json`). `snapshot-points` layers may carry `classes` (a class-break renderer whose labels
  also make the legend in the panel).
- `userdata.json` (schema `userdata.schema.json`, named by `app.json` `userDataFile`): My data limits, the 30 marker icons (24x24 SVG path data, optional `anchor`) and colours. `modules.userData` turns the panel off.
- `tour.json` (schema `tour.schema.json`, `app.json` `tourFile`) and `notices.json` (schema `notices.schema.json`, `noticesFile`): see `src/ui/CLAUDE.md`. A tour step's `target` is a path of CSS selectors, each inside the shadow root of the previous match (`fallback` lists other paths); a step whose target is missing or hidden is skipped. `notices.json` ships empty; `start`/`end` are ISO dates (whole UTC days, `end` inclusive), critical notices are also listed in Help.
- **Feature popups (`popup` on a layer, `app.json` `ui.featurePopup`).** `kml` and `snapshot-vector` layers show `{name}`/`{@id}` and their sanitised description with no config; other families show nothing until `popup` is set; `popup: false` turns a layer off. Keys: `title` (templates, first non-blank wins), `fields` (`format`, `units`, `split`), `description` (`html`|`fields`|`text`|false), `hide`, `links` (a template that is a single `{field}` is used unencoded), `linksField`, `skip`, `query` (arcgis-mapserver: `layer`, `tolerancePx`, `maxRecords`), `live` (`usgs-iv`|`coops-latest`). Services read by `query`/`live` need their host in `hosts` with `cors: true` (checked for `Access-Control-Allow-Origin`). Swath and EEZ popups are set in `scripts/config-overrides.json` (merged into the generated files).
