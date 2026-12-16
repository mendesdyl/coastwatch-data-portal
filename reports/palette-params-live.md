# Palette parameters: live probe

Run 2026-12-15T20:23:20.353Z by `LIVE=1 node scripts/probe-palette-params.mjs`. Requests made: 56 in two runs (31 + 25; the second run, `ONLY=cwcgom.aoml.noaa.gov,opendap.co-ops.nos.noaa.gov,www.ncei.noaa.gov`, followed a script fix that retries a 400 without TIME) (sequential, 600 ms apart). GetMap tiles are 256x256 of the whole world in EPSG:3857 using `getMapParams` and `legendUrlFor` from `src/map/sources/threddsParams.ts`, with a narrow COLORSCALERANGE (the 45% to 55% slice of the layer's configured range) so most pixels are out of range. "Changed" means the sha256 of the body differs from the default request. "Visible" is the share of non-transparent pixels.

## coastwatch.noaa.gov

Layer `ghrsst-blended-ospo`, date 2026-12-14, range 288.55,292.45.

- baseline ghrsst-blended-ospo 2026-12-15: 404  <!DOCTYPE html> <html lang="en" dir="ltr" class="h-100"> <meta http-equiv="content-type" content="text/html;charset=u
- baseline ghrsst-blended-ospo 2026-12-14: image

Legend URL: `https://coastwatch.noaa.gov/thredds/wms/staticNetCDF_Test_Cases/colorbar_files/Blended_sst.nc?REQUEST=GetLegendGraphic&LAYER=sst_analysis&BGCOLOR=0xFFFFFF&COLORSCALERANGE=288.55%2C292.45&PALETTE=Rainbow&STYLES=boxfill%2FRainbow&NUMCOLORBANDS=215`

| param | value | tile changed? | tile response | legend changed? | legend response |
|---|---|---|---|---|---|
| (default) |  | (baseline) | 200 image/png, 6460 B, #0e4ddf0dd9e0, visible 59.5% | (baseline) | 200 image/png, 2430 B, #fd72f358a20e, visible 100.0% |
| BELOWMINCOLOR | extend | yes | 200 image/png, 6460 B, #5f425082f005, visible 59.5% | no | 200 image/png, 2430 B, #fd72f358a20e, visible 100.0% |
| BELOWMINCOLOR | transparent | yes | 200 image/png, 6421 B, #e488bbb3c085, visible 18.0% | no | 200 image/png, 2430 B, #fd72f358a20e, visible 100.0% |
| BELOWMINCOLOR | 0xFF00FF | yes | 200 image/png, 6460 B, #a85216c0b488, visible 59.5% | no | 200 image/png, 2430 B, #fd72f358a20e, visible 100.0% |
| ABOVEMAXCOLOR | extend | yes | 200 image/png, 6460 B, #1848326820a2, visible 59.5% | no | 200 image/png, 2430 B, #fd72f358a20e, visible 100.0% |
| ABOVEMAXCOLOR | transparent | yes | 200 image/png, 6512 B, #63424b969f43, visible 44.4% | no | 200 image/png, 2430 B, #fd72f358a20e, visible 100.0% |
| ABOVEMAXCOLOR | 0xFF00FF | yes | 200 image/png, 6460 B, #4fe592dc96fd, visible 59.5% | no | 200 image/png, 2430 B, #fd72f358a20e, visible 100.0% |
| BELOW+ABOVE | 0x000000 | no | 200 image/png, 6460 B, #0e4ddf0dd9e0, visible 59.5% | n/a | n/a |
| NUMCOLORBANDS | 10 | yes | 200 image/png, 4707 B, #b24e5b8c6894, visible 59.5% | yes | 200 image/png, 1615 B, #01a564c28918, visible 100.0% |

## cwcgom.aoml.noaa.gov

Layer `tchp`, date 2026-11-15, range 90,110.

- baseline tchp 2026-11-15: 400 <?xml version="1.0" encoding="UTF-8"?><ServiceExceptionReport version="1.3.0" xmlns="http://www
- retry without TIME (TIME 2026-11-15T12:00:00Z rejected): image

Legend URL: `https://cwcgom.aoml.noaa.gov/thredds/wms/TCHP/TCHP.nc?REQUEST=GetLegendGraphic&LAYER=Tropical_Cyclone_Heat_Potential&PALETTE=alg&BGCOLOR=0xFFFFFF&COLORSCALERANGE=90%2C110&STYLES=boxfill%2Falg&NUMCOLORBANDS=215`

| param | value | tile changed? | tile response | legend changed? | legend response |
|---|---|---|---|---|---|
| (default) |  | (baseline) | 200 image/png, 5450 B, #923f23e14b2c, visible 59.3% | (baseline) | 200 image/png, 2088 B, #1e5d67b3c4d5, visible 100.0% |
| BELOWMINCOLOR | extend | yes | 200 image/png, 5450 B, #a735c32867a7, visible 59.3% | no | 200 image/png, 2088 B, #1e5d67b3c4d5, visible 100.0% |
| BELOWMINCOLOR | transparent | yes | 200 image/png, 5410 B, #0efcdfb11826, visible 2.1% | no | 200 image/png, 2088 B, #1e5d67b3c4d5, visible 100.0% |
| BELOWMINCOLOR | 0xFF00FF | yes | 200 image/png, 5450 B, #c7f60a2cd701, visible 59.3% | no | 200 image/png, 2088 B, #1e5d67b3c4d5, visible 100.0% |
| ABOVEMAXCOLOR | extend | yes | 200 image/png, 5450 B, #ceb597a72659, visible 59.3% | no | 200 image/png, 2088 B, #1e5d67b3c4d5, visible 100.0% |
| ABOVEMAXCOLOR | transparent | yes | 200 image/png, 5549 B, #1d1807a5e019, visible 58.3% | no | 200 image/png, 2088 B, #1e5d67b3c4d5, visible 100.0% |
| ABOVEMAXCOLOR | 0xFF00FF | yes | 200 image/png, 5450 B, #68ad32c41696, visible 59.3% | no | 200 image/png, 2088 B, #1e5d67b3c4d5, visible 100.0% |
| BELOW+ABOVE | 0x000000 | no | 200 image/png, 5450 B, #923f23e14b2c, visible 59.3% | n/a | n/a |
| NUMCOLORBANDS | 10 | yes | 200 image/png, 4312 B, #b768bce11bb4, visible 59.3% | yes | 200 image/png, 1282 B, #f24b6f3774aa, visible 100.0% |

## opendap.co-ops.nos.noaa.gov

- baseline cbofsvib00 2026-12-15: 500 <!doctype html><html lang="en"><head><title>HTTP Status 500 – Internal Server Error</title><style type="text/css">body
- baseline wcofsavgnc 2026-12-15: 500 <!doctype html><html lang="en"><head><title>HTTP Status 500 – Internal Server Error</title><style type="text/css">body
- no working baseline tile; param tests skipped for this host

## www.ncei.noaa.gov

- baseline ncomeast 2026-12-15: 500 <!doctype html><html lang="en"><head><title>HTTP Status 500 – Internal Server Error</title><style type="text/css">body
- no working baseline tile; param tests skipped for this host

## CORS (request sent with `Origin: https://example.org`)

| request | host | status | content-type | Access-Control-Allow-Origin | Vary |
|---|---|---|---|---|---|
| THREDDS GetMap tile | coastwatch.noaa.gov | 200 | image/png | (none) |  |
| THREDDS GetLegendGraphic | coastwatch.noaa.gov | 200 | image/png | (none) |  |
| THREDDS GetFeatureInfo | coastwatch.noaa.gov | 200 | application/xml | (none) |  |
| ERDDAP griddap .json | coastwatch.noaa.gov | 200 | application/json | (none) |  |
| THREDDS GetMap tile | cwcgom.aoml.noaa.gov | 200 | image/png | (none) |  |
| THREDDS GetLegendGraphic | cwcgom.aoml.noaa.gov | 200 | image/png | (none) |  |
| THREDDS GetFeatureInfo | cwcgom.aoml.noaa.gov | 200 | application/xml | (none) |  |

## Conclusion

- `BELOWMINCOLOR` and `ABOVEMAXCOLOR` are honoured on GetMap tiles by `coastwatch.noaa.gov` and `cwcgom.aoml.noaa.gov`: `extend` (clamp to the palette end colour), `transparent` (pixels dropped; visible share falls) and a hex colour (`0xFF00FF`) all change the tile.
- The default on both is opaque black for both sides: a request with both set to `0x000000` is byte-identical to the default tile. So "default" in the UI means black, and `extend` and `transparent` are the two useful alternatives. A hex colour works but is not planned for the UI.
- `GetLegendGraphic` ignores both params (legend bytes identical) on both hosts, so the legend never needs them.
- `NUMCOLORBANDS` changes both the tile and the legend on both hosts (it is already sent from the layer config; not made editable).
- `opendap.co-ops.nos.noaa.gov` and `www.ncei.noaa.gov` returned HTTP 500 for every GetMap at probe time (same as the gridded smoke report), so nothing could be verified there; treat the params as unverified and keep the control off for them until a re-run passes.
- CORS: still no `Access-Control-Allow-Origin` on tile, legend, GetFeatureInfo or ERDDAP griddap (coastwatch.noaa.gov, cwcgom.aoml.noaa.gov). Nothing changes for the value marker.
- Note: `tchp` (code T, single file) answers 400 when the app sends TIME for a date off its time axis; unrelated to this milestone.
