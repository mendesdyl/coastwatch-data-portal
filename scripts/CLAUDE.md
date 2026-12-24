# scripts: Node tooling (plain ESM JS, run with `node`)

| Script                         | What                                                                                                                                                                                                       | When                                                                                                                                |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `extract-catalog.mjs`          | Downloads the live portal JS into `research/source/` (git-ignored) and writes `research/catalog/*`                                                                                                         | When the live portal changes. Don't reformat it (it is in `.prettierignore`).                                                       |
| `gen-config.mjs`               | `research/catalog/*.raw.json` + `config-overrides.json`, `config-versions.json`, `config-fallbacks.json` → `public/config/layers/{gridded,swaths}.json`                                                    | After extraction or an override edit (`pnpm gen:config`)                                                                            |
| `gen-time-fixtures.mjs`        | Runs the ORIGINAL `createFilename()` (via `lib/portal-time.mjs`) for every product on edge dates → `src/time/fixtures/portal-urls.json`                                                                    | After re-extracting the portal                                                                                                      |
| `gen-data-access-fixtures.mjs` | Runs the ORIGINAL `downloadData()` and `openERDDAP()` in a vm (file names from `createFilename()`) → `src/services/fixtures/data-access-urls.json`                                                         | After re-extracting the portal                                                                                                      |
| `gen-l2search-fixtures.mjs`    | Runs the ORIGINAL `showValue()`/`cwsearch()` in a vm for every spacecraft/product → `src/services/fixtures/l2search-urls.json` (`CW_SOURCE_DIR` points at `research/source/`)                              | After re-extracting the portal                                                                                                      |
| `gen-timeseries-fixtures.mjs`  | Runs the ORIGINAL `buildTimeSeriesURL()` in a vm for every `ncPlotVar` product, point and window → `src/services/fixtures/timeseries-urls.json` (`PORTAL_SOURCE=<dir>` if `research/source/` is elsewhere) | After re-extracting the portal                                                                                                      |
| `check-data-access-live.mjs`   | One product per time code: finds a date with data and requests every generated download link (bodies not read) → `reports/data-access-live.md`                                                             | `pnpm check:data-access-live` (needs `LIVE=1`)                                                                                      |
| `check-time-live.mjs`          | One product per time code against live THREDDS; compares with the original → `reports/time-live.md`                                                                                                        | After engine changes (`pnpm check:time-live`)                                                                                       |
| `snapshot/index.mjs`           | Writes `public/snapshots/` (latest dates, `f` sectors, NDBC, NHC, fire, EPA, SDD, EPA/SDD graph series, ERDDAP newest times); one failing source keeps its previous file                                   | `pnpm snapshot [--only=a,b --budget=s]`; the deploy workflow runs it every 3 h and before each deploy (nothing is pushed to `main`) |
| `check-toolkit-live.mjs`       | Every service, CSV, extent file and link the Toolkit uses, with CORS headers → `reports/toolkit-live.md`                                                                                                   | `pnpm check:toolkit-live` (needs `LIVE=1`)                                                                                          |
| `validate-config.mjs`          | JSON Schema + cross-file checks for `public/config`                                                                                                                                                        | `pnpm build` and CI run it                                                                                                          |

Rules:

- Generation is deterministic. `gen-config.test.mjs` fails when the committed layer files differ from
  the generator's output, so commit the regenerated files with the change that caused them.
- Curate generated layers only through `config-overrides.json` (keyed by portal/legacy id; deep merge;
  `null` deletes a field). Unknown keys fail generation.
- `config-versions.json` holds each layer's `version` and `dataType` (`NRT`|`STD`) with short `evidence` (not published).
  Enter only what the provider states (title, file name, file attribute, NASA's Worldview config, Copernicus product id); a
  GHRSST `v02.0-fv01.0` is the format version, not the product's. The generator then drops that `v<version>` from the
  title, unless two titles would become equal. Stand-ins carry both in their `config-fallbacks.json` product.
- Stand-in services live in `config-fallbacks.json`: reusable `products` (a `LayerFallback` plus `serviceUnits`, turned into
  `source.units` for each layer), `layers` (layer id → ordered product keys or `{use, ...overrides}`) and `notes` (statusNote by
  layer id). Never set `start` on a `pacioos-erddap` CoralTemp fallback before 2003-01-01 (the 1985-2002 data is research-only),
  and give every `copernicus-marine` one a credit with the product DOI. Live checks: `reports/fallback-services-2026-12-24.md`
  and `reports/missing-layers-2026-12-24.md`.
- Each exported helper gets a unit test (`*.test.mjs`, picked up by Vitest).
- Scripts that call NOAA live (smoke checks, snapshots) write their results to `reports/` or
  `public/snapshots/`, and send a generic User-Agent with no personal details.
- `latest.json` records `latest` (+ `latestTime`) and each layer's first date `start` (+ `startTime` for sub-daily).
  THREDDS aggregations read it from the capabilities for free; file layouts use `findEarliest` (oldest-first,
  catalog folder lists), looked up only while `start` is missing. Ended layers are skipped once they have a `start`.
- `slots.json` records, for each sub-daily layer, which grid slots of the last `snapshots.slotDays` days have a file (day folders via the shared `ctx.listing` cache, GOES slot folders, or the WMS time dimension). An idle layer (`latest` older than the window) is recorded as empty days without requests.
- `coverage.json` (`sources/coverage.mjs`, pure parts in `lib/coverage.mjs`) has `down` (layers whose own files are gone or
  whose server answers maps with an error, with the day first seen) and `sources` (first and last date of every other
  service, by `core/sourceKey.ts`; `gaps` = days missing in between, for daily `erddap-picture` sets). A layer in `down` without a backup gets the red (i). Maps are only tried for layers
  that no other service draws and for ended ones, at most three at once per host and within a budget; each run starts
  elsewhere in the list, and what was not reached keeps its last result. An unreachable or busy server marks nothing.
- `erddap.json` (`sources/erddap.mjs`, pure parts in `lib/erddap.mjs`) asks each ERDDAP server the layer configs link to
  for `allDatasets.csv?datasetID,maxTime,timeSpacing` (one request per server) and keeps only the datasets the layers use.
  ERDDAP lists only the datasets it has loaded, so a restarting server answers with a few: an id missing from a reply,
  like every id of a failing server, keeps its previous entry.
