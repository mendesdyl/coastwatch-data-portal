# Parity with the original portal

How this site compares with the NOAA CoastWatch Data Portal (https://coastwatch.noaa.gov/cw_html/cwViewer.html). Written 2026-12-14 from the code in `src/`, the config in `public/config/`, `PLAN.md`, `RESEARCH.md`, the `reports/` files and the original's downloaded JS/HTML (`research/source/`, git-ignored). Milestone names are from `PLAN.md`.

**Status words:** **Same** · **Different** (works, but not as the original) · **Added** (not in the original) · **Broken upstream** (the service is down) · **Missing** (not built; milestone named if planned) · **Static limit** (can't be done on static hosting as the original does it) · **Unverified** (not checked against the original or live).

**Short version.** Display, dates (including hour and minute), layer tools, study layers, info, downloads, the cart, point values, time series, the Level-1/2 search, user data (My data) and the toolkit modules are built (M1–M11). The guided tour and notices are built (M12, merging); Lighthouse and a full a11y pass are still to do. The site runs with no relay (`relay.url` is `null`), so point values open in ERDDAP, time series are ERDDAP PNG graphs and L2 search shows NOAA's results page in a movable window; the optional Worker in `relay/` (not deployed) turns on values, interactive charts and in-page L2 results.

## 1. Layers and catalog

| Feature                                             | Status          | Notes                                                                                                                                                                                                                   |
| --------------------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Global gridded products (165 records, 9 categories) | Same            | All 165 are in `layers/gridded.json` (161 `thredds-wms`, 4 ArcGIS/special), grouped like the original's categories. Config-driven, no ids in code.                                                                      |
| Map projection                                      | Different       | EPSG:3857 (original: EPSG:4326). THREDDS WMS serves 3857 directly. Wrap-around at 180°: unverified.                                                                                                                     |
| Basemaps                                            | Different       | 5 (Esri Imagery, Dark Gray, Ocean, NASA Blue Marble, GIBS VIIRS); original has Esri imagery only.                                                                                                                       |
| Status badges (ended / test / unavailable)          | Added           | Original lists TEST and Ended products with no badge. Here: 125 active, 31 ended, 7 test, 2 unavailable among the 165.                                                                                                  |
| Imagery radio (true/false colour, landmask, GOES)   | Same            | 10 entries, one active at a time. Ids cleaned (`tc-goes19`); old ids map through `legacyId`.                                                                                                                            |
| S-NPP true and false colour                         | Broken upstream | S-NPP OCView tiles stop 2026-11-20 (`reports/imagery-live.md`: 404). Marked `ended` in config.                                                                                                                          |
| Special imagery: VIIRS Day-Night Band               | Broken upstream | NGDC ImageServer returns 404 on the original too. Marked `unavailable`.                                                                                                                                                 |
| Special imagery: NNVL true colour                   | Different       | Works, using the path that still exists (`TRUE_daily`; the original's `TRUE_daily_750m` is 404).                                                                                                                        |
| Level-1/2 overlays (27 daily KML/KMZ)               | Same            | Parsed in the browser (star.nesdis is CORS-enabled); the original used Esri's KML service. 20 active, 6 ended, 1 test.                                                                                                  |
| Reference layers                                    | Different       | 16 (original: 14 plus GOES fire and Storm Watcher). See problems below.                                                                                                                                                 |
| NDBC buoys, GOES fire, NHC storms                   | Static limit    | Not CORS-readable. Served from `public/snapshots/` (refreshed by a scheduled Action, every 3 h). NDBC and fire have been fetched; the workflow has not run on GitHub yet; NHC is untested live (no storms in December). |
| High-res `f` sectors (4 TEST layers, zoom ≥ 4)      | Static limit    | The original scrapes THREDDS catalog pages in the browser. Here the sector file lists come from the snapshot. Not individually verified live (smoke check skips the 4).                                                 |
| Contour toggle                                      | Missing         | Disabled in the original too; not built.                                                                                                                                                                                |
| Layer search                                        | Added           | Search box over the layer tree. Original has none (unverified).                                                                                                                                                         |

### Known live problems (layers)

From `reports/gridded-smoke.md` (161 checked, 112 load, 31 ended), `reports/time-live.md`, `reports/overlays-live.md`.

- **Unresolved gridded layers** (404 at every date, likely file-name or template mismatch, needs a per-file check): `acsponppviirscw`, `acspon20-viirscw`, `chln21-viirs`, `nlw410-viirs-w`, `nlw410-viirs-m`.
- **Host 500s** (not our bug; layers stay active): `ncomeast` (NCEI thredds-coastal), `cbofsvib00`, `wcofsavgnc/fc/snc/sfc` (CO-OPS).
- **Stale upstream**, still listed with `latencyDays`: `tchp` (newest 2026-09), `seascapes8`/`seascapes-p8` (2026-06), `mesi`, the `acsporan-*` family (about 68 days), `nceiblendwind*`, the `*-viirs-d` science dailies. Many of these show an empty map at the default date.
- **Ended:** 31 products (GFS, MetOp-A and SCATSAT winds, the non-"14" OHC/MLD/ISO daily layers, MUR-SST EEZ, STAR blended SST, H-8, GOES-17, MetOp-A SST, `chl300-olcilis`).
- **Overlays with no recent file** (404 for 7 days back): Sentinel-1A/1B NRCS and NRCSX, eddy. Their config status is still `active`. Sun/Moon KML ended 2024-12-31 (marked ended).
- **Reference layers unavailable:** NGDC coastlines and world countries (service gone, marked `unavailable`). MPA inventory uses `MPAI_2020_WMS`, the only year that resolves. GOES fire KMZ was last modified 2021-01-25 (mirrored, stale). Global GEBCO contours are drawn as dynamic images, not tiles.

## 2. Dates and time

| Feature                                   | Status           | Notes                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Single date                               | Same             | Date input plus prev/next, Today, and a rolling strip of 5 days centred on the selected date (`ui.dateStrip.days`). Arrow keys and `[` `]` step; the step follows the active layers' native period.                                                                                                                               |
| Date range                                | Different        | The date bar picks one date, like the original's bar. The original's calendar popup could also pick a range; here the tools that use a range own their dates: the time-series tool (start/end), the L2 search (From/To) and the ERDDAP subset in the download menu (optional To). Old `d2=` links still open; the key is ignored. |
| Date changes re-request all active layers | Same             |                                                                                                                                                                                                                                                                                                                                   |
| Time-template engine (`createFilename`)   | Same, with fixes | Matches the original on 2,640 recorded cases except 7 original bugs, each confirmed live (weekly `w` throws in the original; `x` string-concat; month/leap-year errors; UTC vs local date). `src/time/CLAUDE.md`.                                                                                                                 |
| Sub-daily hour and minute                 | Same             | Hour and minute `<select>`s with "UTC", always visible as in the original (disabled with a hint when no sub-daily layer is on), at the finest active step (10-minute `t`, hourly `h`, GOES). Times snap to the layer's slots, are UTC, and never pass now. 12 sub-daily layers audited (`reports/subdaily-live.md`).              |
| 14 LEO L3S composites                     | Different        | These are daily files at 12:00 mislabelled 10-minute in the catalog; here they are daily.                                                                                                                                                                                                                                         |
| `daysback`                                | Same             | Legacy key accepted. App default is `defaultDaysBack: 2`, but a fresh load opens on the first layer's newest date.                                                                                                                                                                                                                |
| No future dates                           | Added            | Latest selectable date is the earlier of UTC and local day. Original: unverified.                                                                                                                                                                                                                                                 |
| Rolling latest date                       | Added            | `latest.json` snapshot gives each layer's newest date/time; "Go to that date" prompt when a layer lags; "Latest:" in Active Layers.                                                                                                                                                                                               |
| Reference date readout at the cursor      | Unverified       | Listed in `RESEARCH.md` §4; no equivalent found in `src/`.                                                                                                                                                                                                                                                                        |

Live time problems: `acsponppviirsl3-u` stopped 2026-11-02; the newest slot of several sub-daily layers is 3 to 10 h old (AVHRR arrive in batches), so "Today" lands on a lagged time. `acspoh08`, `acspog17`, `acspomaavhrr` have no files (ended).

## 3. Map tools

| Feature                                | Status     | Notes                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pan, zoom, keyboard pan/zoom           | Same       |                                                                                                                                                                                                                                                                                                                                                         |
| Scale bar                              | Same       | Metric and imperial, bottom-left.                                                                                                                                                                                                                                                                                                                       |
| Cursor lat/lon readout                 | Same       | Top-right; keeps the last position and shows the zoom level.                                                                                                                                                                                                                                                                                            |
| Status messages                        | Same       | Busy, loaded and error messages beside the drawer.                                                                                                                                                                                                                                                                                                      |
| Full Map mode                          | Same       | Hides panels and rail.                                                                                                                                                                                                                                                                                                                                  |
| Side panel                             | Different  | Floating drawer opened from compact icon groups (Layers, Active layers as a count, Basemaps, Cart with a badge, Help) rather than a collapsible menu.                                                                                                                                                                                                   |
| Remove all layers                      | Same       | "Remove all" in Active Layers.                                                                                                                                                                                                                                                                                                                          |
| Attribution line                       | Same       | "Source:" line from config credits, bottom-right, sized to its text.                                                                                                                                                                                                                                                                                    |
| Point value on click (GetFeatureInfo)  | Different  | Click (or Enter on the map for its centre) opens a popup for each visible gridded layer. Without the relay it shows ERDDAP's own value table in a small frame (hosts that allow framing; a click on it opens the ERDDAP page) plus an "Open value in ERDDAP" link (THREDDS is not CORS-readable); with the relay it shows the value via GetFeatureInfo. |
| Export map as PNG                      | Missing    | The original has a print button that is commented out in the HTML (unverified whether it works). Canvas export would fail with non-CORS layers anyway.                                                                                                                                                                                                  |
| Click popups on KML and point features | Unverified | No click handler found in `src/`; the original opens popups for CSV/KML features.                                                                                                                                                                                                                                                                       |

## 4. Active (study) layers

| Feature                                    | Status | Notes                                                                              |
| ------------------------------------------ | ------ | ---------------------------------------------------------------------------------- |
| ★ clone a layer at the current date        | Same   | A pinned clone keeps its own date (`d=` in the URL), so two dates can be compared. |
| Reorder to change draw order               | Same   | Drag, Alt+Arrow or Up/Down buttons (keyboard operable; original is mouse drag).    |
| Per-layer hide, opacity, remove            | Same   |                                                                                    |
| Palettes (10 portal buttons)               | Same   | Plus the other ncWMS palettes in `palettes.json`.                                  |
| Range sliders (linear/log), manual min/max | Same   | Kelvin products also show °C and °F.                                               |

## 5. Legend

| Feature                                    | Status     | Notes                                                                                                         |
| ------------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------- |
| Colour bar (GetLegendGraphic)              | Different  | White backing in both themes, because ncWMS ignores the original's `LEGEND_OPTIONS=fontColor` (checked live). |
| File name of the selected product          | Same       | Caption in the open legend.                                                                                   |
| Closable legend, one open at a time        | Added      | Accordion plus a remove control per layer.                                                                    |
| Legends for KML, ArcGIS and imagery layers | Unverified | Depends on `registerLegendBuilder` per source type.                                                           |

## 6. Data access

Verified live by `reports/data-access-live.md` on 2026-12-15: **44 of 52 requests returned 200**, one product per time code, box W-70.5 S41 E-69.5 N42.

| Feature                                                   | Status       | Notes                                                                                                                                                                           |
| --------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERDDAP link (page and graph for current dates and extent) | Same         | URLs are checked against the original's `openERDDAP()` output in a fixture test.                                                                                                |
| Download: THREDDS `fileServer` (whole file)               | Same         |                                                                                                                                                                                 |
| Download: NCSS subset                                     | Same         |                                                                                                                                                                                 |
| Download: ERDDAP subset                                   | Same         |                                                                                                                                                                                 |
| Extent: global, view, drawn rectangle                     | Same         | The original's User Settings modal; here a panel, and the rectangle can also be typed. Not stored in the URL or in storage (original forgets it too).                           |
| Cart: add, list, sequential "Download Now" (300 ms)       | Same         | `sessionStorage` (the original too).                                                                                                                                            |
| Cart: save list                                           | Different    | Saves an executable `CoastWatch_wget_list.sh` and can copy the URL list. The original's cart saves a text list (no `wget` string found in its source: unverified exact format). |
| Aggregation layers (`N`, `S`, `T`) as downloads           | Static limit | Not files, so no `fileServer` link.                                                                                                                                             |

Known live failures (`reports/data-access-live.md`):

- NCSS 500: `mesi`, `nrcs-sar`.
- ERDDAP 404: `nceiblendmthwind`, `nrcs-sar`.
- No date with data in 60 days: `acsponppviirscw`, `chl-viirs-w`, `seascapes8`, `seascapes-m`.
- ERDDAP needs an earlier date than the THREDDS file for `chl-n20-viirs-x` and `chl-viirs-m` (ERDDAP lags).

## 7. Level-1/2 spatial search

| Feature                                                               | Status       | Notes                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draw point or polygon, pick spacecraft and product, search            | Same         | Panel with point/polygon drawing, typed lon/lat, "map centre" and "map view" keyboard alternatives, 17 spacecraft and their products from `config/l2search.json`, From/To dates. URLs match the original's `cwsearch()` for every spacecraft and product.                                                                        |
| Results panel (thumbnails, PNG, NetCDF, footprint, wget list, paging) | Different    | Without the relay: Search shows NOAA's own results page, as-is, in a movable window (sandboxed iframe, with an "Open in new tab" link). With the relay: parsed results in the same window (only text and https URLs kept), footprints on the map, FTP/wget lists, paging done in the page because the live CGI ignores `offset`. |
| Why                                                                   | Static limit | `cwn_L2.cgi` returns an HTML fragment with no CORS, so in-page results need the relay.                                                                                                                                                                                                                                           |
| Daily L1/L2 swath KML overlays                                        | Same         | These are separate and built (section 1).                                                                                                                                                                                                                                                                                        |

## 8. Time series and analysis

| Feature                         | Status    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Time series at a point          | Different | ⌖ tool on the 70 layers with a time-series template. Point by click, "map centre" or typed lat/lon; window defaults to the 15 days up to the selected date. Without the relay: ERDDAP's PNG graph plus CSV/JSON/ERDDAP links. With the relay: an SVG chart with a data table and "keep earlier series" (no Plotly). URLs match the original's `buildTimeSeriesURL()` on 420 cases, apart from three curated layers (see below). |
| OceanWatch Data Quality Monitor | Missing   | Not ported: disabled in the original too (code present, button off).                                                                                                                                                                                                                                                                                                                                                            |

## 9. Info dialog

| Feature                                            | Status    | Notes                                                                                                                                                                   |
| -------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sample image, description                          | Same      |                                                                                                                                                                         |
| Product page, DOI, ERDDAP page, ISO metadata links | Same      |                                                                                                                                                                         |
| Time step and latest date                          | Added     | Latest comes from the snapshot.                                                                                                                                         |
| Temporal and geographic coverage                   | Different | The original reads WCS GetCapabilities in the page. That is not CORS-readable, so the dates of every service come from the scheduled `coverage.json` and `latest.json`. |

## 10. Settings

| Feature                               | Status     | Notes                                                     |
| ------------------------------------- | ---------- | --------------------------------------------------------- |
| User Settings modal (download extent) | Different  | Moved into the download tools and cart panel (section 6). |
| OS light/dark theme                   | Added      | Follows `prefers-color-scheme` live (`ui.theme: system`). |
| Basemap choice                        | Added      | Rail panel.                                               |
| Other original settings               | Unverified | Not itemised from `cwViewer.html`.                        |

## 11. Help, tutorials, notices

| Feature                                                            | Status    | Notes                                                                                                        |
| ------------------------------------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------ |
| Help panel                                                         | Different | Keyboard shortcuts, links, attribution. Original: icon legend and layout diagram.                            |
| Tutorial videos (5) and guided tour                                | Different | Guided tour from `tour.json` (Help → Take the tour, and a first-visit prompt). Videos not reused.            |
| Notice modals (shutdown, maintenance, data issues), Overview modal | Different | Dismissible banners from `notices.json` (dated, by severity; critical ones also in Help). No Overview modal. |
| Source information / attribution modal                             | Different | Always-visible "Source:" line and credits in config.                                                         |
| Hover tooltips on icons                                            | Same      | `title` plus `aria-label` on icon buttons.                                                                   |

## 12. Permalinks and sharing

| Feature                                            | Status    | Notes                                                                                                                   |
| -------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| Read `?layer…=&lat=&lon=&z=&date=&daysback=&time=` | Same      | Legacy keys still work; old ids resolve through `legacyId`.                                                             |
| First layer skipped (original bug)                 | Fixed     |                                                                                                                         |
| URL follows the map                                | Added     | View, layers, styles, dates, basemap and pinned clones are written to the URL (debounced, with history and `popstate`). |
| "Create a shareable link" button                   | Different | The original has a button that builds a link. Here the address bar is the link; no button.                              |
| Random featured layer with no params               | Different | Original loads one at random; here `featuredLayers` in `app.json` (3 ids). Exact start-up behaviour: unverified.        |

## 13. User data and toolkit

User data (M11a):

| Feature                                            | Status    | Notes                                                                                                                                                                                                                                             |
| -------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drag and drop a CSV file                           | Same      | Drop on the map or the My data panel; a file picker is the keyboard path. Lat/lon columns found case-insensitively (lat, latitude, y / lon, long, lng, longitude, x). Points with a popup of every field; http(s) values are links.               |
| Paste a CSV / KML / KMZ / GeoJSON link             | Added     | The original took a dropped URL for CSV only. Needs a server that allows cross-origin reads (or the optional relay); otherwise the panel says so and suggests downloading the file.                                                               |
| KML, KMZ and GeoJSON files                         | Added     | Not in the original's drop target. KML styling is not kept (fields and geometry are).                                                                                                                                                             |
| ArcGIS MapServer / FeatureServer / ImageServer URL | Same      | FeatureServer layer: queried as GeoJSON per view. MapServer: tiled export (sublayer via `show:N`). ImageServer: image export. `crossOrigin` only for CORS hosts in `app.json`.                                                                    |
| Draw points with icons and size                    | Different | 30 icons (config `userdata.json`, SVG paths, not the original's PNG set), 8 colours, size 12-64 px. Wide screens keep the tool on until stopped; phones place one point and return to the drawer. "Add point at map centre" is the keyboard path. |
| Draw polylines (track lines)                       | Same      | Colour from the colour choice. No keyboard path for drawing a line.                                                                                                                                                                               |
| Clear and remove                                   | Same      | Remove a layer, remove one drawn item, or remove everything.                                                                                                                                                                                      |
| Export                                             | Added     | GeoJSON and KML of files and drawings (the original has no export of user data). ArcGIS services are not exported.                                                                                                                                |
| Data stays in the browser (stated in the UI)       | Same      | Stated at the top of the panel. Layers are saved in localStorage (reload keeps them); a layer too big for the storage budget works for the visit and is flagged "not saved". Not in the URL.                                                      |
| Active layers, legend and credits                  | Added     | User layers are listed in Active layers (hide / remove), in the legend (name chip) and in the "Source:" line, titled by file name.                                                                                                                |

Not done: the original's CSV date field / track animation, per-layer icon styling of imported CSV points, keyboard browsing of imported features (the popup opens from a click).

Toolkit (M11b):

| Feature                                                    | Status    | Notes                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Toolkit picker (Water, Estuaries, Ponds, GIS, TurtleWatch) | Same      | A "Toolkit" rail button (key `t`) with a module select; modules come from `public/config/toolkit.json`.                                                                                                                                                                                                            |
| Water: GIS services to add to the map                      | Different | Original: links to drag onto the map. Here each service is a checkbox that adds a layer (Active layers, Source line, URL). The Esri World Lakes service the original names no longer exists; Esri's Natural Earth lakes layer replaces it. NWS and CO-OPS services are drawn as server images (their own symbols). |
| Estuaries: EPA point layer                                 | Same      | 84 estuaries from `epa-estuaries.json` (snapshot of the star CSV). Click one, or pick from the list.                                                                                                                                                                                                               |
| Estuaries: Annual, Monthly, By month graphs                | Different | Same three graphs and ± standard deviation bars, drawn as SVG instead of dygraphs, with a data table. Data are read from `epa-series.json`, a snapshot of `coastwatch.noaa.gov/cw_html/EPA_estuary_SST_all.csv` (no CORS), refreshed by the scheduled job.                                                         |
| Estuaries: Trendline                                       | Same      | Linear regression over the plotted points, drawn on request, with slope per decade and R².                                                                                                                                                                                                                         |
| Estuaries: extent polygon                                  | Same      | "Outline on map" fetches the Esri paths file from the CORS-enabled star mirror of `.../epa/sst/wkt/<id>.json` and zooms to it.                                                                                                                                                                                     |
| Estuaries: Satellite Data tab                              | Different | The three MUR SST EEZ layers (daily, monthly, annual) are checkboxes in the module; the original's "date range 2007-2021" text is not repeated (the graph data run to 2023).                                                                                                                                       |
| Estuaries: External Data tab                               | Same      | Links to ERDDAP, EPA EnviroMapper and USGS National Map (the old `hydromaintenance` host is gone; `hydro.nationalmap.gov` replaces it).                                                                                                                                                                            |
| Cape Cod Ponds: class-break points + legend                | Same      | Five classes ("Totally Unsuitable" to "Eminently suitable") and colours from config; the legend is in the panel.                                                                                                                                                                                                   |
| Cape Cod Ponds: Annual and Monthly graphs                  | Different | Same as the original (no trendline, y from 0); data from `sdd-series.json`, a snapshot of `NOAA_ponds3.csv`. Extent from the star mirror.                                                                                                                                                                          |
| GIS Services: directory links                              | Same      | NWS, NCEI, Response Imagery, plus the EPA and USGS directories the original listed under Estuaries.                                                                                                                                                                                                                |
| TurtleWatch: info box                                      | Same      | Text, link to PIFSC, and a checkbox for the existing TurtleWatch layer (the original's "lock to date" button is not needed: the layer follows the date bar).                                                                                                                                                       |
| Relay for the graph CSVs                                   | Missing   | If the series snapshot is missing the panel links to the source CSV. It does not fetch the CSV through the relay.                                                                                                                                                                                                  |

Snapshots: `epa-series.json` and `sdd-series.json` are new (`pnpm snapshot --only=series`). Live check: `pnpm check:toolkit-live` writes `reports/toolkit-live.md`.

## 14. Accessibility and mobile

| Feature                                                    | Status     | Notes                                                                                                                                  |
| ---------------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Keyboard operation, visible focus, labels on every control | Added      | Project rule; `Esc` closes the drawer; panel shortcuts `l a b ?`. Original: unverified, built on ArcGIS 3 and Bootstrap 3.             |
| Automated checks                                           | Added      | axe scans in e2e for layers, data access and study/info; WCAG 2.1 AA contrast tokens. A full a11y pass is M12.                         |
| `prefers-reduced-motion`                                   | Added      |                                                                                                                                        |
| Phones and tablets                                         | Added      | Layouts for ≤ 640 px; drawer closed and legend collapsed on phones; e2e runs a Pixel 7 project. Original: not responsive (unverified). |
| Lighthouse ≥ 90                                            | Unverified | Target for M12; not measured.                                                                                                          |

## 15. What this site adds

- The URL is the whole state (view, layers, styles, dates), with legacy links still working.
- A scheduled snapshot of latest dates, sector lists, buoys, storms and fire, so the app starts on data that exists.
- Status badges and notes (ended, test, unavailable, stale) on layers.
- OS theme, five basemaps, a layer search box, and a closable accordion legend.
- Executable wget script and URL-list copy in the cart.
- Keyboard reordering of study layers, and mobile layouts.
- Time series that the original offers but NOAA has retired: `chln21-viirs` (ERDDAP `noaacwN21VIIRSchlaDaily` is gone; only a 750 m Pacific sector, `noaacwN21VIIRSchlaDailyVV00`, exists, so no chart or ERDDAP subset is offered). `geocurrent-u` and `geocurrent-v` use `noaacwBLENDEDNRTcurrentsDaily` (`u_current`, `v_current`) instead of the missing `noaacwBLENDEDSQsshDaily`.
- Movable, resizable windows (time series, L1/L2 results): drag by the title bar or move with the arrow keys, sizes from `ui.windows` in app.json, position remembered per session, a bottom sheet on phones.
- Open source, config-driven: a new layer is JSON, and the time engine is unit-tested against the original.
- Fixes for seven bugs of the original's time templates, and the skipped-first-layer permalink bug.

## 16. Not possible on static hosting (and what replaces it)

| Needed                                                          | Why                                                   | Replacement                                                                                                                                                                      |
| --------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Point values, time-series data, L2 search results, WCS coverage | THREDDS, ERDDAP and `cwn_L2.cgi` send no CORS headers | Optional relay (`relay/` Worker, not deployed; `relay.url` is `null`) or links and ERDDAP PNG graphs; snapshots for the rest. Best fix: NOAA adds `Access-Control-Allow-Origin`. |
| NDBC, NHC, GOES fire, EPA and SDD CSV, high-res sector lists    | Not CORS-readable                                     | `public/snapshots/` from a scheduled Action.                                                                                                                                     |
| Export map as PNG                                               | Non-CORS layers taint the canvas                      | Not offered.                                                                                                                                                                     |
