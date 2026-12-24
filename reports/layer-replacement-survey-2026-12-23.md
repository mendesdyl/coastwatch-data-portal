# Layer survey: what THREDDS still serves and what could replace it

Run 2026-12-23 against the live services. Baseline: `reports/gridded-smoke.md` (2026-12-14), when most of these layers loaded.

## Findings

1. **CoastWatch THREDDS WMS is running, but it rejects the style names this app sends.** `STYLES=boxfill/Rainbow` returns HTTP 400. `default-scalar/x-Rainbow` on the same file returns the map. Because the old names worked on 2026-12-14, the change came after that. The cause on NOAA's side is inferred, not announced anywhere we checked.
2. **44 layers' folders were removed from THREDDS** (catalog, OPeNDAP and WMS all fail). Altimetry (4 layers) moved to `AltimetryBlendedGlobal/sla/`, which lists only `rads_global_nrt_sla_latest.nc`, so no past dates.
3. **NASA GIBS (Worldview) is not a full replacement.** It has SST, chlorophyll and salinity. In its catalog we found no current sea level, currents, K490, KPAR, nLw, ocean heat content or ASCAT wind layers.
4. **Copernicus Marine (EU) fills most of the remaining gaps.** Its WMTS offers EPSG:3857, sends `Access-Control-Allow-Origin: *`, and sample tiles took about 1 s. Its licence and attribution terms were not reviewed.

## Totals (161 THREDDS layers)

| Class | Layers | Meaning |
|---|---|---|
| A | 91 | File still there; draws once style and palette names are updated |
| B | 5 | AOML host, still accepts the old names |
| C | 4 | Altimetry: latest file from the new folder, or Copernicus for dates |
| D exact | 5 | Removed; same product elsewhere |
| D close | 23 | Removed; similar product elsewhere |
| D partial | 3 | Removed; only a stale or coarser stand-in |
| D none | 13 | Removed; no usable replacement found |
| E | 10 | Other NOAA hosts returning 500, already failing on 2026-12-14 |
| F | 7 | Not resolved |

## The style fix (class A)

| Sent now | Accepted now |
|---|---|
| `boxfill/<palette>` | `default-scalar/<palette>` (or `raster/<palette>`) |
| `Rainbow`, `rainbow` | `x-Rainbow` |
| `cmocean_*` | `CMOCEAN_*` |
| `crw_*` | `CRW_*` |
| `alg`, `redblue`, `greyscale`, `turbo` | unchanged |
| `gmt`, `seascapes`, `turtlewatch2` | not offered; needs a substitute (`seascapes` still works on the AOML host) |
| `LAYERS=wind`, `barb/<palette>` | `LAYERS=u_wind:v_wind-group`, `vector_wind_barbs/<palette>` |

The AOML host rejects the new names, so the syntax has to be set per host. Legends, crop masks and point values were not retested.

## Services

| Service | Web Mercator | CORS | Notes |
|---|---|---|---|
| NASA GIBS | yes | yes | 0.3 to 0.5 s; fixed palette |
| Copernicus Marine WMTS | yes | yes | about 1 s; named palettes |
| NOAA nowCOAST | yes | yes | Global SST and WCOFS currents rendered |
| NOAA NNVL ImageServer | not tested | yes (`app.json`) | Weekly/monthly SST, anomaly, sea level, coral heat stress, TCHP |
| West Coast ERDDAP | no (lat/lon) | varies by dataset | About 1 s for most datasets tested |
| CoastWatch ERDDAP | no: 3857 request returned an error | no | 9 to 10 s per tile at first, later timed out at 28 s |

## Method and limits

- Each layer was requested through the app's own URL builder with the old and new style names, at a date known to have data. Timeouts on whole-world images were retried at map tile size, and all 31 then loaded.
- "Listed" means seen in the service's catalog but not rendered. Colours and values were not compared with the originals.
- The 63 layers that do not use THREDDS were probed once at their URL: 52 answered. Of the other 11, 2 (GOES true colour) were a gap in the probe's date template, 6 are ended or test layers, and `swath-cryosat`, `swath-l2s1cnrcs` and `swath-l2s1dnrcs` returned 404 and need a look.

## Sources

- THREDDS catalog: https://coastwatch.noaa.gov/thredds/catalog/catalog.xml
- GIBS: https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml
- Copernicus Marine: https://wmts.marine.copernicus.eu/teroWmts?SERVICE=WMTS&REQUEST=GetCapabilities
- nowCOAST: https://nowcoast.noaa.gov/geoserver/ows?service=WMS&version=1.3.0&request=GetCapabilities
- NNVL: https://gis.nnvl.noaa.gov/arcgis/rest/services
- ERDDAP: https://coastwatch.pfeg.noaa.gov/erddap, https://coastwatch.noaa.gov/erddap, https://cwcgom.aoml.noaa.gov/erddap

## Per layer

| Layer | Title | Config status | Class | Replacement or note |
|---|---|---|---|---|
| ghrsst-blended-ospo | Blended 5km Night (2016-present) | active | A fix style name | Backup: GIBS `GHRSST_L4_MUR_Sea_Surface_Temperature` |
| ghrsst-blended-star | Blended 5km Night (2002-2016) | ended | A fix style name | Backup: GIBS `GHRSST_L4_MUR_Sea_Surface_Temperature` |
| ghrsst-bld-dnospo | Blended 5km Day+Night (7/2019-present) | active | A fix style name | Backup: GIBS `GHRSST_L4_MUR_Sea_Surface_Temperature` |
| ghrsst-bld-diurn-ospo | Blended 5km Diurnal (7/2019-present) | active | A fix style name | Backup: GIBS `GHRSST_L4_MUR_Sea_Surface_Temperature` |
| crwsst | Coral Reef Watch SST (v3.1, 1985-present) | active | D removed: exact | Same product: West Coast ERDDAP `NOAA_DHW` (CORS yes, 1 to 4 s, all four variables rendered; needs an ERDDAP source type) |
| crwsstanomaly | Coral Reef Watch SST Anomaly (v3.1, 1985-present) | active | D removed: exact | Same product: West Coast ERDDAP `NOAA_DHW` (CORS yes, 1 to 4 s, all four variables rendered; needs an ERDDAP source type) |
| crwssthot-spot | Coral Reef Watch Bleaching Hotspot (v3.1,1985-present) | active | D removed: exact | Same product: West Coast ERDDAP `NOAA_DHW` (CORS yes, 1 to 4 s, all four variables rendered; needs an ERDDAP source type) |
| crwsstdhw | Coral Reef Watch Degree Heating Week (v3.1, 1985-present) | active | D removed: exact | Same product: West Coast ERDDAP `NOAA_DHW` (CORS yes, 1 to 4 s, all four variables rendered; needs an ERDDAP source type) |
| acsponrt-dyl3-s | ACSPO 2km Daily LEO L3S (NRT, day+night) | active | D removed: close | AM/PM L3S layers still on THREDDS. Same product on ERDDAP `noaacwLEOACSPOSSTL3SnrtCDaily`, but it timed out at 45 s |
| acsponrt-dyl3-sfr | ACSPO 2km Daily LEO L3S Fronts (NRT,day+night) | active | D removed: close | AM/PM L3S fronts still on THREDDS |
| acsponrt-anl3-s | ACSPO 2km AM LEO L3S (NRT,night) | active | A fix style name | - |
| acsponrt-anl3-sfr | ACSPO 2km AM LEO L3S Fronts (NRT,night) | active | A fix style name | - |
| acsponrt-pnl3-s | ACSPO 2km PM LEO L3S (NRT,night) | active | A fix style name | - |
| acsponrt-pnl3-sfr | ACSPO 2km PM LEO L3S Front (NRT,night) | active | A fix style name | - |
| acsponrt-adl3-s | ACSPO 2km AM LEO L3S (NRT,day) | active | A fix style name | - |
| acsponrt-pdl3-s | ACSPO 2km PM LEO L3S (NRT,day) | active | A fix style name | - |
| acsporan-dyl3-s | ACSPO 2km Daily LEO L3S (RAN,day+night,2002-2022) | active | D removed: close | AM/PM RAN L3S still on THREDDS |
| acsporan-dyl3-sfr | ACSPO 2km Daily LEO L3S Fronts (RAN,day+night,2002-2022) | active | D removed: none | None found |
| acsporan-anl3-s | ACSPO 2km AM LEO L3S (RAN,night,2006-2022) | active | A fix style name | - |
| acsporan-pnl3-s | ACSPO 2km PM LEO L3S (RAN,night,2002-2022) | active | A fix style name | - |
| acsporan-adl3-s | ACSPO 2km AM LEO L3S (RAN,day,2006-2022) | active | A fix style name | - |
| acsporan-pdl3-s | ACSPO 2km PM LEO L3S (RAN,day,2002-2022) | active | A fix style name | - |
| acsponppviirscw | ACSPO 4km NPP VIIRS (CW, v2.6) | active | A fix style name | Newest listed file is 2021 day 150.  |
| acspon20-viirscw | ACSPO 4km N20 VIIRS (CW, v2.6) | active | A fix style name | Newest listed file is 2021 day 150.  |
| acsponppviirsl3-u | ACSPO NPP VIIRS L3U Granule (v2.8) | active | A fix style name | - |
| acspon20-viirsl3-u | ACSPO N20 VIIRS L3U Granule (v2.8) | active | A fix style name | - |
| acspomaavhrrl3-u | ACSPO MetOp-A AVHRR L3U (v2.8) | ended | F not resolved | GIBS `AVHRR_MetOp-A_L3U_Sea_Surface_Temperature` (listed); THREDDS year folder listed no files |
| acspombavhrrl3-u | ACSPO MetOp-B AVHRR L3U (v2.8) | active | A fix style name | Backup: GIBS `AVHRR_MetOp-B_L3U_Sea_Surface_Temperature` |
| acspomcavhrrl3-u | ACSPO MetOp-C AVHRR L3U (v2.8) | active | A fix style name | Backup: GIBS `AVHRR_MetOp-C_L3U_Sea_Surface_Temperature` |
| acspoh08-ahil3-c | ACSPO H-8 AHI L3C (v2.9, Ended 2022) | ended | A fix style name | Test tile was blank.  |
| acspoh09-ahil3-c | ACSPO H-9 AHI L3C (v2.9) | active | D removed: none | None found |
| acspog19-abil3-c | ACSPO GOES-19 ABI L3C SST(v3.0) | active | D removed: close | AOML ERDDAP `goes19SSThourly` (0.8 s, no CORS) |
| acspog17-abil3-c | ACSPO GOES-17 ABI L3C (v2.71, ended 1/2023) | ended | F not resolved | Folder and files exist; GetMap gave 400 |
| acspog18-abil3-c | ACSPO GOES-18 ABI L3C (v2.9, 2023-) | active | D removed: none | None found |
| murssteez-d | JPL MUR SST EEZ (Daily) | ended | D removed: close | GIBS `GHRSST_L4_MUR_Sea_Surface_Temperature` (same source data, global, 1 km) |
| murssteez-o | JPL MUR SST EEZ (Monthly) | ended | D removed: close | NNVL `SURF_monthly` (5 km, listed) |
| murssteez-v | JPL MUR SST EEZ (Annual) | ended | D removed: close | NNVL `SURF_yearly` (5 km, listed) |
| smos | SMOS Salinity (daily) | active | A fix style name | - |
| smos3day | SMOS Salinity (3-day) | active | A fix style name | - |
| smap | SMAP Salinity (daily) | active | A fix style name | Backup: GIBS `SMAP_L3_Sea_Surface_Salinity_CAP_8Day_RunningMean` |
| chls3a-olci | S-3A Chlorophyll-a 4km (daily) | active | A fix style name | Backup: GIBS `S3A_OLCI_Chlorophyll_a` |
| chls3b-olci | S-3B Chlorophyll-a 4km (daily) | active | A fix style name | Backup: GIBS `S3B_OLCI_Chlorophyll_a` |
| chl-n20-viirs-p | NOAA-20 VIIRS Chlorophyll-a 4km (daily) | active | A fix style name | Backup: GIBS `VIIRS_NOAA20_Chlorophyll_a` |
| chl-n20-viirs-x | NOAA-20 VIIRS Chlorophyll-a 4km (weekly) | active | A fix style name | - |
| chln21-viirs | NOAA-21 VIIRS Chlorophyll-a 4km (daily) | active | F not resolved | GIBS `VIIRS_NOAA21_Chlorophyll_a` (rendered); THREDDS year folder listed no files |
| chl-nppviirs | S-NPP VIIRS Chlorophyll-a 4km (weekly) | active | A fix style name | - |
| chl-sciviirs | S-NPP VIIRS Chlorophyll-a 4km (SCI, daily) | active | A fix style name | - |
| chl-viirs-w | S-NPP VIIRS Chlorophyll-a 4km (SCI, weekly) | active | A fix style name | - |
| chl-viirs-m | S-NPP VIIRS Chlorophyll-a 4km (SCI, monthly) | active | A fix style name | - |
| chln20anom-viirs | NOAA-20 VIIRS Chlorophyll-a Anomaly 2km (daily) | active | A fix style name | - |
| chln20anomrat-viirs | NOAA-20 VIIRS  Chlorophyll-a Anomaly [ratio] 2km (daily) | active | A fix style name | - |
| chln20anomsci-viirs | NOAA-20 VIIRS Chlorophyll-a Anomaly 2km (SCI,daily) | active | A fix style name | - |
| chln20anomratsci-viirs | NOAA-20 VIIRS  Chlorophyll-a Anomaly [ratio] 2km (SCI,daily) | active | A fix style name | - |
| chlnppanom-viirs | S-NPP VIIRS Chlorophyll-a Anomaly 2km (daily) | active | A fix style name | - |
| chlnppanomrat-viirs | S-NPP VIIRS  Chlorophyll-a Anomaly [ratio] 2km (daily) | active | A fix style name | - |
| chlnppanomsci-viirs | S-NPP VIIRS Chlorophyll-a Anomaly 2km (SCI,daily) | active | A fix style name | - |
| chlnppanomratsci-viirs | S-NPP VIIRS  Chlorophyll-a Anomaly [ratio] 2km (SCI,daily) | active | A fix style name | - |
| k490n20-viirs | NOAA-20 VIIRS K490 4km (daily) | active | A fix style name | - |
| k490-viirs-p | S-NPP VIIRS K490 4km (daily) | active | A fix style name | - |
| k490-viirs-d | S-NPP VIIRS K490 4km (SCI, daily) | active | A fix style name | - |
| k490-viirs-w | S-NPP VIIRS K490 4km (SCI, weekly) | active | A fix style name | - |
| k490-viirs-m | S-NPP VIIRS K490 4km (SCI, monthly) | active | A fix style name | - |
| k-parn20-viirs | NOAA-20 VIIRS KPAR 4km (daily) | active | A fix style name | - |
| k-parnpp-viirs | S-NPP VIIRS KPAR 4km (daily) | active | A fix style name | - |
| k-parviirs-d | S-NPP VIIRS KPAR 4km (SCI, daily) | active | A fix style name | - |
| k-parviirs-w | S-NPP VIIRS KPAR 4km (SCI, weekly) | active | A fix style name | - |
| k-parviirs-m | S-NPP VIIRS KPAR 4km (SCI, monthly) | active | A fix style name | - |
| nlw410-viirs-d | S-NPP VIIRS nLw 410 4km (SCI, daily) | active | A fix style name | - |
| nlw410-viirs-w | S-NPP VIIRS nLw 410 4km (SCI, weekly) | active | A fix style name | Also drop `_edgemask` from the file name.  |
| nlw410-viirs-m | S-NPP VIIRS nLw 410 4km (SCI, monthly) | active | A fix style name | Also drop `_edgemask` from the file name.  |
| nlw443-viirs-d | S-NPP VIIRS nLw 443 4km (SCI, daily) | active | A fix style name | - |
| nlw443-viirs-w | S-NPP VIIRS nLw 443 4km (SCI, weekly) | active | A fix style name | - |
| nlw443-viirs-m | S-NPP VIIRS nLw 443 4km (SCI, monthly) | active | A fix style name | - |
| nlw486-viirs-d | S-NPP VIIRS nLw 486 4km (SCI, daily) | active | A fix style name | - |
| nlw486-viirs-w | S-NPP VIIRS nLw 486 4km (SCI, weekly) | active | A fix style name | - |
| nlw486-viirs-m | S-NPP VIIRS nLw 486 4km (SCI, monthly) | active | A fix style name | - |
| nlw551-viirs-d | S-NPP VIIRS nLw 551 4km (SCI, daily) | active | A fix style name | - |
| nlw551-viirs-w | S-NPP VIIRS nLw 551 4km (SCI, weekly) | active | A fix style name | - |
| nlw551-viirs-m | S-NPP VIIRS nLw 551 4km (SCI, monthly) | active | A fix style name | - |
| nlw671-viirs-d | S-NPP VIIRS nLw 671 4km (SCI, daily) | active | A fix style name | - |
| nlw671-viirs-w | S-NPP VIIRS nLw 671 4km (SCI, weekly) | active | A fix style name | - |
| nlw671-viirs-m | S-NPP VIIRS nLw 671 4km (SCI, monthly) | active | A fix style name | - |
| 638ag-viirs-d | S-NPP VIIRS 638ag 4km (SCI, daily) | active | A fix style name | - |
| 638ag-viirs-w | S-NPP VIIRS 638ag 4km (SCI, weekly) | active | A fix style name | - |
| 638ag-viirs-m | S-NPP VIIRS 638ag 4km (SCI, monthly) | active | A fix style name | - |
| chl300-olcilis | S-3 OLCI Chlorophyll-a MLR 300m Long Island Sound (Experimental, daily) | ended | D removed: close | Copernicus OLCI 300 m `CHL` (listed) |
| cdom300-olcilis | S-3 OLCI aCDOM(300) MLR 300m Long Island Sound (Experimental, daily) | test | D removed: none | None found |
| spm300-olcilis | S-3 OLCI Suspended Particulate Matter MLR 300m Long Island Sound (Experimental, daily) | test | D removed: none | None found |
| doc300-olcilis | S-3 OLCI Dissolved Organic Carbon MLR 300m Long Island Sound (Experimental, daily) | test | D removed: none | None found |
| chl750-viirsv | TEST S-NPP VIIRS Chlorophyll-a 750m (daily) | test | F not resolved | Sector folders seen for S-3A 300 m; others not checked |
| chl750sci-viirsv | TEST S-NPP VIIRS SCI Chlorophyll-a 750m (daily) | test | F not resolved | Sector folders seen for S-3A 300 m; others not checked |
| chl750-olciv | TEST S-3A OLCI Chlorophyll-a 750m (daily) | test | F not resolved | Sector folders seen for S-3A 300 m; others not checked |
| chl300-olcio | TEST S-3A OLCI Chlorophyll-a 300m (daily) | test | F not resolved | Sector folders seen for S-3A 300 m; others not checked |
| nceiblendnrtwind6hrb | NCEI Blended Wind 6hr barbs (nrt,6 hour) | active | D removed: close | Copernicus hourly wind `WIND_GLO_PHY_L4_NRT_012_004` (speed plus arrows; not a daily mean) |
| nceiblendnrtwindb | NCEI Blended Wind barbs (nrt,Daily) | active | D removed: close | Copernicus hourly wind `WIND_GLO_PHY_L4_NRT_012_004` (speed plus arrows; not a daily mean) |
| nceiblendnrtwind | NCEI Blended Windspeed (nrt,Daily) | active | D removed: close | Copernicus hourly wind `WIND_GLO_PHY_L4_NRT_012_004` (speed plus arrows; not a daily mean) |
| nceiblendwind6hrb | NCEI Blended Wind barbs (Science,6 hour) | active | D removed: close | Copernicus hourly wind `WIND_GLO_PHY_L4_NRT_012_004` (speed plus arrows; not a daily mean) |
| nceiblendwindb | NCEI Blended Wind barbs (Science,Daily) | active | D removed: close | Copernicus hourly wind `WIND_GLO_PHY_L4_NRT_012_004` (speed plus arrows; not a daily mean) |
| nceiblendwind | NCEI Blended Windspeed (Science,Daily) | active | D removed: close | Copernicus hourly wind `WIND_GLO_PHY_L4_NRT_012_004` (speed plus arrows; not a daily mean) |
| nceiblendmthwindb | NCEI Blended Wind barbs (Science,Monthly) | active | D removed: close | Copernicus monthly wind `WIND_GLO_PHY_CLIMATE_L4_MY_012_003` (to 2026-08) |
| nceiblendmthwind | NCEI Blended Windspeed (Science,Monthly) | active | D removed: close | Copernicus monthly wind `WIND_GLO_PHY_CLIMATE_L4_MY_012_003` (to 2026-08) |
| metop-cwindbas | Metop-C ASCAT wind barbs (ascending, NRT, Daily) | active | D removed: close | Copernicus ASCAT Metop-C 0.25° `WIND_GLO_PHY_L3_NRT_012_002`, ascending |
| metop-cwindbds | Metop-C ASCAT wind barbs (descending, NRT, Daily) | active | D removed: close | Copernicus ASCAT Metop-C 0.25° `WIND_GLO_PHY_L3_NRT_012_002`, descending |
| metop-cwindas | Metop-C ASCAT windspeed (ascending, NRT, Daily) | active | D removed: close | Copernicus ASCAT Metop-C 0.25° `WIND_GLO_PHY_L3_NRT_012_002`, ascending |
| metop-cwindds | Metop-C ASCAT windspeed (descending, NRT, Daily) | active | D removed: close | Copernicus ASCAT Metop-C 0.25° `WIND_GLO_PHY_L3_NRT_012_002`, descending |
| metop-bwindbas | Metop-B ASCAT wind barbs (ascending, NRT, Daily) | active | A fix style name | Layer `u_wind:v_wind-group`, style `vector_wind_barbs/…`.  |
| metop-bwindbds | Metop-B ASCAT wind barbs (descending, NRT, Daily) | active | A fix style name | Layer `u_wind:v_wind-group`, style `vector_wind_barbs/…`.  |
| metop-bwindas | Metop-B ASCAT windspeed (ascending, NRT, Daily) | active | A fix style name | - |
| metop-bwindds | Metop-B ASCAT windspeed (descending, NRT, Daily) | active | A fix style name | - |
| metop-awindbas | Metop-A ASCAT wind barbs (ascending,Daily,Ended 20211115) | ended | A fix style name | Layer `u_wind:v_wind-group`, style `vector_wind_barbs/…`.  |
| metop-awindbds | Metop-A ASCAT wind barbs (descending,Daily,Ended 20211115) | ended | A fix style name | Layer `u_wind:v_wind-group`, style `vector_wind_barbs/…`.  |
| metop-awindas | Metop-A ASCAT windspeed (ascending,Daily,Ended 20211115) | ended | A fix style name | - |
| metop-awindds | Metop-A ASCAT windspeed (descending, Daily, Ended 20211115) | ended | A fix style name | - |
| scatsatwindbds | SCATSAT-1 OSCAT-2 wind barbs (descending, Daily, Ended 20210301) | ended | A fix style name | Layer `u_wind:v_wind-group`, style `vector_wind_barbs/…`.  |
| scatsatwindas | SCATSAT-1 OSCAT-2 windspeed (ascending, Daily, Ended 20210301) | ended | A fix style name | - |
| scatsatwindds | SCATSAT-1 OSCAT-2 windspeed (descending, Daily, Ended 20210301) | ended | A fix style name | - |
| sla | Sea Level Anomaly (NRT) | active | C moved, latest file only | Copernicus `SEALEVEL_GLO_PHY_L4_NRT_008_046` `sla`, daily, dated |
| gos | Geostrophic Currents (NRT) | active | C moved, latest file only | Copernicus `ugos` and `vgos` components; arrows only from the THREDDS latest file |
| geocurrent-u | Geostrophic Current (Ucomp, NRT) | active | C moved, latest file only | Copernicus `ugos`, daily, dated |
| geocurrent-v | Geostrophic Current (Vcomp,NRT) | active | C moved, latest file only | Copernicus `vgos`, daily, dated |
| mesi | Multiparameter Eddy Significance Index (MESI) | active | D removed: none | Only CoastWatch ERDDAP, which timed out |
| acyclonic-eddy | Anticyclonic Eddies | active | D removed: none | Only CoastWatch ERDDAP, which timed out |
| cyclonic-eddy | Cyclonic Eddies | active | D removed: none | Only CoastWatch ERDDAP, which timed out |
| nrcs-sar | Arctic SAR NRCS Composite | active | D removed: none | None found; its ERDDAP copy is gone too |
| ohcna14 | Ocean Heat Content (Atlantic 14 day) | active | D removed: partial | NNVL `TCHP_weekly`, stops 2026-09-06 |
| mldna14 | Mixed Layer Depth (Atlantic 14 Day) | active | D removed: close | Copernicus `mlotst` (model mixed layer depth) |
| iso20na14 | Isosurface 20 degrees C (Atlantic 14 Day) | active | D removed: none | None found |
| ohcnp14 | Ocean Heat Content (N. Pacific 14 day) | active | D removed: partial | NNVL `TCHP_weekly`, stops 2026-09-06 |
| mldnp14 | Mixed Layer Depth (N. Pacific 14 Day) | active | D removed: close | Copernicus `mlotst` (model mixed layer depth) |
| iso20np14 | Isosurface 20 degrees C (N. Pacific 14 Day) | active | D removed: none | None found |
| ohcsp14 | Ocean Heat Content (S. Pacific 14 day) | active | D removed: partial | NNVL `TCHP_weekly`, stops 2026-09-06 |
| mldsp14 | Mixed Layer Depth (S. Pacific 14 Day) | active | D removed: close | Copernicus `mlotst` (model mixed layer depth) |
| iso20sp14 | Isosurface 20 degrees C (S. Pacific 14 Day) | active | D removed: none | None found |
| ohcna | Ocean Heat Content (Atlantic Daily stops 18-Jan-2024) | ended | A fix style name | - |
| mldna | Mixed Layer Depth (Atlantic Daily stops 18-Jan-2024) | ended | A fix style name | - |
| iso20na | Isosurface 20 degrees C (Atlantic Daily stops 18-Jan-2024) | ended | A fix style name | - |
| iso26na | Isosurface 26 degrees C (Atlantic Daily stops 18-Jan-2024) | ended | A fix style name | - |
| ohcnp | Ocean Heat Content (N. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| mldnp | Mixed Layer Depth (N. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| iso20np | Isosurface 20 degrees C (N. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| iso26np | Isosurface 26 degrees C (N. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| ohcsp | Ocean Heat Content (S. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| mldsp | Mixed Layer Depth (S. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| iso20sp | Isosurface 20 degrees C (S. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| iso26sp | Isosurface 26 degrees C (S. Pacific Daily stops 18-Jan-2024) | ended | A fix style name | - |
| tchp | Tropical Cyclone Heat Potential (AOML) | active | B works today | none needed |
| cbofsvib00 | CBOFS NowCast 00Z Vibrio Probability (day1) | active | E host error 500 | nowCOAST lists `vibrio_cbofs`; test GetMap returned an error, unproven |
| wcofsavgnc | WCOFS Avg NowCast Temperature (NCCOS) | active | E host error 500 | None found (nowCOAST has WCOFS currents only) |
| wcofsavgfc | WCOFS Avg Forecast Temperature | active | E host error 500 | None found (nowCOAST has WCOFS currents only) |
| wcofsavgsnc | WCOFS Avg NowCast Salinity | active | E host error 500 | None found (nowCOAST has WCOFS currents only) |
| wcofsavgsfc | WCOFS Avg Forecast Salinity | active | E host error 500 | None found (nowCOAST has WCOFS currents only) |
| ncomeast | NCOM Forecast SST (96hr) | active | E host error 500 | Close: Copernicus global `thetao` (listed, not rendered) or nowCOAST SST (rendered) |
| gfstemp | GFS Forecast Surface Temperature | ended | E host error 500 | Close: NNVL `GFST_3hour` (air temperature, listed) |
| gfsuwind | GFS Forecast U-component Surface Winds | ended | E host error 500 | Close: West Coast ERDDAP `NCEP_Global_Best` `ugrd10m` (10 m wind; listed) |
| gfsvwind | GFS Forecast V-component Surface Winds | ended | E host error 500 | Close: West Coast ERDDAP `NCEP_Global_Best` `vgrd10m` (10 m wind; listed) |
| gfsozone | GFS Forecast Total Ozone | ended | E host error 500 | Partial: NNVL weekly ozone, observed not forecast |
| turtle-watch | TurtleWatch Zone SST (1985-present) | active | D removed: exact | Same product: West Coast ERDDAP `NOAA_DHW` (CORS yes, 1 to 4 s, all four variables rendered; needs an ERDDAP source type) |
| seascapes8 | SeaScapes Classes 8 day (AOML) | active | B works today | none needed |
| seascapes-p8 | SeaScapes Probability 8 day (AOML) | active | B works today | none needed |
| seascapes-m | SeaScapes Classes Monthly (AOML) | active | B works today | none needed |
| seascapesprob-m | SeaScapes Probability (AOML) | active | B works today | none needed |
