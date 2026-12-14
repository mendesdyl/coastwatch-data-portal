# Gridded layers: live smoke check

Run 2026-12-14T22:53:16.699Z by `node scripts/smoke-gridded.mjs` (`pnpm smoke:gridded`). For each `thredds-wms` layer: walk back from 2026-12-14 in the product's native step (up to 21 daily steps; 9 weekly; 7 monthly; 4 yearly; 14 days for 10-minute/hourly products, probed at 12:00 UTC) using the time engine, and request a 512x512 GetMap PNG of the whole world in EPSG:3857 with the layer's default palette and range. "Visible" is the fraction of pixels with alpha > 0, decoded from the PNG's IDAT stream (`scripts/lib/png-alpha.mjs`); "empty" means a valid PNG with no visible pixel. Concurrency 6, 30 s timeout, one retry.

## Summary

- Layers checked: 161
- Loadable with data: 82
- Loadable but fully transparent: 0
- No loadable date in the window: 75 (of which config status ended: 9)
- Skipped: 4
- Latest date is today or yesterday: 49; older than a week: 23

## Per layer

| Layer | Code | Step | Status | Result | Latest loadable date | HTTP | Visible | Note |
|---|---|---|---|---|---|---|---|---|
| ghrsst-blended-ospo | d | P1D | active | ok | 2026-12-13 | 200 | 59.5% |  |
| ghrsst-blended-star | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| ghrsst-bld-dnospo | d | P1D | active | ok | 2026-12-13 | 200 | 59.5% |  |
| ghrsst-bld-diurn-ospo | d | P1D | active | ok | 2026-12-13 | 200 | 59.5% |  |
| crwsst | d | P1D | active | ok | 2026-12-13 | 200 | 59.5% |  |
| crwsstanomaly | d | P1D | active | ok | 2026-12-13 | 200 | 35.8% |  |
| crwssthot-spot | d | P1D | active | ok | 2026-12-13 | 200 | 37.5% |  |
| crwsstdhw | d | P1D | active | ok | 2026-12-13 | 200 | 34.6% |  |
| acsponrt-dyl3-s | t | PT10M | active | ok | 2026-12-13 | 200 | 21.2% |  |
| acsponrt-dyl3-sfr | t | PT10M | active | ok | 2026-12-13 | 200 | 1.0% |  |
| acsponrt-anl3-s | t | PT10M | active | ok | 2026-12-13 | 200 | 11.5% |  |
| acsponrt-anl3-sfr | t | PT10M | active | ok | 2026-12-13 | 200 | 0.4% |  |
| acsponrt-pnl3-s | t | PT10M | active | ok | 2026-12-13 | 200 | 11.3% |  |
| acsponrt-pnl3-sfr | t | PT10M | active | ok | 2026-12-13 | 200 | 0.3% |  |
| acsponrt-adl3-s | t | PT10M | active | ok | 2026-12-13 | 200 | 9.8% |  |
| acsponrt-pdl3-s | t | PT10M | active | ok | 2026-12-13 | 200 | 11.1% |  |
| acsporan-dyl3-s | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acsporan-dyl3-sfr | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acsporan-anl3-s | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acsporan-pnl3-s | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acsporan-adl3-s | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acsporan-pdl3-s | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acsponppviirscw | p | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| acspon20-viirscw | p | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| acsponppviirsl3-u | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acspon20-viirsl3-u | t | PT10M | active | ok | 2026-12-14 | 200 | 0.2% |  |
| acspomaavhrrl3-u | t | PT10M | active | fail | — | 404 | — | no file in the last 14 PT10M steps (HTTP 404); check template or product latency |
| acspombavhrrl3-u | t | PT10M | active | ok | 2026-12-14 | 200 | 0.2% |  |
| acspomcavhrrl3-u | t | PT10M | active | ok | 2026-12-14 | 200 | 0.3% |  |
| acspoh08-ahil3-c | h | PT1H | ended | fail | — | 404 | — | product ended (config status) |
| acspoh09-ahil3-c | h | PT1H | active | ok | 2026-12-14 | 200 | 2.3% |  |
| acspog19-abil3-c | h | PT1H | active | ok | 2026-12-14 | 200 | 1.9% |  |
| acspog17-abil3-c | h | PT1H | ended | fail | — | 404 | — | product ended (config status) |
| acspog18-abil3-c | h | PT1H | active | ok | 2026-12-14 | 200 | 1.9% |  |
| murssteez-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| murssteez-o | o | P1M | active | fail | — | 404 | — | no file in the last 7 P1M steps (HTTP 404); check template or product latency |
| murssteez-v | v | P1Y | active | fail | — | 404 | — | no file in the last 4 P1Y steps (HTTP 404); check template or product latency |
| smos | d | P1D | active | ok | 2026-12-13 | 200 | 16.9% |  |
| smos3day | d | P1D | active | ok | 2026-12-09 | 200 | 25.4% |  |
| smap | d | P1D | active | ok | 2026-12-13 | 200 | 27.2% |  |
| chls3a-olci | p | P1D | active | ok | 2026-12-12 | 200 | 5.3% |  |
| chls3b-olci | p | P1D | active | ok | 2026-12-12 | 200 | 0.7% |  |
| chl-n20-viirs-p | p | P1D | active | ok | 2026-12-10 | 200 | 9.3% |  |
| chl-n20-viirs-x | x | P7D | active | ok | 2026-11-30 | 200 | 24.1% |  |
| chln21-viirs | p | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| chl-nppviirs | x | P7D | active | ok | 2026-11-09 | 200 | 23.8% |  |
| chl-sciviirs | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| chl-viirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| chl-viirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| chln20anom-viirs | d | P1D | active | ok | 2026-12-11 | 200 | 4.6% |  |
| chln20anomrat-viirs | d | P1D | active | ok | 2026-12-11 | 200 | 4.6% |  |
| chln20anomsci-viirs | d | P1D | active | ok | 2026-12-05 | 200 | 5.5% |  |
| chln20anomratsci-viirs | d | P1D | active | ok | 2026-12-05 | 200 | 5.5% |  |
| chlnppanom-viirs | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| chlnppanomrat-viirs | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| chlnppanomsci-viirs | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| chlnppanomratsci-viirs | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| k490n20-viirs | p | P1D | active | ok | 2026-12-10 | 200 | 9.1% |  |
| k490-viirs-p | p | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| k490-viirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| k490-viirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| k490-viirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| k-parn20-viirs | p | P1D | active | ok | 2026-12-10 | 200 | 9.2% |  |
| k-parnpp-viirs | p | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| k-parviirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| k-parviirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| k-parviirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| nlw410-viirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nlw410-viirs-w | w | P7D | active | fail | — | 404 | — | no file in the last 9 P7D steps (HTTP 404); check template or product latency |
| nlw410-viirs-m | m | P1M | active | fail | — | 404 | — | no file in the last 7 P1M steps (HTTP 404); check template or product latency |
| nlw443-viirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nlw443-viirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| nlw443-viirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| nlw486-viirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nlw486-viirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| nlw486-viirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| nlw551-viirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nlw551-viirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| nlw551-viirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| nlw671-viirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nlw671-viirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| nlw671-viirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| 638ag-viirs-d | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| 638ag-viirs-w | w | P7D | active | ok | 2026-11-02 | 200 | 21.5% |  |
| 638ag-viirs-m | m | P1M | active | ok | 2026-10-14 | 200 | 31.6% |  |
| chl300-olcilis | d | P1D | test | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| cdom300-olcilis | d | P1D | test | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| spm300-olcilis | d | P1D | test | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| doc300-olcilis | d | P1D | test | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| chl750-viirsv | f | P1D | test | skipped | — | — | — | sector scrape needs snapshots (M9) |
| chl750sci-viirsv | f | P1D | test | skipped | — | — | — | sector scrape needs snapshots (M9) |
| chl750-olciv | f | P1D | test | skipped | — | — | — | sector scrape needs snapshots (M9) |
| chl300-olcio | f | P1D | test | skipped | — | — | — | sector scrape needs snapshots (M9) |
| nceiblendnrtwind6hrb | d | P1D | active | ok | 2026-12-13 | 200 | 2.5% |  |
| nceiblendnrtwindb | d | P1D | active | ok | 2026-12-13 | 200 | 2.5% |  |
| nceiblendnrtwind | d | P1D | active | ok | 2026-12-13 | 200 | 62.5% |  |
| nceiblendwind6hrb | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nceiblendwindb | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nceiblendwind | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nceiblendmthwindb | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| nceiblendmthwind | g | P1M | active | ok | 2026-10-14 | 200 | 63.0% |  |
| metop-cwindbas | d | P1D | active | ok | 2026-12-13 | 200 | 0.8% |  |
| metop-cwindbds | d | P1D | active | ok | 2026-12-13 | 200 | 0.8% |  |
| metop-cwindas | d | P1D | active | ok | 2026-12-13 | 200 | 19.2% |  |
| metop-cwindds | d | P1D | active | ok | 2026-12-13 | 200 | 18.8% |  |
| metop-bwindbas | d | P1D | active | ok | 2026-12-13 | 200 | 0.8% |  |
| metop-bwindbds | d | P1D | active | ok | 2026-12-13 | 200 | 0.8% |  |
| metop-bwindas | d | P1D | active | ok | 2026-12-13 | 200 | 18.8% |  |
| metop-bwindds | d | P1D | active | ok | 2026-12-13 | 200 | 19.5% |  |
| metop-awindbas | d | P1D | ended | fail | — | 404 | — | product ended (config status) |
| metop-awindbds | d | P1D | ended | fail | — | 404 | — | product ended (config status) |
| metop-awindas | d | P1D | ended | fail | — | 404 | — | product ended (config status) |
| metop-awindds | d | P1D | ended | fail | — | 404 | — | product ended (config status) |
| scatsatwindbds | d | P1D | ended | fail | — | 404 | — | product ended (config status) |
| scatsatwindas | d | P1D | ended | fail | — | 404 | — | product ended (config status) |
| scatsatwindds | d | P1D | ended | fail | — | 404 | — | product ended (config status) |
| sla | c | P1D | active | ok | 2026-12-13 | 200 | 40.4% |  |
| gos | c | P1D | active | ok | 2026-12-13 | 200 | 40.4% |  |
| geocurrent-u | c | P1D | active | ok | 2026-12-13 | 200 | 40.0% |  |
| geocurrent-v | c | P1D | active | ok | 2026-12-13 | 200 | 40.1% |  |
| mesi | b | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| acyclonic-eddy | b | P1D | active | ok | 2026-12-08 | 200 | 7.1% |  |
| cyclonic-eddy | b | P1D | active | ok | 2026-12-08 | 200 | 7.2% |  |
| nrcs-sar | e | P1D | active | ok | 2026-12-13 | 200 | 24.2% |  |
| ohcna14 | d | P1D | active | ok | 2026-12-13 | 200 | 3.7% |  |
| mldna14 | d | P1D | active | ok | 2026-12-13 | 200 | 1.7% |  |
| iso20na14 | d | P1D | active | ok | 2026-12-13 | 200 | 1.8% |  |
| ohcnp14 | d | P1D | active | ok | 2026-12-13 | 200 | 6.8% |  |
| mldnp14 | d | P1D | active | ok | 2026-12-13 | 200 | 3.6% |  |
| iso20np14 | d | P1D | active | ok | 2026-12-13 | 200 | 3.6% |  |
| ohcsp14 | d | P1D | active | ok | 2026-12-13 | 200 | 8.7% |  |
| mldsp14 | d | P1D | active | ok | 2026-12-13 | 200 | 3.4% |  |
| iso20sp14 | d | P1D | active | ok | 2026-12-13 | 200 | 3.4% |  |
| ohcna | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| mldna | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| iso20na | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| iso26na | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| ohcnp | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| mldnp | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| iso20np | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| iso26np | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| ohcsp | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| mldsp | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| iso20sp | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| iso26sp | d | P1D | active | fail | — | 404 | — | no file in the last 21 P1D steps (HTTP 404); check template or product latency |
| tchp | T | P1D | active | fail | — | 400 | — | no file in the last 21 P1D steps (HTTP 400); check template or product latency |
| cbofsvib00 | d | P1D | active | fail | — | 500 | — | errors: 500 |
| wcofsavgnc | d | P1D | active | fail | — | 500 | — | errors: 500 |
| wcofsavgfc | d | P1D | active | fail | — | 500 | — | errors: 500 |
| wcofsavgsnc | d | P1D | active | fail | — | 500 | — | errors: 500 |
| wcofsavgsfc | d | P1D | active | fail | — | 500 | — | errors: 500 |
| ncomeast | d | P1D | active | fail | — | 500 | — | errors: 500 |
| gfstemp | d | P1D | active | fail | — | 500 | — | errors: 500 |
| gfsuwind | d | P1D | active | fail | — | 500 | — | errors: 500 |
| gfsvwind | d | P1D | active | fail | — | 500 | — | errors: 500 |
| gfsozone | d | P1D | active | fail | — | 500 | — | errors: 500 |
| turtle-watch | d | P1D | active | ok | 2026-12-13 | 200 | 0.8% |  |
| seascapes8 | N | P8D | active | fail | — | 400 | — | no file in the last 9 P8D steps (HTTP 400); check template or product latency |
| seascapes-p8 | N | P8D | active | fail | — | 400 | — | no file in the last 9 P8D steps (HTTP 400); check template or product latency |
| seascapes-m | S | P1M | active | ok | 2026-06-14 | 200 | 42.2% |  |
| seascapesprob-m | S | P1M | active | ok | 2026-06-14 | 200 | 100.0% |  |

## Failures and causes

Triage run 2026-12-14 against the live THREDDS catalogs (`/thredds/catalog/<path>/catalog.xml`) and direct GetMap requests. Classes: (a) product discontinued or ended upstream; (b) data lags more than the default 14 to 21 step window; (c) URL or time template wrong (our builder); (d) server error (HTTP 500 from the host). Rows group layers that share the same evidence; "likely" means inferred from the family and not checked layer by layer.

| id | symptom | cause class | evidence URL |
|---|---|---|---|
| ghrsst-blended-star | 404 for all 21 daily steps (2026-11-24 to 2026-12-14) | (a) ended. Newest year folder in the catalog is 2016 (last file 20161231000000-STAR) | https://coastwatch.noaa.gov/thredds/catalog/Blended/SST5km/Night/GHRSSTSTAR/catalog.xml |
| murssteez-d (and murssteez-o, murssteez-v: likely same) | 404 across daily, monthly and yearly steps | (a) ended. Last file JPLMUR_2022240 (2022-08-28) | https://coastwatch.noaa.gov/thredds/catalog/sstJPLMURBlendedSubsetDailyec/catalog.xml |
| gfstemp, gfsuwind, gfsvwind, gfsozone | HTTP 500 on every step | (a) ended, with (d) symptom. Newest catalog folder 202212 | https://www.ncei.noaa.gov/thredds/catalog/model-gfs-003-files/catalog.xml |
| chl300-olcilis (status test) | 404 for 21 steps | (a) ended. Newest catalog folder 2025, last file 20250228 | https://coastwatch.noaa.gov/thredds/catalog/ChlCDOMOLCIs3abRegionDailyLIS/catalog.xml |
| acspomaavhrrl3-u | 404 for 14 PT10M steps | (a) likely. MetOp-A product, no 2026 year folder in the catalog. Confirm before changing config | https://coastwatch.noaa.gov/thredds/catalog/gridMETOPAAVHRRFRACNRTL3UWW00/catalog.xml |
| ohcna (and the other ohc*/mld*/iso* na/np/sp daily layers without the 14 suffix: likely same) | 404 for 21 steps | (a) likely. OHC/NA/Daily year folders 2025 and 2026 list no .nc files. The "14" variants (ohcna14 etc.) do load, so they are the live replacement | https://coastwatch.noaa.gov/thredds/catalog/OHC/NA/Daily/2026/catalog.xml |
| acspoh08-ahil3-c, acspog17-abil3-c, metop-awindbas, metop-awindbds, metop-awindas, metop-awindds, scatsatwindbds, scatsatwindas, scatsatwindds | 404 | Already correct: status ended in config. Catalog confirms, e.g. metop-awindbas last file AS2021319 (2021-11) | https://coastwatch.noaa.gov/thredds/catalog/windsMETOPAASCATdayASWW00/catalog.xml |
| acsporan-dyl3-s, acsporan-dyl3-sfr, acsporan-anl3-s, acsporan-pnl3-s, acsporan-adl3-s, acsporan-pdl3-s | 404 for 14 daily 12:00 steps | (b) lag. Newest file 20261007120000 (68 days old) | https://coastwatch.noaa.gov/thredds/catalog/gridLEODYRANL3SWW00/2026/280/catalog.xml |
| acsponppviirscw, acsponppviirsl3-u | 404 for 14 to 21 steps | (b) lag. Newest in catalog is day 306 (2026-11-02), about 42 days old | https://coastwatch.noaa.gov/thredds/catalog/sst_acspo/nightVIIRSnppGlobalDailyWW00/catalog.xml |
| acspon20-viirscw (and acspon20-viirsl3-u if same family) | 404 for 21 steps | (b) likely, same family as above. Not checked layer by layer | https://coastwatch.noaa.gov/thredds/catalog/sst_acspo/nightVIIRSnppGlobalDailyWW00/catalog.xml |
| chl-sciviirs, k490-viirs-d, k-parviirs-d, nlw410-viirs-d, nlw443-viirs-d, nlw486-viirs-d, nlw551-viirs-d, nlw671-viirs-d, 638ag-viirs-d | 404 for 21 daily steps | (b) lag. Newest V2026310 (2026-11-06), about 38 days old. Weekly and monthly siblings load | https://coastwatch.noaa.gov/thredds/catalog/chloraNPPVIIRSSCIENCEGlobalDaily2WW00/catalog.xml |
| k490-viirs-p, k-parnpp-viirs | 404 for 21 daily steps | (b) lag, but check the file pattern. The newest catalog entries are *_edgemask_kd490/kdpar.nc (day 323), and the template may not match them | https://coastwatch.noaa.gov/thredds/catalog/kd490VIIRSnppGlobalDailyWW00/catalog.xml |
| chlnppanom-viirs, chlnppanomrat-viirs, chlnppanomsci-viirs, chlnppanomratsci-viirs | 404 for 21 daily steps | (b) likely, same family as chl-sciviirs. Not checked layer by layer | https://coastwatch.noaa.gov/thredds/catalog/chloraNPPVIIRSSCIENCEGlobalDaily2WW00/catalog.xml |
| chln21-viirs | 404 for 21 daily steps | Uncertain: (b) or (c). Year folders 2025 and 2026 exist, but no daily file name was found, so the template is unverified | https://coastwatch.noaa.gov/thredds/catalog/chloraVIIRSn21GlobalDailyWW00/catalog.xml |
| nlw410-viirs-w, nlw410-viirs-m | 404 for 9 weekly and 7 monthly steps | Uncertain: (b) or (c). Other nlw weekly and monthly siblings load, so this one needs a per-file check | https://coastwatch.noaa.gov/thredds/catalog/nLw410NPPVIIRSSCIENCEGlobalDaily2WW00/catalog.xml |
| mesi | 404 for 21 daily steps | (b) lag. Newest MESI_v1_multi_global_daily_s20261103 (41 days old) | https://coastwatch.noaa.gov/thredds/catalog/MunsterSLAEddyTrackingGlobalMESIWW00/catalog.xml |
| nceiblendwind, nceiblendwind6hrb, nceiblendwindb, nceiblendwind6hrb, nceiblendmthwindb | 404 for 21 daily steps | (b) lag. Newest NBSv02_wind_daily_20261029 (46 days old). The monthly product (202610) loads | https://coastwatch.noaa.gov/thredds/catalog/uvcompNCEIBlendedGlobalSCIDailyWW00/2026/catalog.xml |
| tchp | HTTP 400 for every step | (c) template. The builder adds `TIME=...` to a single-file product with no time axis. GetMap without TIME returns 200 PNG, with TIME returns 400 | https://cwcgom.aoml.noaa.gov/thredds/wms/TCHP/TCHP.nc?LAYERS=Tropical_Cyclone_Heat_Potential&STYLES=boxfill/alg&COLORSCALERANGE=0,200&WIDTH=512&HEIGHT=512&CRS=EPSG:3857&BBOX=-20037508.34,-20037508.34,20037508.34,20037508.34&SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&FORMAT=image/png (no TIME, 200). With TIME: 400 |
| seascapes8, seascapes-p8 | HTTP 400 for every step | (c) template. Same cause as tchp. Without TIME, GetMap of SEASCAPES.nc returns 200 PNG | https://cwcgom.aoml.noaa.gov/thredds/wms/SEASCAPE_8DAY/SEASCAPES.nc?LAYERS=CLASS&STYLES=boxfill/seascapes&COLORSCALERANGE=1,33&WIDTH=512&HEIGHT=512&CRS=EPSG:3857&BBOX=-20037508.34,-20037508.34,20037508.34,20037508.34&SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&FORMAT=image/png (no TIME, 200). With TIME: 400 |
| ncomeast | HTTP 500 on GetMap, 404 on the catalog | (d) server error at the NCEI thredds-coastal host | https://www.ncei.noaa.gov/thredds-coastal/wms/us_east/us_east_20201218_to_current/?service=WMS&request=GetCapabilities |
| cbofsvib00, wcofsavgnc, wcofsavgfc, wcofsavgsnc, wcofsavgsfc | HTTP 500 on GetMap | (d) server error at opendap.co-ops. Catalog is current to 2026-11, so lag may also apply | https://opendap.co-ops.nos.noaa.gov/thredds/catalog/NOAA/CBOFS/MODELS/2026/11/catalog.xml |

### Proposed config and code changes (not applied)

1. `ghrsst-blended-star`: set `status: "ended"` and point users to `ghrsst-blended-ospo`, which loads. The catalog newest file is 2016.
2. `murssteez-d`, `murssteez-o`, `murssteez-v`: set `status: "ended"` (last file 2022-08). Confirm the monthly and yearly products are also gone.
3. `gfstemp`, `gfsuwind`, `gfsvwind`, `gfsozone`: set `status: "ended"` (last catalog folder 2022-12). Also treat HTTP 500 as ended, not as a retryable error.
4. `chl300-olcilis`: set `status: "ended"` (last file 2025-02) if it is meant to stay in the test set. Otherwise remove it.
5. `acspomaavhrrl3-u` and the `ohc*` / `mld*` / `iso*` daily layers without the 14 suffix: confirm upstream, then set `status: "ended"`. The "14" variants are the live products.
6. Lagging families (`acsporan-*`, `acsponppviirs*`, the `*-viirs-d` science dailies, `mesi`, `nceiblendwind*`): the lag is 38 to 68 days, longer than the 21-step window. Either extend the window for these products (it would need a lag or a larger `candidates` window) or add a per-layer `latencyDays` field to config and have the smoke script honour it. Do not extend the global window: it would make the run take much longer.
7. `tchp`, `seascapes8`, `seascapes-p8`: fix in the code, not config. `getMapParams` in `src/map/sources/threddsParams.ts` adds `TIME` for time codes `N` and `T`, but these products have no time axis. Omit `TIME` when the dataset has no time dimension. This is a src change, so it is out of scope for this run and needs a separate branch.
8. `ncomeast`, `cbofsvib00`, `wcofsavgnc` and siblings: HTTP 500 from the hosts. Keep active, but mark as transient in the smoke report and retry in the next run.

### Summary of counts

- Checked: 161. OK: 82. Failed: 75 (of which 9 already `status: ended` in config). Skipped: 4 (`f` sector-scrape layers, need M9 snapshots).
- Classes among the 75 failures: (a) about 16 layers; (b) about 40 layers; (c) 3 layers; (d) about 12 layers; uncertain 4.
