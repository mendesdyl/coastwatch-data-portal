# NOAA CoastWatch Data Portal: research for an OpenLayers rebuild

Researched 2026-12-14 against the live viewer at https://coastwatch.noaa.gov/cw_html/cwViewer.html, by reading its loaded JavaScript, its DOM and its network requests, and by testing every service family from a different origin (to simulate GitHub Pages).

**Bottom line.** A static GitHub Pages app can display every imagery and data layer the portal shows. The blocker is not display but *reading* data: coastwatch.noaa.gov (THREDDS, ERDDAP and its CGI scripts) sends no CORS headers. So point values, time-series charts, Level-1/2 spatial search, granule footprints and a few third-party KMLs can't be fetched by a page on another origin. Section 6 shows how each of these is handled without running your own backend (scheduled snapshots, image-based fallbacks, and an optional, swappable CORS relay).

---

## 1. How the current portal is built

| Item | Finding |
|---|---|
| Map API | ArcGIS API for JavaScript **3.45** (legacy Dojo AMD), Calcite Maps v0.4 + Bootstrap 3, jQuery 3.5 / jQuery UI |
| Projection | Map in **EPSG:4326** (`wrapAround180`), default center [-68, 23], zoom 3 |
| Basemap | Esri World Imagery (`wi.maptiles.arcgis.com/.../World_Imagery/MapServer`) |
| Charts | Plotly (`plotly-latest`), dygraphs 2, d3 v5 |
| Dates | moment + jquery.comiseo.daterangepicker (single date or range); hour and 10-minute selectors (for GOES) |
| Analytics | Google Analytics (two tags), DAP (digital.gov), Siteimprove |
| Key files | `cw_spt/aio/js/data3.min.js` (product catalog, 258 KB), `cwmapping3_4326.min.js` (map logic, 126 KB), `toolList.js` (toolkit), `chart.js` / `chart_vars.js` (monitor and time series), `sectorLookup.js` (high-res sector tiles), `productlist.js`, `download_dragndrop.js`, `modal_script.js`, plus ~27 KB of inline script in `cwViewer.html` |

The catalog is one global object, `product`, keyed by category. **It already is a JSON config in all but name**: 165 products, each with the same 31 fields. `scripts/extract-catalog.mjs` pulls it out verbatim.

### 1.1 Product record fields (from `data3.min.js`)

| Field | Meaning |
|---|---|
| `dataset` | Unique id; **its last character is the time-template code** (section 3) |
| `displayName`, `shortName` | UI labels |
| `threddsBase` | THREDDS WMS base for the product (per-file WMS) |
| `threddsDateDir`, `fileBase`, `fileBaseFormat` | Path and file-name templates (`YYYY`, `JJJ`, `MM`, `DD`, `HH`, `mm`, `<fbftag>`) |
| `wmsString` | WMS query suffix, e.g. `LAYERS=chlor_a&LOGSCALE=true&service=WMS&version=1.3.0&REQUEST=GetMap&...&CRS=CRS:84` |
| `IsString` | For ArcGIS ImageServer/MapServer products (`z` code): export query instead of WMS; otherwise `"none"` |
| `palette`, `datamin`, `datamax`, `scalemin`, `scalemax`, `sliderscale` (`linear`/`logarithmic`), `units` | Default styling and slider bounds |
| `displayLegend` | THREDDS `GetLegendGraphic` URL (palette and range are appended at runtime) |
| `erddapID`, `ncERDDAP` | ERDDAP dataset id and a subset-download template (`SSSS`, `EEEE`, `UPPERLAT`, `LOWERLAT`, `WESTLON`, `EASTLON`) |
| `ncPlotVar` | ERDDAP `.json` time-series template (`SSSS`, `EEEE`, `PPPP`=lat, `GGGG`=lon); empty means no time-series button (present on 72 records, filled in on most of them; the generated inventory has the exact list) |
| `ncSubset`, `ncSubsetVars` | THREDDS NCSS subset base and `var=` list |
| `threddsDODS` | WCS `GetCapabilities` URL, used to read temporal and geographic bounds for the Info modal |
| `metadataBase` | THREDDS ISO metadata base |
| `threddsQuery`, `threddsPointQy`, `httpBase` | Legacy / example strings |
| `infoUrl`, `doi`, `description` (HTML with a sample image) | Info modal content |

### 1.2 Category counts

SeaSurfaceTemperature 37 · OceanColor 53 · OceanWinds 23 · HeatContent 22 · Models 11 · Altimetry 7 · SeaScapes 4 · SpecialImagery 4 · Salinity 3 · Ice 1 = **165**.

The UI's `categories` list shows 9 of these; **SpecialImagery** (VIIRS night radiance ×2, US EEZ, NNVL true color) is used by other panels. Several products are labelled TEST or Experimental, or "Ended …" (Metop-A, SCATSAT-1, GOES-17, H-8, daily OHC stopped 18-Jan-2024). Keep them, but flag them in config (`status: "test" | "ended"`).

Data hosts: coastwatch.noaa.gov (146 products), cwcgom.aoml.noaa.gov (5: SeaScapes, TCHP), opendap.co-ops.nos.noaa.gov (5: CBOFS, WCOFS models), www.ncei.noaa.gov (5: NCOM, GFS), gis.ngdc / gis.nnvl / maritimeboundaries (4 `z` products).

---

## 2. Every layer family and how it is requested

### 2.1 Global gridded data (L3/L4), 161 products: THREDDS ncWMS, one NetCDF file per date

```
{threddsBase}{file-for-date}?{wmsString}&STYLES=boxfill/{palette}&PALETTE={palette}
  &COLORSCALERANGE={min},{max}&BBOX={w},{s},{e},{n}&CRS=EPSG:4326&WIDTH=256&HEIGHT=256
```

- Requested as 256-px tiles on a 4326 grid (custom `TiledMapServiceLayer`), plus one full-view `MapImage` (`mapScale()` bbox) per layer. Scale-limited to 1:4,622,324 to 1:289,000 for the single image.
- Datasets whose id contains `T5` use `STYLES=raster/{palette}` (TDS 5 syntax).
- Example (verified working): `.../thredds/wms/Blended/SST5km/Night/GHRSSTOSPO/2026/20261212000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc?LAYERS=analysed_sst&...`
- **The THREDDS WMS also serves `CRS=EPSG:3857` (verified)**, so OpenLayers can stay in Web Mercator with plain `TileWMS` sources.
- Legend: `displayLegend + &COLORSCALERANGE=..&PALETTE=..&STYLES=boxfill/..`
- Contours (currently disabled in the UI, "TDS5" comment): same WMS with `STYLES=contours&NUMCONTOURS=20`, served from `www.star.nesdis.noaa.gov/thredds`.
- `f`-code products (4 TEST 750 m / 300 m layers) only render at zoom ≥ 4. They find visible sector tiles with `sectorLookup.js` (`tile2Vsector`, `tile2Osector`), then **scrape each sector's `catalog.html`** to find the day's file name. That needs CORS; snapshot it (section 6).

### 2.2 True color / false color / landmask imagery (radio group, one active)

| Radio id | Source path (prefix `https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/`) | Notes |
|---|---|---|
| TCsnppviirs | `VIIRS/truecolor/YYYY/YYYYMMDD/` | **No data after 2026-11-20** (S-NPP) |
| TCn20viirs | `VIIRSJ1/truecolor/...` | current |
| TCsn21viirs | `VIIRSJ2/truecolor/...` | current |
| TCs3aolci | `OLCI/truecolor/...` | current |
| TCs3bolci | `OLCIB/truecolor/...` | current |
| TCgc1sgli | `SGLI_GC1/truecolor/...` | current |
| TCfnppviirs | `VIIRS/falsecolor_veggie/...` | No data after 2026-11-20 |
| TClandmask | `landmask/LonLat/v4/` | static, no date |
| TCg16abi (label GOES-19) | `https://oceanwatch.aoml.noaa.gov/GOES19_TRUECOLOR/{YYYY}{DOY}{HH}{mm}/{z}/{x}/{y}.png` | 10-minute steps, TMS-style flipped rows |
| TCg17abi (label GOES-18) | `.../GOES18_TRUECOLOR/...` | same |

- OCView tile URL: `{prefix}{sensor}{YYYY}/{YYYYMMDD}/{level}/{row}_{col}.png`. Tiles are **512 × 512 PNG** on an EPSG:4326 grid with origin (-180, 90). Levels on disk are 0–7, and ArcGIS requests `level+1`. Tiles are **sparse**: only tiles with data exist, and they fill in through the day, so expect 404s for empty tiles. Directory listings are CORS-readable and can be used to find the latest available date.
- The ids don't match the labels (`TCg16abi` loads GOES-19). Use clean ids in the rebuild and map the old ones in the URL parser.

### 2.3 "Special" imagery (second radio group)

| Id | Service | Status |
|---|---|---|
| SPviirsDNB | `gis.ngdc.noaa.gov/.../NPP_VIIRS_DNB/Nightly_Radiance/ImageServer/exportImage?f=image&time={ms}` | **Broken: service returns 404 "Service not found"** (re-checked 2026-12-15; no equivalent anywhere in NGDC's current folder list). **Replaced in this app** by NASA GIBS (below) |
| SPviirsRGB | `gis.nnvl.noaa.gov/.../TRUE/TRUE_daily/ImageServer/exportImage?f=image&time={ms}` | Works, CORS-enabled. **The service moved**: the portal's `TRUE_daily_750m` path now returns 404 (verified 2026-12-14); `TRUE_daily` works |

### 2.4 L1/L2 overlays: 27 daily KML/KMZ files (checkboxes)

`{base}{YYYYMMDD}{addon}.{ext}`. For today's date the portal loads `{base}today{addon}.kml?dummy={ts}`.

| Ids | Base | Addon / ext |
|---|---|---|
| L1nppviirs, L1n20viirs, L1n21viirs | `www.star.nesdis.noaa.gov/socd/coastwatch/viirs/KML/` | `''`, `_N20`, `_N21` / kml |
| L1s3aolci, L1s3bolci | `.../L2demo/S3/kml/`, `.../L2demo/S3B/kml/` | `_S3F`, `_S3BF` / kml |
| L1s3aslstr(d), L1s3bslstr(d) | `www.star.nesdis.noaa.gov/data/socd1/coastwatch/portal/S3{,B}/slstr/L2/{kml,KML}/` | `_S3ASLSTR[_descending]` etc. / kml |
| L2s1anrcs, L2s1bnrcs, L2s1cnrcs, L2s1dnrcs, L2s1anrcsx, L2s1bnrcsx | `star.nesdis.noaa.gov/data/pub0022/coastwatch/s1{a,b,c,d}/sar/{nrcs,nrcsx}/kml/` | `_S1A_nrcs` … / kml |
| L1s2amsi | `.../L2demo/S2/kml/` | `_S2` / kml |
| L2paceoci | `.../L2demo/pace/` | `_PACE` / kml |
| jason3, s3asral, s3bsral, saral, cryosat, poseidon4, poseidon4b, swot | `.../L2demo/altimetry/kml/` | `_jason3`, `_sral`, `_sralb`, `_saral`, `_cryosat2`, `_poseidon4`, `_poseidon4b`, `_swot` / kmz |
| eddy | `www.star.nesdis.noaa.gov/data/pub0016/coastwatch/static/netcdf_test_cases/eddy/kml/` | `_eddy` / kml |
| sunmoon | `.../L2demo/sunmoon/` | `_sunmoon` / kml |

ArcGIS 3's `KMLLayer` converts KML **through Esri's hosted KML utility service**. OpenLayers parses KML/KMZ in the browser. That works because **star.nesdis.noaa.gov is CORS-enabled (verified)**. KMZ needs unzipping (JSZip or fflate), and KML styles and ground overlays need checking layer by layer.

### 2.5 Level-1/2 spatial search

- Draw a point or polygon, then pick a spacecraft (17 options: S-NPP, NOAA-20/21, Sentinel-1A–D, Sentinel-2A–C, Sentinel-3A/B, MetOp-B/C, RCM-1–3) and a product radio (ocean color, SST, NRCS, wind, true color).
- Request: `https://coastwatch.noaa.gov/cgi-bin/cwn_L2.cgi?shape=POINT(x y)|POLYGON((...))&offset=0&sensor=..&satellite=..&product=..[&region=MGRS]&from_date=YYYY-MM-DD&to_date=YYYY-MM-DD`
- The response is an **HTML fragment**: per granule, a timestamp, a thumbnail and full PNG (on star.nesdis), a NetCDF link (coastwatch.noaa.gov/data/...), "Show spatial extent" → `drawKML(id)` → `cgi-bin/cwn_L2_kml.cgi?dataid={id}`, plus an "FTP List" (wget list) button. `offset` paginates.
- Other CGIs: `cwn_L2_kml_daily.cgi`.
- **No CORS** on these; see section 6.

### 2.6 Reference layers

| UI label | Source | CORS |
|---|---|---|
| Graticules | NGDC `arcgis/rest/services/graticule/MapServer` (dynamic) | yes |
| US EEZ / Maritime Boundaries | star KMZ `L2demo/USMaritimeLimitsAndBoundariesKML.kmz` (also `maritimeboundaries.noaa.gov/.../US_Maritime_Limits_Boundaries/MapServer`) | yes / not tested |
| US Marine Protected Areas / Sanctuaries | Esri FeatureServer `services2.arcgis.com/C8EMgrsFcRFL6LrL/.../MPAI_{year}_WMS/FeatureServer/0` (exact year from source) | ArcGIS Online, CORS yes |
| Large Marine Ecosystems | star KMZ `L2demo/LME_overlay.kmz` (2.2 MB) | yes |
| World Coastline (dark) | NGDC `reference/coastlines/MapServer`: **gone (404)**. This app uses NASA GIBS `Coastlines` | GIBS yes |
| World Countries (light) | NGDC `reference/world_countries_overlay/MapServer`: **gone (404)**. This app uses NASA GIBS `Reference_Features` (borders plus coast) | GIBS yes |
| Global Common Currents | `services1.arcgis.com/VAI453sU9tG9rSmh/.../WorldGeo_Physical_Climate_features/FeatureServer/11` | yes |
| MGRS grid for S-2 | star KMZ `L2demo/S2/kml/S2_MGRS.kmz` | yes |
| CoastWatch Regions / VIIRS sectors | star KML `viirs/KML/VIIRS_regions2.kml` | yes |
| CoastWatch OLCI sectors | star KML `L2demo/OLCI_sectors.kml` | yes |
| MOBY nominal position | star KML `L2demo/moby.kml` | yes |
| NOAA Ocean Color Cruise (2019) | star KMZ `L2demo/Cruise_track.kmz` + `Cruise_points.kmz` | yes |
| NDBC buoy obs (NRT) | `www.ndbc.noaa.gov/kml/marineobs_by_owner.kml` | **no** |
| Sun / Moon ground tracks | daily star KML (section 2.4) | yes |
| GEBCO 2019 contours | NGDC `wgs84/gebco_2019_contours/MapServer` (tiled) | yes |
| GOES fire (loaded in code, not in the list) | `www.ospo.noaa.gov/data/spl/kmlfiles/fire/GOESWfire.kmz` | **no** |
| Tropical cyclone "Storm Watcher" | NHC KMZ: `storm_graphics/api/{AL,EP}{nn}{yyyy}_{CONE,TRACK}_latest.kmz`, `gis/best_track/{al,ep}{nn}{yyyy}_best_track.kmz` | **no** |

---

## 3. Time templates (the last character of `dataset`)

`createFilename(lyr, date)` in `cwmapping3_4326.min.js` switches on the id's last character. Port it as data-driven `timeTemplate` config with unit tests against today's real URLs.

| Code | Count | Rule |
|---|---|---|
| d | 87 | Replace YYYY/JJJ/MM/DD in `threddsDateDir` and `fileBaseFormat`; append `1` if the format contains D, F or A |
| t | 19 | Like d, plus HH and mm |
| p | 10 | Daily with JJJ; append `1` if D/F |
| m | 9 | Monthly, `getSMonth(d, fmt)` |
| w | 9 | Weekly, `getSWeek(d, fmt)` (uses the `weeks` array of start days) |
| h | 5 | Hourly HH |
| c | 4 | Two-day name: date and next day (`<fbftag><fbftag+1>`, `yyyy mm dd` = next day) |
| f | 4 | High-res sectors (catalog scrape, zoom ≥ 4) |
| z | 4 | No file; ArcGIS service (`IsString` + `&time={ms}`) |
| b | 3 | YYYYMMDD substituted twice |
| x | 2 | Weekly: JJJ … JJJ+6, append `7` |
| N | 2 | Aggregation with `&TIME={getNasaWeek(d)}T12:00:00Z` |
| S | 2 | Aggregation with `&TIME={getmidMonth(d)}T12:00:00Z` |
| T | 1 | Aggregation with `&TIME=YYYY-MM-DDT12:00:00Z` |
| e, g, o, v | 1 each | YYYY+JJJ; monthly YYYY MM DD; `getEcnMonth`; annual (JJJ=001) |

Helper functions to port with the rule: `createDate`, `DOY`, `dayNo`, `dateFromJDay`, `millify`, `compressDateString`, `getSWeek`, `getSMonth`, `getEcnMonth`, `getNasaWeek`, `getmidMonth`, `addZero`, `addZeroJDay`, `gettcDTG`, `gettcGEODTG`.

---

## 4. Complete feature inventory (parity checklist)

Status of every item against the live portal: see [`PARITY.md`](PARITY.md). Partly done items below stay unticked.

**Map and navigation**
- [ ] Pan and zoom, wrap-around at 180°, dual-unit scalebar, cursor lat/lon readout, cursor "reference date" readout (all built except the reference-date readout, unverified)
- [x] Status bar messages ("Processing layer", "Building layer", "Layer Displayed", errors)
- [x] Full Map mode (hides the title bar) and a collapsible side-panel menu
- [x] Remove all layers

**Date and time**
- [x] Date picker, single date or range (the range drives L2 search and time series)
- [x] Hour and 10-minute selectors (GOES imagery)
- [x] Changing the date re-requests every active layer for the new date (`changeDate` / `wmsUpdate`)
- [x] `daysback` option (date = today − N)

**Layers**
- [x] Global Data (L3/L4): 9 collapsible categories, 161 checkbox products (each with its own tool row once on)
- [ ] Imagery: 10-option true/false color radio + on/off toggle; special imagery radio (DNB, NNVL) + toggle (this app stacks all imagery layers instead of using radios)
- [x] Overlays & Data (L1/L2): 27 daily KML checkboxes
- [ ] Reference layers: 14 checkboxes (table in 2.6), plus GOES fire and Storm Watcher (seasonal)
- [ ] Per-product tool row: ★ add to Study Layers · ⚙ Layer Tools · ⓘ Info · ERDDAP link · ⌖ time series at a point · ⬇ download/subset · 🛒 add to cart. Disabled in code: OceanWatch monitor chart, contour toggle.

**Study Layers (Active Layers)**
- [x] ★ clones a product layer at the current date (so two dates can be compared)
- [x] Drag to reorder (jQuery sortable) → map draw order

**Layer Tools**
- [x] Palette buttons: alg, Rainbow, alg2, greyscale, ferret, ncview, sst_36, occam, occam_pastel-30, redblue
- [x] Data-range slider (linear or log per product) plus manual min/max "Set"
- [x] Opacity
- [x] Kelvin products show the range in °C and °F

**Legend**
- [x] Colour bar (GetLegendGraphic) and the file name of the most recently selected product

**Info modal**
- [ ] Sample image, temporal and geographic coverage (from WCS GetCapabilities `lonLatEnvelope`), product page link, DOI, ERDDAP link, ISO metadata link

**Data access**
- [x] ERDDAP query link (graph page and subset URL with the current extent and dates)
- [x] Download: full file (THREDDS `fileServer`), NCSS subset, or ERDDAP subset. Extent comes from User Settings: global, current view, or drawn rectangle.
- [x] Shopping cart: add URLs, list (sessionStorage), "Download Now" (sequential, 300 ms apart), save wget/URL list as text, clear

**Analysis**
- [ ] Time series at a user-placed point via ERDDAP (`ncPlotVar` template; default window is the date range, or the start date minus 15 days), Plotly chart, autorange, overwrite/append
- [ ] OceanWatch Data Quality Monitor modal: Mean / Observations / Std Dev series from star `socd/om/om_data/.../stts/roi_01/*.csv`, plus an anomaly image (code present, button disabled)

**L1/L2 spatial search**
- [ ] Point / polygon / reset drawing tools, spacecraft and product pickers, Search → Search Results panel (thumbnails, PNG, NetCDF, footprint, wget list, pagination)

**User data**
- [ ] Drag and drop a CSV file or URL (point layer with popups showing all fields, links clickable)
- [ ] Drag and drop an ArcGIS MapServer / FeatureServer / ImageServer URL
- [ ] Draw points (30 icon choices, size) and polylines (track lines); clear; export
- [ ] Data stays in the browser (stated in the UI)

**Toolkit (dropdown)**
- [ ] Water: list of draggable GIS services (Esri World Lakes, NWM Lakes and Reservoirs, USGS stream gauges, CO-OPS stations, …)
- [ ] Estuaries (EPA): CSV point layer, per-estuary SST graphs (annual, monthly, by month) with dygraphs, linear-regression lines, WKT polygons, satellite-data and external-data tabs. Data: `/cw_html/EPA_estuary_SST_all.csv`, `/data/pub0015/coastwatch/epa/...`
- [ ] Cape Cod Ponds (SDD): class-break-rendered CSV points ("Totally Unsuitable" …), graphs. Data: `/cw_html/ssd/NOAA_ponds3.csv`
- [ ] GIS Services: directory links (NGDC, NWS map services, EPA geopub, USGS hydro, disasters.geoplatform)
- [ ] TurtleWatch: info box linking to PIFSC

**Permalink (exists, read-only today)**
- [ ] `?layer…=<id>&lat=&lon=&z=&date=YYYYMMDD&daysback=&time=` is parsed on load (any key containing "layer"). The site **never writes the URL back**, and the apply loop starts at index 1 after sorting, so the first layer in the URL is skipped (bug). With no params, it loads one random featured layer (SLA, Blended SST or Blended Wind).

**Other UI**
- [ ] Help & Tutorials modal (icon legend, layout diagram, 5 how-to videos under `cw_spt/aio/videos/`)
- [ ] Notice modals (shutdown, maintenance, data issues), Overview modal (cyclone context), Source Information / attribution modal
- [ ] Hover tooltips on all icons

---

## 5. CORS and capability test (from https://example.com, standing in for github.io)

| Request | Display as image | Readable by JS (CORS) |
|---|---|---|
| THREDDS WMS GetMap (CRS:84, EPSG:4326, **EPSG:3857**) | ✅ | ❌ |
| THREDDS GetLegendGraphic | ✅ | ❌ |
| THREDDS GetCapabilities, GetFeatureInfo, WCS, catalog, ISO | n/a | ❌ |
| ERDDAP info / griddap JSON / WMS capabilities | n/a | ❌ |
| ERDDAP griddap **.png** time-series graph | ✅ | ❌ |
| ERDDAP WMS in EPSG:3857 | ❌ (4326 / CRS:84 only, per ERDDAP docs) | ❌ |
| `cgi-bin/cwn_L2.cgi` (L2 search) | n/a | ❌ (works same-origin; HTML fragment, no X-Frame-Options) |
| star.nesdis KML / KMZ (swaths, regions, LME, altimetry) | n/a | ✅ |
| OCView true-color tiles (star) | ✅ | ✅ |
| GOES true-color tiles (oceanwatch.aoml) | ✅ | ❌ |
| NGDC ArcGIS MapServer JSON | ✅ | ✅ |
| NNVL ImageServer (JSON + exportImage) | ✅ | ✅ |
| Esri ArcGIS Online FeatureServers | ✅ | ✅ |
| NGDC VIIRS DNB ImageServer | ❌ service 404 | ❌ |
| NASA GIBS WMTS tiles (`gibs.earthdata.nasa.gov/wmts/epsg3857/best/...`) | ✅ | ✅ `Access-Control-Allow-Origin: *` |
| cwcgom.aoml THREDDS, co-ops THREDDS (capabilities) | not tested as images | ❌ |
| NDBC KML, NHC KMZ, OSPO fire KMZ | n/a | ❌ |
| star EPA locations CSV | n/a | ✅ |

Verified live 2026-12-14 for M7 (`pnpm check:overlays-live`, `reports/overlays-live.md`):

- `maritimeboundaries.noaa.gov` MapServer **is CORS-enabled** (echoes the request Origin, including a github.io origin). The portal's own star KMZ is used for the EEZ layer anyway.
- `gis.ngdc.noaa.gov` MapServer JSON and `export` images: CORS yes. `reference/coastlines` and `reference/world_countries_overlay` now return **404 Service not found**; those two layers were marked unavailable, then (2026-12-15) repointed to NASA GIBS, see below. `wgs84/gebco_2019_contours` is no longer a tile cache (`singleFusedMapCache: false`; `/tile/..` 404), so it is drawn as dynamic export images.
- MPA FeatureServer: `MPAI_2020_WMS` is the only year that resolves (2021-2026 URLs: "Invalid URL"); `NOAA_MPA_Inventory_2023` and `NOAA_MPA_2023_GL` also exist. CORS yes (services2.arcgis.com).
- NDBC: `marineobs_by_owner.kml` is a NetworkLink wrapper pointing at `marineobs_as_kml.php?sort=owner`; no CORS. NHC: no CORS. OSPO GOES fire KMZ: `Access-Control-Allow-Origin: earth.google.com` only, and the file was last modified 2021-01-25.
- Sun/Moon daily KML: files exist through 2024-12-31 and none since 2025-01-01. Sentinel-1A/1B daily KML: none found recently (1A last seen between 2026-03 and 2026-09).

Replacements found 2026-12-15 (curl, with `Origin: https://example.github.io`; the NGDC folder list has `basemaps`, `IHO`, `web_mercator`, `wgs84`, `nccos`, ... but no `reference` folder and no `NPP_VIIRS_DNB`; all three old URLs answer HTTP 200 with the JSON body `{"error":{"code":404,"message":"Service not found"}}`, so `check-overlays-live` reports them "OK" unless the body is read):

| Old layer | New source (NASA GIBS, the data behind Worldview) | Notes |
|---|---|---|
| `ref-coastline` | `.../epsg3857/best/Coastlines/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png` | OpenStreetMap coastlines, grey line, static (no date), zoom 0-9 |
| `ref-countries` | `.../epsg3857/best/Reference_Features/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png` | Country borders plus coastlines (Worldview "Borders and Roads"), static |
| `x-viirsdnb` | `.../epsg3857/best/VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance/default/{YYYY-MM-DD}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png` | **NOAA-20**, not S-NPP: daily, newest date is today. Pre-rendered grey stretch (the NGDC square-root stretch rendering rule is gone with the service) |
| `x-xviirsdnb` | same pattern with `VIIRS_SNPP_DayNightBand_At_Sensor_Radiance` | S-NPP, last date **2026-11-02** (2026-11-03 onward 404), so marked `ended` |

GIBS tiles answer HTTP 400 for a wrong matrix set (`Coastlines`/`Reference_Features` use `GoogleMapsCompatible_Level9`, DNB uses `Level8`) and 404 for a date with no data; both are silent blanks in the `xyz-time` source. GIBS also offers `VIIRS_SNPP_DayNightBand_ENCC` (ends 2023-07-07, not usable), `Reference_Labels` (place labels) and `DoS_International_Boundaries`, not added yet. Source: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?SERVICE=WMTS&REQUEST=GetCapabilities`.

Consequences for OpenLayers:
- Use **EPSG:3857** for the view. Request THREDDS WMS in 3857 directly. Reproject the 4326-gridded OCView tiles in the browser (OpenLayers does raster reprojection; it needs `crossOrigin: 'anonymous'`, which star allows). Any 4326-only source on a non-CORS host can't be reprojected on canvas, so request it as a 3857 WMS image or keep a 4326 view option.
- Leave `crossOrigin` unset on non-CORS image sources, or they will fail to load. Those layers taint the canvas, so "export map as PNG" only works when every visible layer is CORS-enabled. Disable export otherwise.
- Pixel values must come from `GetFeatureInfo` / ERDDAP, not from the image.
- **Framing is separate from CORS** (verified live 2026-12-15): an `<iframe>` needs only the framed site to omit `X-Frame-Options` / CSP `frame-ancestors`. `coastwatch.noaa.gov/erddap` sends neither (frameable, hosts 118 of the 126 ERDDAP URLs in the layer config). `cwcgom.aoml.noaa.gov/erddap` sends `X-Frame-Options: SAMEORIGIN` (blank frame; the 4 Seascapes layers keep the link), as does `coastwatch.pfeg.noaa.gov`. ERDDAP's `.xhtml` returns only the table, but NOAA's ERDDAP 2.31.1 declares `xmlns="https://www.w3.org/1999/xhtml"` (https; the XHTML namespace is `http://`), so browsers parse it as unknown XML and show the cell text run together (verified live 2026-12-15). The popup therefore frames `.htmlTable` (the NOAA banner table, a `<br>`, the data table `table.erd`, a footer, three analytics scripts that cannot run in `sandbox=""`) cropped to the data table with `ui.pointFrame.cropTop` / `cropLeft`. A date ERDDAP does not have returns NOAA's full 404 website page, so the point popup frames only dates the ERDDAP snapshot says it has. `app.json` `hosts.<host>.frame` records the result; `LIVE=1 pnpm vitest run src/services/pointFrame.live.test.ts` re-checks it.

---

## 6. Static hosting plan (GitHub Pages, no backend of your own)

| Need | Approach |
|---|---|
| All imagery and data layer display | Direct from NOAA (images need no CORS) |
| KML overlays (star) | Fetch and parse in the browser |
| Layer catalog, legends, defaults, layer tree | JSON files in the repo, generated from the extracted catalog and then curated |
| Latest available date per product, temporal/geographic coverage, high-res sector file lists, NDBC buoys, NHC storms, GOES fire, EPA/SDD CSVs | **Scheduled GitHub Action** (hourly or daily) that fetches server-side, where CORS doesn't apply, and commits or deploys `public/snapshots/*.json`. Still no runtime backend. |
| Time series | Default: ERDDAP **PNG graph** in an `<img>` (works today) plus a "CSV / JSON in ERDDAP" link. Upgrade: interactive Plotly chart via the relay. |
| Point value on click (GetFeatureInfo) | Needs the relay; without it, show an "open value in ERDDAP" link for the clicked point |
| L2 spatial search + footprints | Needs the relay to parse the HTML; fallback opens results in a new tab or an iframe (the CGI sends no X-Frame-Options, but its in-page JS links won't work in a frame) |
| Downloads, cart, wget list | Pure client: links plus `localStorage` (the original uses sessionStorage) |
| User data (CSV / KML / GeoJSON / ArcGIS URL) | Pure client |

**The relay** is an *optional*, host-allow-listed CORS pass-through (for example a ~30-line Cloudflare Worker on the free tier). The app reads its URL from `config/app.json`; with no URL, the app uses the fallbacks above. This keeps the repo 100% static and open source. The best fix is still to ask CoastWatch (coastwatch.info@noaa.gov) to send `Access-Control-Allow-Origin: *` on THREDDS, ERDDAP and the CGIs. Then the relay can be removed without code changes.

---

## 7. Proposed config layout

```
public/config/
  app.json            # defaults: view, basemaps, modules on/off, relay URL, analytics off, attribution
  layertree.json      # groups → ordered layer ids (mirrors the portal's panels and categories)
  palettes.json       # palette ids and labels (the 10 portal palettes plus ncWMS extras)
  layers/
    gridded.json      # 165 products, normalized (generated, then curated)
    imagery.json      # true color radio group + special imagery
    swaths.json       # 27 L1/L2 KML overlays
    reference.json    # 14+ reference overlays
    toolkit.json      # Water/GIS service lists, EPA/SDD/TurtleWatch modules
public/snapshots/     # written by the scheduled Action
```

Example normalized gridded entry:

```json
{
  "id": "sst-blended-night-ospo",
  "legacyId": "ghrsstBlendedOSPOd",
  "title": "Blended 5km Night (2016-present)",
  "group": "sst",
  "status": "active",
  "source": {
    "type": "thredds-wms",
    "base": "https://coastwatch.noaa.gov/thredds/wms/Blended/SST5km/Night/GHRSSTOSPO/",
    "layer": "analysed_sst",
    "params": { "NUMCOLORBANDS": 215 },
    "time": {
      "code": "d",
      "dir": "YYYY/",
      "file": "YYYYMMDD000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc"
    }
  },
  "style": { "palette": "Rainbow", "min": 271, "max": 310, "scale": "linear", "sliderMin": 271, "sliderMax": 310, "units": "K" },
  "legend": { "url": "https://coastwatch.noaa.gov/thredds/wms/staticNetCDF_Test_Cases/colorbar_files/Blended_sst.nc?REQUEST=GetLegendGraphic&LAYER=sst_analysis" },
  "data": {
    "erddapId": "noaacwBLENDEDsstDaily",
    "erddapSubset": "…ncERDDAP template…",
    "timeseries": "…ncPlotVar template…",
    "ncss": "…", "wcs": "…", "iso": "…"
  },
  "info": { "url": "…", "doi": "…", "sampleImage": "…" }
}
```

The `file` value above is illustrative. Generate the real `time` block from `threddsDateDir` / `fileBase` / `fileBaseFormat` and verify each product by building today's URL and checking that the image loads.

## 8. URL state (permalinks that follow the map)

`#/` or query form, written with `history.replaceState` (debounced ~250 ms) on every view, layer, style or date change, and read on load and on `popstate`:

```
?v=-70.12,35.40,5.2            center lon,lat, zoom (or &bbox=w,s,e,n)
&d=2026-12-12[T18:30Z]         date (time optional for GOES)
&d2=2026-12-20                 range end (L2 search, time series)
&l=sst-blended-night-ospo:o80:p=Rainbow:r=271,305,chl-n20-daily:o60
&img=tc-n20                    active imagery radio
&ref=graticules,eez            reference overlays
&bm=esri-imagery               basemap
```

Keep accepting the legacy keys (`layer*`, `lat`, `lon`, `z`, `date`, `daysback`, `time`) and map legacy ids through `legacyId`, so existing CoastWatch links keep working.

## 9. Things that are broken or odd on the live site today

- VIIRS Day-Night Band ImageServer (NGDC) returns 404, which affects `SPviirsDNB` and two SpecialImagery products. (This app serves them from NASA GIBS instead, see §4.)
- S-NPP true color and S-NPP false color stop at 2026-11-20.
- NOAA removed many product folders from THREDDS between 2026-12-14 and 2026-12-23, and its new server version renamed styles and palettes. The survey is `reports/layer-replacement-survey-2026-12-23.md`; the backup services this app uses instead are in `reports/fallback-services-2026-12-24.md`, and the search for the 25 layers left without one in `reports/missing-layers-2026-12-24.md` (20 found again).
- NOAA CO-OPS renamed its CBOFS and WCOFS files (`nos.wcofs.avg.nowcast.<date>.t03z.nc` → `wcofs.t03z.<date>.avg.nowcast.nc`) and keeps about 30 days. NCEI answers every GFS map request with HTTP 500. CoastWatch THREDDS answers maps of the old GOES-17 files with HTTP 400, though the files are there.
- The permalink skips the first layer, and the URL bar never updates.
- Imagery radio ids don't match their labels (`TCg16abi` → GOES-19, `TCg17abi` → GOES-18).
- The TEST / Ended products are still listed without a status badge.

### 9a. Feature popups

Endpoint facts behind the feature popups (field names, CORS, KML description shapes) are in `reports/feature-popups-research.md`; the design is `PLAN-feature-popups.md`. `mapservices.weather.noaa.gov` (gauges, NWM lakes, CO-OPS stations), `waterservices.usgs.gov` and `api.tidesandcurrents.noaa.gov` send `Access-Control-Allow-Origin`; the station web pages forbid framing and are links only.

## 10. Reproducing this research

- `node scripts/extract-catalog.mjs` downloads the portal's JS into `research/source/` (git-ignored) and writes `research/catalog/{products.raw.json, swaths.raw.json, inventory.md}`.
- The cross-origin tests in section 5 can be re-run from any non-NOAA page's devtools console with `fetch(url, {mode:'cors'})` and `new Image()`.
