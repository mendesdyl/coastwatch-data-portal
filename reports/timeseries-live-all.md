# Time series sweep, every layer with a timeseries template

Run 2026-12-15T04:14:18.127Z. 70 layers with `data.timeseries`; 67 returned a PNG, 3 failed.

Request: the app's PNG builder (src/services/timeseries.ts), default window = 15 days ending at the layer's
latest date (public/snapshots/latest.json, else today minus 2 days). Point: NW Atlantic 38N, 70W unless the
layer has a `bounds` field. Two requests at a time, 60 s timeout; a timeout is retried once. Error bodies are the first 300 characters.

## Summary

| Cause | Layers | Ids |
| --- | --- | --- |
| 404 page (dataset or path gone) | 3 | chln21-viirs, geocurrent-u, geocurrent-v |

Passed: 67 of 70.

## Table

| Layer | File | Time code / step | Latest source | Window | Point | Attempts | HTTP | Content type | PNG | Cause | Error body (300 chars) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ghrsst-blended-ospo | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ghrsst-blended-star | gridded.json | d P1D | fallback (today-2) | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ghrsst-bld-dnospo | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ghrsst-bld-diurn-ospo | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| crwsst | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| crwsstanomaly | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| crwssthot-spot | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| crwsstdhw | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| acsponrt-dyl3-s | gridded.json | t P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| murssteez-d | gridded.json | d P1D | fallback (today-2) | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| murssteez-o | gridded.json | o P1M | fallback (today-2) | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| murssteez-v | gridded.json | v P1Y | fallback (today-2) | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| smos | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| smos3day | gridded.json | d P1D | snapshot | 2026-11-24 to 2026-12-09 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| chl-n20-viirs-p | gridded.json | p P1D | snapshot | 2026-11-25 to 2026-12-10 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| chl-n20-viirs-x | gridded.json | x P7D | snapshot | 2026-11-16 to 2026-12-01 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| chln21-viirs | gridded.json | p P1D | fallback (today-2) | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 404 | text/html | NO | 404 page (dataset or path gone) |  <!DOCTYPE html> <html lang="en" dir="ltr" class="h-100"> <meta http-equiv="content-type" content="text/html;charset=utf-8" /> <head> <meta charset="utf-8" /> <meta name="description" content="Sorry, but you&#039;ve gone too deep.. The page you have requested cannot be found. Here are your opt |
| chl-nppviirs | gridded.json | x P7D | snapshot | 2026-10-25 to 2026-11-09 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| chl-sciviirs | gridded.json | d P1D | snapshot | 2026-10-22 to 2026-11-06 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| chl-viirs-w | gridded.json | w P7D | snapshot | 2026-10-20 to 2026-11-04 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| chl-viirs-m | gridded.json | m P1M | snapshot | 2026-10-16 to 2026-10-31 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k490n20-viirs | gridded.json | p P1D | snapshot | 2026-11-25 to 2026-12-10 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k490-viirs-p | gridded.json | p P1D | snapshot | 2026-11-04 to 2026-11-19 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k490-viirs-d | gridded.json | d P1D | snapshot | 2026-10-22 to 2026-11-06 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k490-viirs-w | gridded.json | w P7D | snapshot | 2026-10-20 to 2026-11-04 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k490-viirs-m | gridded.json | m P1M | snapshot | 2026-10-16 to 2026-10-31 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k-parnpp-viirs | gridded.json | p P1D | snapshot | 2026-11-04 to 2026-11-19 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k-parviirs-d | gridded.json | d P1D | snapshot | 2026-10-22 to 2026-11-06 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k-parviirs-w | gridded.json | w P7D | snapshot | 2026-10-20 to 2026-11-04 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| k-parviirs-m | gridded.json | m P1M | snapshot | 2026-10-16 to 2026-10-31 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| nlw410-viirs-d | gridded.json | d P1D | snapshot | 2026-10-22 to 2026-11-06 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| nlw410-viirs-w | gridded.json | w P7D | fallback (today-2) | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| nlw410-viirs-m | gridded.json | m P1M | fallback (today-2) | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| chl300-olcilis | gridded.json | d P1D | snapshot | 2025-02-13 to 2025-02-28 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| cdom300-olcilis | gridded.json | d P1D | snapshot | 2025-02-13 to 2025-02-28 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| spm300-olcilis | gridded.json | d P1D | snapshot | 2025-02-13 to 2025-02-28 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| doc300-olcilis | gridded.json | d P1D | snapshot | 2025-02-13 to 2025-02-28 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| sla | gridded.json | c P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| geocurrent-u | gridded.json | c P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 404 | text/html | NO | 404 page (dataset or path gone) |  <!DOCTYPE html> <html lang="en" dir="ltr" class="h-100"> <meta http-equiv="content-type" content="text/html;charset=utf-8" /> <head> <meta charset="utf-8" /> <meta name="description" content="Sorry, but you&#039;ve gone too deep.. The page you have requested cannot be found. Here are your opt |
| geocurrent-v | gridded.json | c P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 404 | text/html | NO | 404 page (dataset or path gone) |  <!DOCTYPE html> <html lang="en" dir="ltr" class="h-100"> <meta http-equiv="content-type" content="text/html;charset=utf-8" /> <head> <meta charset="utf-8" /> <meta name="description" content="Sorry, but you&#039;ve gone too deep.. The page you have requested cannot be found. Here are your opt |
| mesi | gridded.json | b P1D | snapshot | 2026-10-19 to 2026-11-03 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| acyclonic-eddy | gridded.json | b P1D | snapshot | 2026-11-23 to 2026-12-08 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| cyclonic-eddy | gridded.json | b P1D | snapshot | 2026-11-23 to 2026-12-08 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| nrcs-sar | gridded.json | e P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ohcna14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| mldna14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso20na14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ohcnp14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| mldnp14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso20np14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ohcsp14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| mldsp14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso20sp14 | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ohcna | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| mldna | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso20na | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso26na | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ohcnp | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| mldnp | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso20np | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso26np | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| ohcsp | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| mldsp | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso20sp | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| iso26sp | gridded.json | d P1D | snapshot | 2024-01-03 to 2024-01-18 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| turtle-watch | gridded.json | d P1D | snapshot | 2026-11-28 to 2026-12-13 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| seascapes8 | gridded.json | N P8D | snapshot | 2026-06-11 to 2026-06-26 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| seascapes-p8 | gridded.json | N P8D | snapshot | 2026-06-11 to 2026-06-26 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| seascapes-m | gridded.json | S P1M | snapshot | 2026-05-31 to 2026-06-15 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |
| seascapesprob-m | gridded.json | S P1M | snapshot | 2026-05-31 to 2026-06-15 | NW Atlantic (38, -70) | 1 | 200 | image/png | yes |  |  |

## Request URLs

- ghrsst-blended-ospo: https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.png?analysed_sst%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ghrsst-blended-star: https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.png?analysed_sst%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ghrsst-bld-dnospo: https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDNDaily.png?analysed_sst%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ghrsst-bld-diurn-ospo: https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDLDaily.png?analysed_sst%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- crwsst: https://coastwatch.noaa.gov/erddap/griddap/noaacrwsstDaily.png?analysed_sst%5B(2026-11-28T12%3a00%3a00Z)%3a1%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- crwsstanomaly: https://coastwatch.noaa.gov/erddap/griddap/noaacrwsstanomalyDaily.png?sea_surface_temperature_anomaly%5B(2026-11-28T12%3a00%3a00Z)%3a1%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- crwssthot-spot: https://coastwatch.noaa.gov/erddap/griddap/noaacrwhotspotDaily.png?hotspot%5B(2026-11-28T12%3a00%3a00Z)%3a1%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- crwsstdhw: https://coastwatch.noaa.gov/erddap/griddap/noaacrwdhwDaily.png?degree_heating_week%5B(2026-11-28T12%3a00%3a00Z)%3a1%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- acsponrt-dyl3-s: https://coastwatch.noaa.gov//erddap/griddap/noaacwLEOACSPOSSTL3SnrtKDaily.png?sea_surface_temperature%5B(2026-11-28T12%3a00%3a00Z)%3a1%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- murssteez-d: https://coastwatch.noaa.gov/erddap/griddap/noaacwecnMURdaily.png?sst%5B(2026-11-28T09:00:00Z):1:(2026-12-13T09:00:00Z)%5D%5B(0.0):1:(0.0)%5D%5B(38):1:(38)%5D%5B(-70):1:(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- murssteez-o: https://coastwatch.noaa.gov/erddap/griddap/noaacwecnMURmonthly.png?sst%5B(2026-11-28T09:00:00Z):1:(2026-12-13T09:00:00Z)%5D%5B(0.0):1:(0.0)%5D%5B(38):1:(38)%5D%5B(-70):1:(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- murssteez-v: https://coastwatch.noaa.gov/erddap/griddap/noaacwecnMURannual.png?sst%5B(2026-11-28T09:00:00Z):1:(2026-12-13T09:00:00Z)%5D%5B(0.0):1:(0.0)%5D%5B(38):1:(38)%5D%5B(-70):1:(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- smos: https://coastwatch.noaa.gov/erddap/griddap/noaacwSMOSsssDaily.png?sss%5B(2026-11-28T12%3a00%3a00Z)%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- smos3day: https://coastwatch.noaa.gov/erddap/griddap/noaacwSMOSsss3day.png?sss%5B(2026-11-24T12%3a00%3a00Z)%3a(2026-12-09T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chl-n20-viirs-p: https://coastwatch.noaa.gov/erddap/griddap/noaacwN20VIIRSchlaDaily.png?chlor_a%5B(2026-11-25T12%3a00%3a00Z)%3a(2026-12-10T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chl-n20-viirs-x: https://coastwatch.noaa.gov/erddap/griddap/noaacwN20VIIRSchlaWeekly.png?chlor_a%5B(2026-11-16T12%3a00%3a00Z)%3a(2026-12-01T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chln21-viirs: https://coastwatch.noaa.gov/erddap/griddap/noaacwN21VIIRSchlaDaily.png?chlor_a%5B(2026-11-28T12%3a00%3a00Z)%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chl-nppviirs: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSchlaWeekly.png?chlor_a%5B(2026-10-25T12%3a00%3a00Z)%3a(2026-11-09T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chl-sciviirs: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQchlaDaily.png?chlor_a%5B(2026-10-22T12%3a00%3a00Z)%3a(2026-11-06T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chl-viirs-w: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQchlaWeekly.png?chlor_a%5B(2026-10-20T12%3a00%3a00Z)%3a(2026-11-04T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chl-viirs-m: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQchlaMonthly.png?chlor_a%5B(2026-10-16T12%3a00%3a00Z)%3a(2026-10-31T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k490n20-viirs: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPN20VIIRSkd490Daily.png?kd_490%5B(2026-11-25T12%3a00%3a00Z)%3a(2026-12-10T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k490-viirs-p: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSkd490Daily.png?kd_490%5B(2026-11-04T12%3a00%3a00Z)%3a(2026-11-19T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k490-viirs-d: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQkd490Daily.png?kd_490%5B(2026-10-22T12%3a00%3a00Z)%3a(2026-11-06T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k490-viirs-w: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQkd490Weekly.png?kd_490%5B(2026-10-20T12%3a00%3a00Z)%3a(2026-11-04T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k490-viirs-m: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQkd490Monthly.png?kd_490%5B(2026-10-16T12%3a00%3a00Z)%3a(2026-10-31T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k-parnpp-viirs: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSkdparDaily.png?kd_par%5B(2026-11-04T12%3a00%3a00Z)%3a(2026-11-19T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k-parviirs-d: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQkdparDaily.png?kd_par%5B(2026-10-22T12%3a00%3a00Z)%3a(2026-11-06T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k-parviirs-w: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQkdparWeekly.png?kd_par%5B(2026-10-20T12%3a00%3a00Z)%3a(2026-11-04T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- k-parviirs-m: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQkdparMonthly.png?kd_par%5B(2026-10-16T12%3a00%3a00Z)%3a(2026-10-31T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- nlw410-viirs-d: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQnLw410Daily.png?nLw_410%5B(2026-10-22T12%3a00%3a00Z)%3a(2026-11-06T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- nlw410-viirs-w: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQnLw410Weekly.png?nLw_410%5B(2026-11-28T12%3a00%3a00Z)%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- nlw410-viirs-m: https://coastwatch.noaa.gov/erddap/griddap/noaacwNPPVIIRSSQnLw410Monthly.png?nLw_410%5B(2026-11-28T12%3a00%3a00Z)%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(0)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- chl300-olcilis: https://coastwatch.noaa.gov/erddap/griddap/noaacwappsS3ABcolorLISDaily.png?chlor_a%5B(2025-02-13T12%3a00%3a00Z)%3a1%3a(2025-02-28T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- cdom300-olcilis: https://coastwatch.noaa.gov/erddap/griddap/noaacwappsS3ABcolorLISDaily.png?cdom%5B(2025-02-13T12%3a00%3a00Z)%3a1%3a(2025-02-28T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- spm300-olcilis: https://coastwatch.noaa.gov/erddap/griddap/noaacwappsS3ABcolorLISDaily.png?cdom%5B(2025-02-13T12%3a00%3a00Z)%3a1%3a(2025-02-28T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- doc300-olcilis: https://coastwatch.noaa.gov/erddap/griddap/noaacwappsS3ABcolorLISDaily.png?cdom%5B(2025-02-13T12%3a00%3a00Z)%3a1%3a(2025-02-28T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- sla: https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsshDaily.png?sla%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- geocurrent-u: https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDSQsshDaily.png?u_current%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- geocurrent-v: https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDSQsshDaily.png?v_current%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- mesi: https://coastwatch.noaa.gov/erddap/griddap/noaacweddymesiplusdaily.png?mesi%5B(2026-10-19T12:00:00Z):(2026-11-03T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- acyclonic-eddy: https://coastwatch.noaa.gov/erddap/griddap/noaacweddymunsterdaily.png?Label_anti%5B(2026-11-23T12:00:00Z):(2026-12-08T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- cyclonic-eddy: https://coastwatch.noaa.gov/erddap/griddap/noaacweddymunsterdaily.png?Label_cyclo%5B(2026-11-23T12:00:00Z):(2026-12-08T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- nrcs-sar: https://coastwatch.noaa.gov/erddap/griddap/noaacwSARnrcsnpoleDaily.png?NRCS%5B(2026-11-28T12:00:00Z):(2026-12-13T12:00:00Z)%5D%5B(38)%5D%5B(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ohcna14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14na.png?ohc%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- mldna14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14na.png?omld%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso20na14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14na.png?iso20C%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ohcnp14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14np.png?ohc%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- mldnp14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14np.png?omld%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso20np14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14np.png?iso20C%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ohcsp14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14sp.png?ohc%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- mldsp14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14sp.png?omld%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso20sp14: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHC14sp.png?iso20C%5B(2026-11-28T00%3a00%3a00Z)%3a1%3a(2026-12-13T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ohcna: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCna.png?ohc%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- mldna: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCna.png?omld%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso20na: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCna.png?iso20C%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso26na: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCna.png?iso26C%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ohcnp: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCnp.png?ohc%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- mldnp: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCnp.png?omld%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso20np: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCnp.png?iso20C%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso26np: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCnp.png?iso26C%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- ohcsp: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCsp.png?ohc%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- mldsp: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCsp.png?omld%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso20sp: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCsp.png?iso20C%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- iso26sp: https://coastwatch.noaa.gov/erddap/griddap/noaacwOHCsp.png?iso26C%5B(2024-01-03T00%3a00%3a00Z)%3a1%3a(2024-01-18T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- turtle-watch: https://coastwatch.noaa.gov/erddap/griddap/noaacrwsstDaily.png?analysed_sst%5B(2026-11-28T12%3a00%3a00Z)%3a1%3a(2026-12-13T12%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- seascapes8: https://cwcgom.aoml.noaa.gov/erddap/griddap/noaa_aoml_seascapes_8day.png?CLASS%5B(2026-06-11T00%3a00%3a00Z)%3a1%3a(2026-06-26T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- seascapes-p8: https://cwcgom.aoml.noaa.gov/erddap/griddap/noaa_aoml_seascapes_8day.png?P%5B(2026-06-11T00%3a00%3a00Z)%3a1%3a(2026-06-26T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- seascapes-m: https://cwcgom.aoml.noaa.gov/erddap/griddap/noaa_aoml_4729_9ee6_ab54.png?CLASS%5B(2026-05-31T00%3a00%3a00Z)%3a1%3a(2026-06-15T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
- seascapesprob-m: https://cwcgom.aoml.noaa.gov/erddap/griddap/noaa_aoml_4729_9ee6_ab54.png?P%5B(2026-05-31T00%3a00%3a00Z)%3a1%3a(2026-06-15T00%3a00%3a00Z)%5D%5B(38)%3a1%3a(38)%5D%5B(-70)%3a1%3a(-70)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420
