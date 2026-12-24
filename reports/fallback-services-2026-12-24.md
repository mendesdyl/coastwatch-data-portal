# Stand-in services for THREDDS layers

Checked live 2026-12-24. Data: `scripts/config-fallbacks.json`. Each product had one tile or image requested with a plain
script (no browser), its pixels counted; each colour map, description URL, product page and DOI link was fetched once.

## Summary

- 88 layers have fallbacks, from 58 product definitions. 18 layers got a `statusNote`.
- Every description URL, colour map, product page and DOI link answered 200. The NASA CMR product pages and Copernicus
  pages are script-rendered, so for those only the status was checked, not the content.
- Not tested: value-for-value agreement with the THREDDS originals, and dates near each `start` / `end`.

## In the app

Every layer with a fallback was added on its own to the running app on 2026-12-24 (view 160°W 20°N, zoom 3; date
2026-12-10, or the last known date of an ended layer), and the service that ended up drawing it was recorded.

| Drawn by | Layers |
|---|---|
| NOAA THREDDS (own source) | 31 |
| Copernicus Marine | 25 |
| NASA GIBS | 15 |
| PacIOOS ERDDAP | 5 |
| NOAA NNVL | 3 |
| Nothing on that date | 9 |

The nine without data on that date all draw on a date they cover: four monthly products (December was not finished),
three 14-day ocean heat content layers and `tchp` (data end in September 2026) and MetOp-A temperature (ended 2021).
Monthly wind (`cm-wind-month`, `cm-windarrows-month`) lags: its newest month was August 2026. One layer (`ohcna`) moved on
because THREDDS stayed silent for 15 s; the others moved on within about 2 s.

Grey levels: ERDDAP rounds a value down to a level (measured against `dhw_5km` values), Copernicus rounds to the
nearest (measured with GetFeatureInfo). `erddapRamp` corrects for it.

## Licences and coverage

- Copernicus Marine products require visible credit with the DOI (set in `attribution`) and acceptance of
  https://marine.copernicus.eu/user-corner/service-commitments-and-licence.
- CoralTemp (`dhw_5km`): the 1985-2002 data (Met Office OSTIA) is for academic research only, so these fallbacks start
  2003-01-01. 2002 onward is free; NOAA Coral Reef Watch asks to be credited.
- `coastwatch.pfeg.noaa.gov/erddap/griddap/NOAA_DHW` answers with a 302 to PacIOOS without a CORS header, which a browser
  cannot follow. The config uses PacIOOS `dhw_5km` directly (sends `Access-Control-Allow-Origin: *`).
- Rolling near-real-time windows: the `start` of the chlorophyll and KD490 NRT products is that of 2026-12-24 and will
  drift. Copernicus answers HTTP 400 for a date it does not have and never draws another day (checked for chlorophyll and
  sea level), so a date that has left the NRT window moves on to the multi-year product. Multi-year products that still
  grow therefore have no `end`; the Coverage column below shows their newest date on 2026-12-24.

## Unit conversions

- Kelvin layers: GIBS temperatures are °C (offset 273.15); OSTIA is already Kelvin.
- Chlorophyll: services give mg/m³; layers say `mg/l` or `mg m-3` but hold mg/m³ numbers, so no conversion.
- Checked against live Copernicus point values on 2026-12-24: SST (kelvin), KD490 (m-1), wind (m s-1), sea level (m),
  geostrophic velocity (m/s), mixed layer depth (m) and model temperature (degrees_C). Salinity is reported in `.001`,
  the same number as PSU.
- Geostrophic velocities: services give m/s; layers say `meters`, so no conversion.
- Degree heating weeks: °C-weeks; the layer says `degrees Celsius`.

## Gaps

- No NNVL description URL (no matching `ServiceDescription` format).
- Altimetry on THREDDS now has only `rads_global_nrt_sla_latest.nc`. The time engine cannot say "only the newest date",
  so the THREDDS source was left unchanged and dated maps come from Copernicus.
- No fallback: nLw, KPAR, 638ag, chlorophyll anomaly, SST fronts, isotherm depth, eddies, MESI, SAR, SeaScapes,
  SCATSAT-1, geostationary hourly SST, GFS, WCOFS, CBOFS, Long Island Sound CDOM / SPM / DOC.
- Swaths: the three 404s in the survey are not moved URLs. Dated files load (CryoSat lags about two weeks); the
  `today_S1C.kml` / `today_S1D.kml` files were missing.

## Products

| Product key | Service | Layers | Tile result | Test date | Service units | Coverage |
|---|---|---|---|---|---|---|
| `cm-chl-month` | copernicus-marine | 1: chl-viirs-m | ok, 46204 opaque pixels | 2026-06-01 | mg/m³ | 1997-09-01 to now |
| `cm-chl-my` | copernicus-marine | 9: chls3a-olci, chls3b-olci, chl-n20-viirs-p, chl-n20-viirs-x, chln21-viirs, chl-nppviirs, chl-sciviirs, chl-viirs-w, chl750sci-viirsv | ok, 46290 opaque pixels | 2026-12-10 | mg/m³ | 1997-09-06 to 2026-12-15 |
| `cm-chl-nrt` | copernicus-marine | 9: chls3a-olci, chls3b-olci, chl-n20-viirs-p, chl-n20-viirs-x, chln21-viirs, chl-nppviirs, chl-sciviirs, chl-viirs-w, chl750sci-viirsv | ok, 46290 opaque pixels | 2026-12-10 | mg/m³ | 2026-11-16 to now |
| `cm-chl300-my` | copernicus-marine | 3: chl300-olcilis, chl300-olcio, chl750-olciv | ok, 4971 opaque pixels | 2026-12-10 | mg/m³ | 2016-04-25 to 2026-12-16 |
| `cm-chl300-nrt` | copernicus-marine | 3: chl300-olcilis, chl300-olcio, chl750-olciv | ok, 4968 opaque pixels | 2026-12-10 | mg/m³ | 2026-11-15 to now |
| `cm-geovel-my` | copernicus-marine | 1: gos | ok, 46431 opaque pixels | 2026-05-05 | service's own colours | 1993-01-01 to 2026-05-15 |
| `cm-geovel-nrt` | copernicus-marine | 1: gos | ok, 46517 opaque pixels | 2026-12-10 | service's own colours | 2024-07-01 to now |
| `cm-kd490-month` | copernicus-marine | 1: k490-viirs-m | ok, 46204 opaque pixels | 2026-06-01 | m^-1 | 1997-09-01 to now |
| `cm-kd490-my` | copernicus-marine | 4: k490n20-viirs, k490-viirs-p, k490-viirs-d, k490-viirs-w | ok, 46290 opaque pixels | 2026-12-10 | m^-1 | 1997-09-04 to 2026-12-15 |
| `cm-kd490-nrt` | copernicus-marine | 4: k490n20-viirs, k490-viirs-p, k490-viirs-d, k490-viirs-w | ok, 46290 opaque pixels | 2026-12-10 | m^-1 | 2026-11-16 to now |
| `cm-metopa-asc` | copernicus-marine | 1: metop-awindas | ok, 19203 opaque pixels | 2021-11-05 | m/s | 2007-01-01 to 2021-11-15 |
| `cm-metopa-asc-arrows` | copernicus-marine | 1: metop-awindbas | ok, 4275 opaque pixels | 2021-11-05 | service's own colours | 2007-01-01 to 2021-11-15 |
| `cm-metopa-des` | copernicus-marine | 1: metop-awindds | ok, 19862 opaque pixels | 2021-11-05 | m/s | 2007-01-01 to 2021-11-15 |
| `cm-metopa-des-arrows` | copernicus-marine | 1: metop-awindbds | ok, 4496 opaque pixels | 2021-11-05 | service's own colours | 2007-01-01 to 2021-11-15 |
| `cm-metopb-asc` | copernicus-marine | 1: metop-bwindas | ok, 19214 opaque pixels | 2026-12-10 | m/s | 2016-01-01 to now |
| `cm-metopb-asc-arrows` | copernicus-marine | 1: metop-bwindbas | ok, 4295 opaque pixels | 2026-12-10 | service's own colours | 2016-01-01 to now |
| `cm-metopb-des` | copernicus-marine | 1: metop-bwindds | ok, 18648 opaque pixels | 2026-12-10 | m/s | 2016-01-01 to now |
| `cm-metopb-des-arrows` | copernicus-marine | 1: metop-bwindbds | ok, 4256 opaque pixels | 2026-12-10 | service's own colours | 2016-01-01 to now |
| `cm-metopc-asc` | copernicus-marine | 1: metop-cwindas | ok, 17151 opaque pixels | 2026-12-10 | m/s | 2019-10-28 to now |
| `cm-metopc-asc-arrows` | copernicus-marine | 1: metop-cwindbas | ok, 3881 opaque pixels | 2026-12-10 | service's own colours | 2019-10-28 to now |
| `cm-metopc-des` | copernicus-marine | 1: metop-cwindds | ok, 16089 opaque pixels | 2026-12-10 | m/s | 2019-10-28 to now |
| `cm-metopc-des-arrows` | copernicus-marine | 1: metop-cwindbds | ok, 3597 opaque pixels | 2026-12-10 | service's own colours | 2019-10-28 to now |
| `cm-mld-my` | copernicus-marine | 6: mldna14, mldnp14, mldsp14, mldna, mldnp, mldsp | ok, 46217 opaque pixels | 2026-11-14 | m | 1993-01-01 to 2026-11-24 |
| `cm-mld-nrt` | copernicus-marine | 6: mldna14, mldnp14, mldsp14, mldna, mldnp, mldsp | ok, 46214 opaque pixels | 2026-12-10 | m | 2022-06-01 to now |
| `cm-sla-my` | copernicus-marine | 1: sla | ok, 46517 opaque pixels | 2026-05-05 | m | 1993-01-01 to 2026-05-15 |
| `cm-sla-nrt` | copernicus-marine | 1: sla | ok, 46517 opaque pixels | 2026-12-10 | m | 2024-07-01 to now |
| `cm-sss-my` | copernicus-marine | 3: smos, smos3day, smap | ok, 46255 opaque pixels | 2024-12-05 | PSU | 1993-01-01 to 2024-12-15 |
| `cm-sss-nrt` | copernicus-marine | 3: smos, smos3day, smap | ok, 46195 opaque pixels | 2026-12-10 | PSU | 2024-01-01 to now |
| `cm-sst-nrt` | copernicus-marine | 14: ghrsst-blended-ospo, ghrsst-bld-dnospo, ghrsst-bld-diurn-ospo, acsponrt-dyl3-s, acsponrt-anl3-s, acsponrt-pnl3-s, acsponrt-adl3-s, acsponrt-pdl3-s, acsponppviirscw, acspon20-viirscw, acsponppviirsl3-u, acspon20-viirsl3-u, acspombavhrrl3-u, acspomcavhrrl3-u | ok, 46282 opaque pixels | 2026-12-10 | K (-273.15 for °C layers) | 2024-01-17 to now |
| `cm-sst-rep` | copernicus-marine | 20: ghrsst-blended-ospo, ghrsst-bld-dnospo, ghrsst-bld-diurn-ospo, ghrsst-blended-star, acsponrt-dyl3-s, acsponrt-anl3-s, acsponrt-pnl3-s, acsponrt-adl3-s, acsponrt-pdl3-s, acsporan-dyl3-s, acsporan-anl3-s, acsporan-pnl3-s, acsporan-adl3-s, acsporan-pdl3-s, acsponppviirscw, acspon20-viirscw, acsponppviirsl3-u, acspon20-viirsl3-u, acspomaavhrrl3-u, murssteez-d | ok, 46282 opaque pixels | 2026-06-20 | K (-273.15 for °C layers) | 1981-10-01 to 2026-06-30 |
| `cm-thetao` | copernicus-marine | 1: ncomeast | ok, 46214 opaque pixels | 2026-12-10 | °C (+273.15 for Kelvin layers) | 2022-06-01 to now |
| `cm-ugos-my` | copernicus-marine | 1: geocurrent-u | ok, 46431 opaque pixels | 2026-05-05 | m/s | 1993-01-01 to 2026-05-15 |
| `cm-ugos-nrt` | copernicus-marine | 1: geocurrent-u | ok, 46517 opaque pixels | 2026-12-10 | m/s | 2024-07-01 to now |
| `cm-vgos-my` | copernicus-marine | 1: geocurrent-v | ok, 46431 opaque pixels | 2026-05-05 | m/s | 1993-01-01 to 2026-05-15 |
| `cm-vgos-nrt` | copernicus-marine | 1: geocurrent-v | ok, 46517 opaque pixels | 2026-12-10 | m/s | 2024-07-01 to now |
| `cm-wind-month` | copernicus-marine | 1: nceiblendmthwind | ok, 65536 opaque pixels | 2026-06-01 | m/s | 1994-07-01 to now |
| `cm-wind-my` | copernicus-marine | 2: nceiblendnrtwind, nceiblendwind | ok, 65536 opaque pixels | 2026-08-11 | m/s | 2007-01-11 to 2026-08-21 |
| `cm-wind-nrt` | copernicus-marine | 2: nceiblendnrtwind, nceiblendwind | ok, 65536 opaque pixels | 2026-12-10 | m/s | 2024-06-13 to now |
| `cm-windarrows-month` | copernicus-marine | 1: nceiblendmthwindb | ok, 14416 opaque pixels | 2026-06-01 | service's own colours | 1994-07-01 to now |
| `cm-windarrows-my` | copernicus-marine | 4: nceiblendnrtwind6hrb, nceiblendnrtwindb, nceiblendwind6hrb, nceiblendwindb | ok, 14464 opaque pixels | 2026-08-11 | service's own colours | 2007-01-11 to 2026-08-21 |
| `cm-windarrows-nrt` | copernicus-marine | 4: nceiblendnrtwind6hrb, nceiblendnrtwindb, nceiblendwind6hrb, nceiblendwindb | ok, 14155 opaque pixels | 2026-12-10 | service's own colours | 2024-06-13 to now |
| `crw-dhw` | pacioos-erddap | 1: crwsstdhw | ok, 63110 opaque pixels | 2026-12-10 | °C-weeks | 2003-01-01 to now |
| `crw-hotspot` | pacioos-erddap | 1: crwssthot-spot | ok, 63110 opaque pixels | 2026-12-10 | °C (+273.15 for Kelvin layers) | 2003-01-01 to now |
| `crw-sst` | pacioos-erddap | 2: crwsst, turtle-watch | ok, 63110 opaque pixels | 2026-12-10 | °C (+273.15 for Kelvin layers) | 2003-01-01 to now |
| `crw-ssta` | pacioos-erddap | 1: crwsstanomaly | ok, 63110 opaque pixels | 2026-12-10 | °C (+273.15 for Kelvin layers) | 2003-01-01 to now |
| `gibs-chl-n20` | nasa-gibs | 5: chl-n20-viirs-p, chl-n20-viirs-x, chl-nppviirs, chl-sciviirs, chl-viirs-w | ok, 29261 opaque pixels | 2026-12-10 | mg/m³ | 2017-12-13 to now |
| `gibs-chl-n21` | nasa-gibs | 1: chln21-viirs | ok, 30251 opaque pixels | 2026-12-10 | mg/m³ | 2023-03-31 to now |
| `gibs-chl-s3a` | nasa-gibs | 1: chls3a-olci | HTTP 404 | 2026-12-10 | mg/m³ | 2016-04-25 to now. 2026-12-10 was past the newest date (404). Re-tried 2026-12-05: ok. |
| `gibs-chl-s3b` | nasa-gibs | 1: chls3b-olci | HTTP 404 | 2026-12-10 | mg/m³ | 2018-05-14 to now. 2026-12-10 was past the newest date (404). Re-tried 2026-12-05: ok. |
| `gibs-chl-snpp` | nasa-gibs | 3: chl-nppviirs, chl-sciviirs, chl-viirs-w | ok, 26589 opaque pixels | 2026-10-23 | mg/m³ | 2012-01-02 to 2026-11-02 |
| `gibs-metopa` | nasa-gibs | 1: acspomaavhrrl3-u | ok, 23171 opaque pixels | 2021-11-06 | °C (+273.15 for Kelvin layers) | 2006-12-01 to 2021-11-16 |
| `gibs-metopb` | nasa-gibs | 1: acspombavhrrl3-u | empty at this tile | 2026-12-10 | °C (+273.15 for Kelvin layers) | 2012-10-19 to now. Single-satellite swath: the test tile had no pass. Tile 3/4/6 the same day: ok. |
| `gibs-metopc` | nasa-gibs | 1: acspomcavhrrl3-u | empty at this tile | 2026-12-10 | °C (+273.15 for Kelvin layers) | 2018-12-04 to now. Single-satellite swath: the test tile had no pass. Tile 3/4/6 the same day: ok. |
| `gibs-mur` | nasa-gibs | 21: ghrsst-blended-ospo, ghrsst-bld-dnospo, ghrsst-bld-diurn-ospo, ghrsst-blended-star, acsponrt-dyl3-s, acsponrt-anl3-s, acsponrt-pnl3-s, acsponrt-adl3-s, acsponrt-pdl3-s, acsporan-dyl3-s, acsporan-anl3-s, acsporan-pnl3-s, acsporan-adl3-s, acsporan-pdl3-s, acsponppviirscw, acspon20-viirscw, acsponppviirsl3-u, acspon20-viirsl3-u, acspombavhrrl3-u, acspomcavhrrl3-u, murssteez-d | ok, 47020 opaque pixels | 2026-12-10 | °C (+273.15 for Kelvin layers) | 2002-06-01 to now |
| `gibs-smap` | nasa-gibs | 3: smos, smos3day, smap | ok, 45773 opaque pixels | 2026-12-10 | PSU | 2015-05-08 to now |
| `nnvl-sst-month` | nnvl | 1: murssteez-o | ok, 62662 opaque pixels | 2026-06-15 | service's own colours | 1981-09-01 to now |
| `nnvl-sst-year` | nnvl | 1: murssteez-v | ok, 62662 opaque pixels | 2024-06-15 | service's own colours | 1982-01-01 to 2025-12-31 |
| `nnvl-tchp` | nnvl | 7: ohcna14, ohcnp14, ohcsp14, ohcna, ohcnp, ohcsp, tchp | ok, 62750 opaque pixels | 2026-08-27 | service's own colours | 1993-01-04 to 2026-09-06 |
