# scripts: Node tooling (plain ESM JS, run with `node`)

| Script                         | What                                                                                                                                                                                                       | When                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `extract-catalog.mjs`          | Downloads the live portal JS into `research/source/` (git-ignored) and writes `research/catalog/*`                                                                                                         | When the live portal changes. Don't reformat it (it is in `.prettierignore`).     |
| `gen-config.mjs`               | `research/catalog/*.raw.json` + `config-overrides.json` → `public/config/layers/{gridded,swaths}.json`                                                                                                     | After extraction or an override edit (`pnpm gen:config`)                          |
| `gen-time-fixtures.mjs`        | Runs the ORIGINAL `createFilename()` (via `lib/portal-time.mjs`) for every product on edge dates → `src/time/fixtures/portal-urls.json`                                                                    | After re-extracting the portal                                                    |
| `gen-data-access-fixtures.mjs` | Runs the ORIGINAL `downloadData()` and `openERDDAP()` in a vm (file names from `createFilename()`) → `src/services/fixtures/data-access-urls.json`                                                         | After re-extracting the portal                                                    |
| `gen-l2search-fixtures.mjs`    | Runs the ORIGINAL `showValue()`/`cwsearch()` in a vm for every spacecraft/product → `src/services/fixtures/l2search-urls.json` (`CW_SOURCE_DIR` points at `research/source/`)                              | After re-extracting the portal                                                    |
| `gen-timeseries-fixtures.mjs`  | Runs the ORIGINAL `buildTimeSeriesURL()` in a vm for every `ncPlotVar` product, point and window → `src/services/fixtures/timeseries-urls.json` (`PORTAL_SOURCE=<dir>` if `research/source/` is elsewhere) | After re-extracting the portal                                                    |
| `check-data-access-live.mjs`   | One product per time code: finds a date with data and requests every generated download link (bodies not read) → `reports/data-access-live.md`                                                             | `pnpm check:data-access-live` (needs `LIVE=1`)                                    |
| `check-time-live.mjs`          | One product per time code against live THREDDS; compares with the original → `reports/time-live.md`                                                                                                        | After engine changes (`pnpm check:time-live`)                                     |
| `snapshot/index.mjs`           | Writes `public/snapshots/` (latest dates, `f` sectors, NDBC, NHC, fire, EPA, SDD, EPA/SDD graph series); one failing source keeps its previous file                                                        | `pnpm snapshot [--only=a,b --budget=s]`; the Snapshots workflow runs it every 3 h |
| `check-toolkit-live.mjs`       | Every service, CSV, extent file and link the Toolkit uses, with CORS headers → `reports/toolkit-live.md`                                                                                                   | `pnpm check:toolkit-live` (needs `LIVE=1`)                                        |
| `validate-config.mjs`          | JSON Schema + cross-file checks for `public/config`                                                                                                                                                        | `pnpm build` and CI run it                                                        |

Rules:

- Generation is deterministic. `gen-config.test.mjs` fails when the committed layer files differ from
  the generator's output, so commit the regenerated files with the change that caused them.
- Curate generated layers only through `config-overrides.json` (keyed by portal/legacy id; deep merge;
  `null` deletes a field). Unknown keys fail generation.
- Each exported helper gets a unit test (`*.test.mjs`, picked up by Vitest).
- Scripts that call NOAA live (smoke checks, snapshots) write their results to `reports/` or
  `public/snapshots/`, and send a generic User-Agent with no personal details.
- `latest.json` records `latest` (+ `latestTime`) and each layer's first date `start` (+ `startTime` for sub-daily).
  THREDDS aggregations read it from the capabilities for free; file layouts use `findEarliest` (oldest-first,
  catalog folder lists), looked up only while `start` is missing. Ended layers are skipped once they have a `start`.
