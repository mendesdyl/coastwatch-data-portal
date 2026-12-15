# Toolkit live check

Run 2026-12-15T04:13:10.887Z with an `Origin: https://example.github.io` header.

| What | Status | CORS | Type | Bytes |
| --- | --- | --- | --- | --- |
| tk-world-lakes: layer info | 200 | * | application/json | 16742 |
| tk-world-lakes: count | 200 | * | application/json | 183 |
| tk-nwm-lakes: layer info | 200 | https://example.github.io | application/json | 4769 |
| tk-nwm-lakes: one tile | 200 | https://example.github.io | image/png | 2149 |
| tk-usgs-gauges: layer info | 200 | https://example.github.io | application/json | 4653 |
| tk-usgs-gauges: one tile | 200 | https://example.github.io | image/png | 5246 |
| tk-coops-water-temp: layer info | 200 | https://example.github.io | application/json | 4939 |
| tk-coops-water-temp: one tile | 200 | https://example.github.io | image/png | 1311 |
| estuaries: link "Explore these data on ERDDAP" | 200 | none | text/html | 7889 |
| estuaries: link "EPA EnviroMapper ArcGIS services" | 200 | https://example.github.io | text/html | 3172 |
| estuaries: link "USGS National Map ArcGIS services" | 200 | * | text/html | 5617 |
| estuaries: series CSV (snapshot source) | 200 | none | text/csv | 1932554 |
| estuaries: locations CSV (snapshot source) | 200 | * | text/csv | 3943 |
| estuaries: extent of al-mob | 200 | * | application/json | 140938 |
| ponds: series CSV (snapshot source) | 200 | none | text/csv | 5083572 |
| ponds: locations CSV (snapshot source) | 200 | * | text/csv | 10713 |
| ponds: extent of BA-391 | 200 | * | application/json | 694 |
| gis: link "NOAA NWS Reference" | 200 | https://example.github.io | text/html | 2004 |
| gis: link "NOAA NCEI" | 200 | * | text/html | 4508 |
| gis: link "NOAA Response Imagery" | 200 | https://example.github.io | text/html | 6402 |
| gis: link "EPA EnviroMapper" | 200 | https://example.github.io | text/html | 3172 |
| gis: link "USGS National Map (hydro)" | 200 | * | text/html | 5617 |
| turtlewatch: link "NOAA TurtleWatch (PIFSC)" | 200 | https://ahi.pifsc.gov | text/html | 11380 |

23 of 23 answered 2xx.
