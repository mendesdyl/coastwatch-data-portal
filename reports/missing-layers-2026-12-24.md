# Layers no service could display: where their data went (2026-12-24)

Checked with direct requests to the live servers. **Outcome:** 20 of 25 layers draw again in the app. Five remain without
any service: `acspoh09-ahil3-c`, `nrcs-sar`, `acsponrt-dyl3-sfr`, `acsporan-dyl3-sfr`, `acspog17-abil3-c`.

Corrections made after the search, while building it:

- `acspog17-abil3-c` was not on the original list and `chl750-viirsv` did not belong on it (its variable is `chlor_a`).
- AOML's file also stands in for the ended daily isotherm and heat content layers.
- "Needs code" below means the `erddap-picture` source, which now exists (`src/map/CLAUDE.md`). The sea without eddies, painted by ERDDAP, is
  made clear in the browser.
- GOES-19: the hour and the change of units were verified in the app.
- Terms: the four ERDDAP datasets and UCAR's repository terms were read afterwards; see `DATA-LICENSES.md`.
- The app labels `spm300-olcilis` in m-1, as the original portal does; the dataset says mg/L.

The rest is the search as it was recorded. "ACAO" is the `Access-Control-Allow-Origin` header.

## Table

| layer | verdict | where | dates | usable now |
|---|---|---|---|---|
| cbofsvib00 | renamed (file name) | CO-OPS THREDDS | 2026-11-24..today | config fix, exact |
| wcofsavgnc, wcofsavgfc, wcofsavgsnc, wcofsavgsfc | renamed (file name) | CO-OPS THREDDS | 2026-11-24..today | config fix, exact |
| gfstemp, gfsuwind, gfsvwind, gfsozone | same product elsewhere | Unidata (UCAR) THREDDS, GFS 0.5 deg | 2026-11-24..2027-01-09 (rolling) | config, exact variable |
| iso20na14, iso20np14, iso20sp14 | same quantity elsewhere (daily, global, not 14-day) | AOML THREDDS UOHC, D20 | 2012-08-27..2026-12-23 | config, close |
| seascapes8, seascapes-p8, seascapes-m, seascapesprob-m | not gone: only the catalog pages 404 | AOML THREDDS WMS | to 2026-06-26 / 2026-06-15 | already correct; stale data |
| acspog19-abil3-c | similar product (processing not identified) | AOML THREDDS GOES19SSTHOURLY | 2026-12-19..12-24 (about 5 days) | config, close |
| acspog18-abil3-c | same product elsewhere (ACSPO G18 L3C v2.90) | pfeg ERDDAP goes_west | 2022-06-07..2026-12-24 | needs code (no ACAO) |
| cdom300-olcilis, spm300-olcilis, doc300-olcilis | same product elsewhere (archive) | PolarWatch ERDDAP | 2017-01-01..2025-02-28 | needs code |
| acyclonic-eddy, cyclonic-eddy | same product elsewhere | CoastWatch ERDDAP | 2020-05-05..2026-12-17 | needs code |
| mesi | same product elsewhere | CoastWatch ERDDAP | 2020-05-06..2026-11-03 | needs code |
| acsponrt-dyl3-sfr | listed on pfeg/AOML ERDDAP, data NOT served | - | - | nothing today |
| acsporan-dyl3-sfr | listed on PIFSC/AOML ERDDAP, data NOT served | - | - | nothing today |
| acspoh09-ahil3-c | nothing found | - | - | none |
| nrcs-sar | nothing found | - | - | none |
| acspog17-abil3-c | unresolved: files exist, WMS refuses | CoastWatch THREDDS | ended 2023-01-10 | none |

## Config-only fixes and replacements (tested GetMap, PNG with visible data)

### CO-OPS (exact; folder unchanged, files renamed)
`source.time.fileBase`:
- cbofsvib00: `cbofs.t00z.<fbftag>.vibrioprob.nc`
- wcofsavgnc, wcofsavgsnc: `wcofs.t03z.<fbftag>.avg.nowcast.nc`
- wcofsavgfc, wcofsavgsfc: `wcofs.t03z.<fbftag>.avg.forecast.nc`

ALSO REQUIRED: the host refuses `boxfill/rainbow` (400). Add `wmsStyles` for `opendap.co-ops.nos.noaa.gov` in public/config/app.json like coastwatch.noaa.gov's (prefix boxfill -> default-scalar, palette rainbow/Rainbow -> x-Rainbow).

Test (200 image/png, no ACAO):
https://opendap.co-ops.nos.noaa.gov/thredds/wms/NOAA/WCOFS/MODELS/2026/12/24/wcofs.t03z.20261224.avg.nowcast.nc?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=temp&STYLES=default-scalar/x-Rainbow&CRS=EPSG:3857&BBOX=-15028131,3248973,-12801877,6446276&WIDTH=384&HEIGHT=384&FORMAT=image/png&TRANSPARENT=true&COLORSCALERANGE=5,30
Also tested: salt, forecast temp, CBOFS probday1 (all values at the bottom of 0..100 that day, so one flat colour). Forecast salt not tested separately (same file). Legend request works. Old `nos.*` names answer 500, which is the original "server error". The window is about 30 days (2026-11-23 gives 500).

### GFS (Unidata)
source: base `https://thredds.ucar.edu/thredds/wms/grib/NCEP/GFS/Global_0p5deg/`, time `{code:"T", fileBase:"Best", step:"P1D"}`; layer names unchanged (Temperature_surface, u-component_of_wind_maximum_wind, v-component_of_wind_maximum_wind, Total_ozone_entire_atmosphere_single_layer).
Needs an app.json host entry for thredds.ucar.edu with wmsStyles (boxfill -> default-scalar, Rainbow -> x-Rainbow). `alg` (gfsozone's palette) is refused (400): map it to another palette.
Test (200 image/png, no ACAO on GetMap):
https://thredds.ucar.edu/thredds/wms/grib/NCEP/GFS/Global_0p5deg/Best?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=Temperature_surface&STYLES=default-scalar/x-Rainbow&CRS=EPSG:3857&BBOX=-20037508,-12000000,20037508,12000000&WIDTH=512&HEIGHT=320&FORMAT=image/png&TRANSPARENT=true&COLORSCALERANGE=220,320&TIME=2026-12-24T00:00:00.000Z
Attribution: "NOAA NCEP GFS via NSF Unidata THREDDS". Differences: 0.5 deg rolling month plus forecast, not the NCEI archive; Unidata's server is a public service with no availability promise (terms not reviewed). The ended-product statusNote and latest-date snapshot need updating.
NCEI note: the current files are in model-gfs-004-files (up to 202612), but NCEI WMS and OPeNDAP answered 500 (backend S3 404) on every file tried.

### 20 C isotherm (AOML)
source: base `https://cwcgom.aoml.noaa.gov/thredds/wms/UOHC/`, layer `D20`, time `{code:"T", fileBase:"UOHC.nc", step:"P1D"}`, styleSyntax boxfill, units m. All three layers can point to it (global grid).
Test (200 image/png, no ACAO):
https://cwcgom.aoml.noaa.gov/thredds/wms/UOHC/UOHC.nc?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=D20&STYLES=boxfill/rainbow&CRS=EPSG:3857&BBOX=-11000000,0,0,7000000&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true&COLORSCALERANGE=0,200&TIME=2026-12-23T12:00:00Z
product: "NOAA OSPO Satellite Ocean Heat Content suite, D20 (served by AOML)"; differs: "Daily global 0.25 degree field instead of the 14-day regional composite."; url https://www.ospo.noaa.gov/Products/ocean/ocean_heat.html; attribution "NOAA/NESDIS OSPO, AOML"; start 2012-08-27.
Same file also has D26 and Ocean_Heat_Content (possible better stand-in for ohc* layers than the current one; not assessed).

### GOES-19 SST (AOML)
source: base `https://cwcgom.aoml.noaa.gov/thredds/wms/GOES19SSTHOURLY/`, layer `sst`, time `{code:"T", fileBase:"SST.nc", step:"PT1H"}`. Units are deg C, not Kelvin: the style range must change (about 0..37). NOT verified: that code T sends the hour for PT1H, and that a unit change fits the fallback mechanism.
Test (200 image/png, no ACAO):
https://cwcgom.aoml.noaa.gov/thredds/wms/GOES19SSTHOURLY/SST.nc?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=sst&STYLES=boxfill/rainbow&CRS=EPSG:3857&BBOX=-10000000,-2000000,-3000000,6000000&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true&COLORSCALERANGE=0,32&TIME=2026-12-24T16:00:00Z
differs: "AOML's hourly GOES-19 SST grid, last few days only; its processing and version are not stated, so it may not be ACSPO." start: rolling, 2026-12-19 today.

### SeaScapes
No change needed to URLs. 200 image/png for all four (CLASS and P, both periods), e.g.
https://cwcgom.aoml.noaa.gov/thredds/wms/SEASCAPE_8DAY/SEASCAPES.nc?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=CLASS&STYLES=boxfill/rainbow&CRS=EPSG:3857&BBOX=-20037508,-10000000,20037508,10000000&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=true&COLORSCALERANGE=1,33&TIME=2026-06-26T12:00:00Z
Data: 2002-08-29..2026-06-26 (8 day), 2002-09-15..2026-06-15 (monthly). No ACAO. A date after the end gives nothing, which may be why they look broken.

## Need code (data is there, host sends no ACAO)
Options: a picture-only ERDDAP source (dataset grid fixed in config or snapshot, remap to Mercator by drawing strips, no pixel reading), ERDDAP WMS in EPSG:4326 (no `wms` source type exists), or the relay. ERDDAP latitude is often descending: check each dataset.

- LIS: https://polarwatch.noaa.gov/erddap/griddap/noaacwappsS3ABcolorLISDaily (variables cdom [m^-1], spm [mg/L], doc [umol/L]). Exact product ("PROVISIONAL"), ends 2025-02-28.
  Test 200 image/png, no ACAO: .../noaacwappsS3ABcolorLISDaily.transparentPng?spm%5B(2025-02-28T00:00:00Z)%5D%5B(41.5):(40.5)%5D%5B(-74):(-71.8)%5D&.draw=surface&.vars=longitude%7Clatitude%7Cspm&.colorBar=Rainbow%7CC%7CLinear%7C1%7C20%7C&.size=512%7C256
  Note the app labels spm300 units "m-1"; this dataset says mg/L.
- Eddies: https://coastwatch.noaa.gov/erddap/griddap/noaacweddymunsterdaily (Label_anti, Label_cyclo). 200 image/png, no ACAO:
  .../noaacweddymunsterdaily.transparentPng?Label_anti%5B(2026-10-01T00:00:00Z)%5D%5B(30):(45)%5D%5B(-70):(-40)%5D&.draw=surface&.vars=longitude%7Clatitude%7CLabel_anti&.colorBar=Rainbow%7CC%7CLinear%7C0%7C5000%7C&.size=256%7C256
  Non-eddy cells draw as the bottom colour (purple), not transparent; a picture-only source would have to deal with that.
- MESI: https://coastwatch.noaa.gov/erddap/griddap/noaacweddymesidaily (mesi), global PNG seen:
  .../noaacweddymesidaily.transparentPng?mesi%5B(2026-11-03T00:00:00Z)%5D%5B(-59.875):(59.875)%5D%5B(-179.875):(179.875)%5D&.draw=surface&.vars=longitude%7Clatitude%7Cmesi&.colorBar=Rainbow%7CC%7CLinear%7C0%7C1%7C&.size=512%7C256
  (the munster dataset's mesi was empty on 2026-12-17).
- GOES-18: https://coastwatch.pfeg.noaa.gov/erddap/griddap/goes_west (sea_surface_temperature, deg C; also sst_gradient_magnitude). 200 image/png, no ACAO:
  .../goes_west.transparentPng?sea_surface_temperature%5B(2026-12-24T12:00:00Z)%5D%5B(50):(10)%5D%5B(-160):(-120)%5D&.draw=surface&.vars=longitude%7Clatitude%7Csea_surface_temperature&.colorBar=Rainbow%7CC%7CLinear%7C0%7C32%7C&.size=256%7C256
  Differs: 0.02 deg L3C served in Celsius.
- PolarWatch also has noaacwOHCna/np/sp with iso20C, but they end 2024-01-18; AOML above is better.

Possible config-only similar product for spm300 (NOT recommended as equal): Copernicus `OCEANCOLOUR_GLO_BGC_L3_NRT_009_101/cmems_obs-oc_glo_bgc-transp_nrt_l3-multi-4km_P1D_202311/SPM` (g/m3, 4 km not 300 m, 2023-10-01..2026-12-23, ACAO *). z7 tile 47/38 and z4 6/4 returned 200 PNG with data; I did not confirm good coverage inside Long Island Sound itself. Copernicus CDM(443) is not aCDOM(300); nothing for DOC.

## Nothing today
- L3S front layers: pfeg and cwcgom ERDDAPs still list noaacwLEOACSPOSSTL3SnrtCDaily (NRT) and ...SCDaily (science), PIFSC lists ACSPO_LEO_L3S (2000-02-24..2026-10-19, has sst_gradient_magnitude; ACAO only for https://ahi.pifsc.gov). Every data request failed: pfeg/AOML redirect to coastwatch.noaa.gov ERDDAP, which answers 404; PIFSC answered 404. coastwatch.noaa.gov's full list (173 lines) no longer includes them. That ERDDAP was visibly reloading during the session (502, then 9 datasets, then 173), so re-check later. The AM and PM front layers are still served by THREDDS.
- acspoh09: CoastWatch THREDDS folder list, CoastWatch/PolarWatch/pfeg/AOML/PacIOOS/upwell/PIFSC ERDDAP searches, GIBS layer list: no H09 SST with pictures. (PO.DAAC holds the files; no picture service found, not exhaustively checked.)
- nrcs-sar: PolarWatch only has ASCAT ice classification (a different quantity); nothing on the others or GIBS (its OPERA/NISAR radar layers are different products; not tested).
- acspog17-abil3-c: unresolved. Folder, OPeNDAP (.dds 200), WCS, NCSS and ISO work; WMS answers 400 (Apache "Unknown Reason") on a real file, on the CoastWatch/G17/GRID/NRT/L3C/WW00 path too. catalog_g17_nrt.xml only points back to the same folder. A G16 file also gives 400 and an H08 file 500, so WMS looks broken for the old geostationary folders generally (check acspoh08-ahil3-c and any G16 layer). No G17 ERDDAP dataset seen on pfeg/AOML. WCS returns data files, not pictures (GetCoverage not tested).

## CoastWatch THREDDS folders seen
The catalog tree (depth 3) lists no folder for any of the removed products. Direct probes (404): gridLEODYNRTL3SWW00, gridLEODYRANL3SWW00, gridH09AHINRTL3CWW00, gridG18/G19ABINRTL3CWW00, ChlCDOMOLCIs3abRegionDailyLIS, MunsterSLA*, SAR nrcs variants, OHC/*/14Day. (200): gridLEOAM/PMNRTL3SWW00, gridH08AHINRTL3CWW00, gridG16/G17ABINRTL3CWW00, OHC/NA/Daily. Renamed spellings I guessed were all 404; guessing cannot rule out every name.

## Could not check / not verified
- marac ERDDAP search timed out; nowCOAST only glanced at; NOAA open-data buckets, NOMADS, IOOS/MARACOOS not searched.
- Several "same product" verdicts rest on dataset titles and metadata, not value-by-value comparison.
