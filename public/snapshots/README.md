Written by `pnpm snapshot` (milestone M9). The deploy workflow (`.github/workflows/deploy.yml`) runs it every 3 h
and before every deploy, and publishes the result without committing it, so the files in git are only a fallback
that `pnpm snapshot` can refresh in a pull request. Do not edit by hand. Formats of the shared files: `src/services/snapshots.ts`.

A file is rewritten only when its content changes, so `generated` is the time of the last change, not of
the last run. `index.json` lists every file with `ok` and a short `note`; when a source fails, its previous
file stays and `ok` is `false`.

| File                      | Source                                                    | Content                                                                                                         |
| ------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `latest.json`             | THREDDS catalogs, WMS GetCapabilities, OCView listings    | `layers[id] = { latest, latestTime? }`: newest date whose file exists (gridded layers via the time engine; imagery via `source.latest.listing`) |
| `coverage.json`           | THREDDS catalogs, one small map per layer without a backup, and each backup service's own date list | `down[layer id] = { state: "removed" \| "empty" \| "error", detail?, since }`: layers whose own source has nothing to show; `sources[key] = { start, end }`: first and last day of every other service's data set (`key`: `src/core/sourceKey.ts`). A layer or service that could not be asked keeps its previous entry |
| `slots.json`              | THREDDS day folders / WMS time dimension / GOES slot folders | `days` (window length, `snapshots.slotDays` in `app.json`), `layers[id] = { step, days[YYYY-MM-DD] = "HHmm,HHmm,..." }`: the grid slots of each UTC day that have a file, for every sub-daily layer (about 12); `""` is a day without any file; today is partial; a layer that fails to list keeps its previous entry |
| `sectors/<layer id>.json` | per-sector THREDDS catalogs (`f` layers)                  | `dates[date] = [{ sector, path, extent }]`; `path` is appended directly to the layer's `source.base` (no slash) |
| `ndbc-buoys.geojson`      | `ndbc.noaa.gov/kml/marineobs_as_kml.php?sort=owner`       | GeoJSON FeatureCollection, one Point per station (about 430 KB, from a 1.5 MB KML), refreshed at most every 6 h; `owners` is an index table, `properties.owner` indexes it |
| `goes-fire.kmz`           | `ospo.noaa.gov/data/spl/kmlfiles/fire/GOESWfire.kmz`      | KMZ mirror; the origin file was last modified 2021-01-25, and `index.json` notes when it is stale               |
| `nhc-storms.geojson`      | NHC `CurrentStorms.json` + cone, track and best-track KMZ | GeoJSON FeatureCollection (`properties`: `storm`, `stormName`, `kind`, `name`); empty when no storm is active    |
| `epa-estuaries.json`      | star `epa_locations.csv`                                  | `estuaries[] = { id, state, name, lon, lat }`                                                                   |
| `sdd-ponds.json`          | star `sdd_locations.csv`                                  | `{ year, ponds[] = { id, town, name, lon, lat, sdd } }`                                                         |
| `epa-series.json`, `sdd-series.json` | `coastwatch.noaa.gov/cw_html/EPA_estuary_SST_all.csv`, `.../ssd/NOAA_ponds3.csv` (no CORS) | `{ origin, unit, columns, series[id] = { annual: [year, value...][], monthly: [year, month, value...][] } }`; EPA values are `sst, sd`, SDD `sdd`; a missing month is `null` |
| `erddap.json`             | `<erddap>/tabledap/allDatasets.csv?datasetID,maxTime,timeSpacing`, once per ERDDAP server in the layer configs | `datasets[ERDDAP id] = { maxTime, timeSpacing? }` (newest time on the axis; average step in seconds) for the datasets the layers link to; an id a reply lacks (ERDDAP restarting) or a failing server's ids keep their previous entry. Read lazily by the point popup and the time-series tool |
