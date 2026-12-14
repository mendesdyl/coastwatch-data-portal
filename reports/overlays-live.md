# Overlay and reference layers, live check

Generated 2026-12-14T23:02:44.569Z by `LIVE=1 node scripts/check-overlays-live.mjs`, requests sent with `Origin: https://example.github.io`.
KML rows walk back up to 7 days from today to the newest existing file. ArcGIS rows request `?f=json` (a 200 can still carry an error body: check the notes in config).

| Layer | Type | Config status | Result | CORS | Size | URL |
|---|---|---|---|---|---|---|
| xnoaa-eez | kml | active | OK | yes | 2285896 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/USMaritimeLimitsAndBoundariesKML.kmz |
| swath-l1nppviirs | kml | ended | OK (1 days back) | yes | 21 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/viirs/KML/20261213.kml |
| swath-l1n20viirs | kml | active | OK | yes | 606841 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/viirs/KML/20261214_N20.kml |
| swath-l1s3aolci | kml | active | OK | yes | 553396 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/S3/kml/20261214_S3F.kml |
| swath-l1s3bolci | kml | active | OK | yes | 587792 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/S3B/kml/20261214_S3BF.kml |
| swath-l2s1anrcs | kml | active | FAIL 404 | yes | 10528 B | https://star.nesdis.noaa.gov/data/pub0022/coastwatch/s1a/sar/nrcs/kml/20261214_S1A_nrcs.kml |
| swath-l2s1bnrcs | kml | active | FAIL 404 | yes | 10528 B | https://star.nesdis.noaa.gov/data/pub0022/coastwatch/s1b/sar/nrcs/kml/20261214_S1B_nrcs.kml |
| swath-l2s1anrcsx | kml | active | FAIL 404 | yes | 10531 B | https://star.nesdis.noaa.gov/data/pub0022/coastwatch/s1a/sar/nrcsx/kml/20261214_S1A_nrcsx.kml |
| swath-l2s1bnrcsx | kml | active | FAIL 404 | yes | 10531 B | https://star.nesdis.noaa.gov/data/pub0022/coastwatch/s1b/sar/nrcsx/kml/20261214_S1B_nrcsx.kml |
| swath-l1s2amsi | kml | active | OK (1 days back) | yes | 622719 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/S2/kml/20261213_S2.kml |
| swath-swot | kml | active | OK (2 days back) | yes | 84482 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_swot.kmz |
| swath-jason3 | kml | active | OK (2 days back) | yes | 116657 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_jason3.kmz |
| swath-s3asral | kml | active | OK (2 days back) | yes | 99271 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_sral.kmz |
| swath-s3bsral | kml | active | OK (2 days back) | yes | 96448 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_sralb.kmz |
| swath-saral | kml | active | OK (2 days back) | yes | 24898 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_saral.kmz |
| swath-cryosat | kml | active | OK (2 days back) | yes | 102266 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_cryosat2.kmz |
| swath-poseidon4 | kml | active | OK (2 days back) | yes | 118957 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_poseidon4.kmz |
| swath-sunmoon | kml | ended | FAIL 404 | yes | 10507 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/sunmoon/20261214_sunmoon.kml |
| swath-l1n21viirs | kml | active | OK (1 days back) | yes | 1245762 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/viirs/KML/20261213_N21.kml |
| swath-l1s3aslstr | kml | active | OK | yes | 297859 B | https://www.star.nesdis.noaa.gov/data/socd1/coastwatch/portal/S3/slstr/L2/kml/20261214_S3ASLSTR.kml |
| swath-l1s3aslstrd | kml | active | OK | yes | 339844 B | https://www.star.nesdis.noaa.gov/data/socd1/coastwatch/portal/S3/slstr/L2/kml/20261214_S3ASLSTR_descending.kml |
| swath-l1s3bslstr | kml | active | OK | yes | 264898 B | https://www.star.nesdis.noaa.gov/data/socd1/coastwatch/portal/S3B/slstr/L2/KML/20261214_S3BSLSTR.kml |
| swath-l1s3bslstrd | kml | active | OK | yes | 302871 B | https://www.star.nesdis.noaa.gov/data/socd1/coastwatch/portal/S3B/slstr/L2/KML/20261214_S3BSLSTR_descending.kml |
| swath-l2paceoci | kml | active | OK | yes | 67986 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/pace/20261214_PACE.kml |
| swath-eddy | kml | active | FAIL 404 | yes | 10558 B | https://www.star.nesdis.noaa.gov/data/pub0016/coastwatch/static/netcdf_test_cases/eddy/kml/20261214_eddy.kml |
| swath-l2s1cnrcs | kml | active | OK (1 days back) | yes | 354885 B | https://star.nesdis.noaa.gov/data/pub0022/coastwatch/s1c/sar/nrcs/kml/20261213_S1C_nrcs.kml |
| swath-l2s1dnrcs | kml | active | OK (1 days back) | yes | 382370 B | https://star.nesdis.noaa.gov/data/pub0022/coastwatch/s1d/sar/nrcs/kml/20261213_S1D_nrcs.kml |
| swath-poseidon4b | kml | active | OK (2 days back) | yes | 119130 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/altimetry/kml/20261212_poseidon4b.kmz |
| ref-graticules | arcgis-mapserver | active | OK | yes | 3801 B | https://gis.ngdc.noaa.gov/arcgis/rest/services/graticule/MapServer |
| ref-mpa | arcgis-featureserver | active | OK | yes | 13856 B | https://services2.arcgis.com/C8EMgrsFcRFL6LrL/ArcGIS/rest/services/MPAI_2020_WMS/FeatureServer/0 |
| ref-lme | kml | active | OK | yes | 2217234 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/LME_overlay.kmz |
| ref-contours | arcgis-mapserver | active | OK | yes | 4315 B | https://gis.ngdc.noaa.gov/arcgis/rest/services/wgs84/gebco_2019_contours/MapServer |
| ref-coastline | arcgis-mapserver | unavailable | OK | yes | 65 B | https://gis.ngdc.noaa.gov/arcgis/rest/services/reference/coastlines/MapServer |
| ref-countries | arcgis-mapserver | unavailable | OK | yes | 65 B | https://gis.ngdc.noaa.gov/arcgis/rest/services/reference/world_countries_overlay/MapServer |
| ref-currents | arcgis-featureserver | active | OK | yes | 9573 B | https://services1.arcgis.com/VAI453sU9tG9rSmh/ArcGIS/rest/services/WorldGeo_Physical_Climate_features/FeatureServer/11 |
| ref-mgrs | kml | active | OK | yes | 57188 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/S2/kml/S2_MGRS.kmz |
| ref-regions | kml | active | OK | yes | 87977 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/viirs/KML/VIIRS_regions2.kml |
| ref-olci-sectors | kml | active | OK | yes | 185825 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/OLCI_sectors.kml |
| ref-moby | kml | active | OK | yes | 760 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/moby.kml |
| ref-cruise-track | kml | active | OK | yes | 2893 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/Cruise_track.kmz |
| ref-cruise-stations | kml | active | OK | yes | 4681 B | https://www.star.nesdis.noaa.gov/socd/coastwatch/L2demo/Cruise_points.kmz |
| ref-ndbc | snapshot-vector | active | origin 200 | NO (snapshot needed) |  | https://www.ndbc.noaa.gov/kml/marineobs_as_kml.php?sort=owner |
| ref-goes-fire | snapshot-vector | active | origin 200 | NO (snapshot needed) |  | https://www.ospo.noaa.gov/data/spl/kmlfiles/fire/GOESWfire.kmz |
| ref-storms | snapshot-vector | active | origin 200 | yes (snapshot not strictly needed) |  | https://www.nhc.noaa.gov/gis/ |
