# Feature popups: endpoint research (2026-12-15)

Gathered by curl for `PLAN-feature-popups.md`. Re-check with the opt-in live test (`LIVE=1`), which writes `reports/feature-popups-live.md`.

## ArcGIS services

- CORS: all services below return ACAO (echo origin or *). NGDC adds X-Frame-Options SAMEORIGIN (irrelevant to fetch). 
- mapservices.weather.noaa.gov: ACAO echoes Origin + allow-credentials:true. Latency ~0.35-0.4s.
- USGS gauges L0 fields: site_no, site_name(display), da_sqkm (drainage km2), lat, lon, feature_id (NWM reach id), site_id(null), OBJECTID. No readings. identify OK (aliases = names; all values strings).
- NWM lakes L0: GNIS_NAME(display; 4231/5468 non-blank but ' ' blank otherwise; many like 'Ke360959'), feature_id, source, Shape_Area (deg^2, useless), Shape_Length. identify OK. Polygons.
- CO-OPS L6: id,name(display),state,affil,latitude,longitude,data(URL),metaapi,dataapi,cg_ingesttime/cg_filedate (date; query=epoch ms UTC, identify=string 'MM/DD/YYYY h:mm:ss PM' UTC); identify alias names (Id, Name...). Layers 0-9 same schema. Capabilities list "Map,Query,Data" but identify works. 'data' URL differs per layer (physocean.html vs waterlevels.html).
- CO-OPS live reading: api.tidesandcurrents.noaa.gov/api/prod/datagetter?station=ID&product=water_temperature&date=latest&units=metric&time_zone=gmt&format=json -> ACAO *. USGS waterservices nwis/iv ACAO * (json sites=05078520&parameterCd=00060,00065).
- Link targets: waterdata.usgs.gov -> 403 to curl, XFO SAMEORIGIN; tidesandcurrents stationhome XFO SAMEORIGIN (not iframe-able, link out).
- GEBCO contours (wgs84/gebco_2019_contours, layers 0-10; 8 'shallow, labeled'): fields Contour (m, negative), Id. identify works but 5s, query 4s. ACAO *.
- reference/world_countries_overlay & reference/coastlines: 404 Service not found (no 'reference' folder on NGDC). Config already marks unavailable.
- graticule: legacy path graticule/MapServer -> works (layers 0-6) but pure grid lines; no popup.
- NPP_VIIRS_DNB/Nightly_Radiance ImageServer: 404 Service not found; folder NPP_VIIRS_DNB not found at NGDC.
- TRUE_daily ImageServer (nnvl): ACAO echo; 4 band U8 RGB; capabilities Catalog,Mensuration,Image,Metadata (no Identify); identify timed out at 60s. No popup.
- FeatureServers all ACAO *. 
- MPAI: display Site_Name; Site_ID, Prot_Lvl, Gov_Level, State, Mgmt_Agen, Mgmt_Plan, Pri_Con_Fo, Fish_Rstr, Permanence, Constancy, Estab_Yr, IUCNcat, AreaMar (km2), AreaNT, URL (website), WDPA_Cd. ' ' blank strings appear.
- Ocean currents L11: NAME, TEMP (cold/warm), Layer(cartographic junk), SCALE junk. 
- NE lakes: name, name_en, featurecla, admin, wikidataid (-> https://www.wikidata.org/wiki/Q...), scalerank, min_zoom; 30+ name_xx translations to ignore; displayField empty.
- mapservices vector/rest/services: 200 listing with ACAO echo (folders NOS_Observations, NWS_FIM, nws_reference_maps, Utilities) but static is already CORS-enabled; no variant needed.

## KML, KMZ and GeoJSON overlays

- OpenLayers' KML reader keeps `name`, `description` (HTML string, CDATA or entity-escaped), the Placemark `id`, `ExtendedData` `Data` (objects `{value, displayName}` when a displayName exists: use `String(v)`) and `SchemaData`. It drops `Snippet` and BalloonStyle text (no file uses them). GeoJSON keeps every `properties` key; NDBC's top-level `owners` table is dropped.
- Swath KMLs (VIIRS N20/N21, OLCI S3F, S2, SLSTR, S1C/S1D, PACE): one polygon per granule, `name` "… Granule ID: …", description HTML: a table with a thumbnail `<img>` inside a link to the full PNG, date/time, download links, and `onClick="ga(…)"` / `addDownload(…)` handlers (~2000 per file). PACE is entity-escaped HTML with single-quoted attributes. S2 names are truncated ("Sentinel-2 MSI data on "): use the feature id. S1C/S1D names are the same on every placemark. The no-suffix VIIRS daily file is an empty document; S1A/S1B, sunmoon and 2026 eddy files are 404.
- Altimetry KMZ (Jason-3, SWOT, SRAL, …): ~1.5–2.2k points, the same name on every placemark, CDATA table (Date, Coordinates, Wave Height, SLA, Windspeed, two download links). The first placemark is a template with `id="time"` and literal placeholders: skip it.
- Reference KMLs: VIIRS_regions2 (24 polygons, links to the THREDDS catalog), OLCI_sectors (216, table), moby (1 point, plain-text description), Cruise_track / Cruise_points, S2_MGRS (653, description only repeats the name), LME (66), US maritime limits (259 lines, 6.8 MB). The Esri exports (Cruise, LME, maritime limits, MGRS) wrap a nested field/value table in `<html><head><meta>…<body style>`; maritime limits has 91 literal `<Null>` cells and `http://www.nauticalcharts.noaa.gov/…docx` links (301 to https); LME has GIS-internal rows (`FID`, `Shape_Leng`, `InPoly_FID`, `SimPgnFlag`, `MaxSimpTol`, `MinSimpTol`).
- Snapshots: `goes-fire.kmz` (10 points, entity-escaped `<br>` lines, data from 2021), `ndbc-buoys.geojson` (1630 points: `id`, `name`, `owner` index, `obs` as "label: value; …", optional `type`, `links: [{text, href}]`), `nhc-storms.geojson` (empty now; `name`, `storm`, `kind`, `stormName`).
- Every content URL in descriptions is https apart from the maritime-limits links; one N21 href starts with `$https://`. Many S2, S3F, SLSTR and PACE thumbnails are 404 on the day; N21 and S1C thumbnails load.
