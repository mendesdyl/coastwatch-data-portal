# Imagery live check

Run 2026-12-14T22:56:29.918Z. One tile near (-75, 35) per layer at the newest slot that answers; 404 on a tile is normal (sparse grid), so a layer with no 200 may only mean that tile is empty.

| Layer | HTTP | Content type | Bytes | CORS header | Slot | URL |
|---|---|---|---|---|---|---|
| tc-snpp | 404 | text/html; charset=UTF-8 | 10542 | * | 2026-12-10 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/VIIRS/truecolor/2026/20261210/3/2_4.png |
| tc-n20 | 200 | image/png | 569494 | * | 2026-12-11 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/VIIRSJ1/truecolor/2026/20261211/3/2_4.png |
| tc-n21 | 200 | image/png | 86787 | * | 2026-12-12 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/VIIRSJ2/truecolor/2026/20261212/3/2_4.png |
| tc-s3a-olci | 200 | image/png | 295693 | * | 2026-12-11 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/OLCI/truecolor/2026/20261211/3/2_4.png |
| tc-s3b-olci | 200 | image/png | 377980 | * | 2026-12-11 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/OLCIB/truecolor/2026/20261211/3/2_4.png |
| tc-gcom-sgli | 200 | image/png | 364240 | * | 2026-12-11 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/SGLI_GC1/truecolor/2026/20261211/3/2_4.png |
| fc-snpp-veggie | 404 | text/html; charset=UTF-8 | 10558 | * | 2026-12-10 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/VIIRS/falsecolor_veggie/2026/20261210/3/2_4.png |
| landmask | 200 | image/png | 159566 | * | 2026-01-01 | https://www.star.nesdis.noaa.gov/socd/mecb/color/ocview/landmask/LonLat/v4/3/2_4.png |
| tc-goes19 | 200 | image/png | 116332 | none | 2026-12-14 22:10 | https://oceanwatch.aoml.noaa.gov/GOES19_TRUECOLOR/20263482210/4/4/5.png |
| tc-goes18 | 200 | image/png | 104507 | none | 2026-12-14 22:10 | https://oceanwatch.aoml.noaa.gov/GOES18_TRUECOLOR/20263482210/4/4/5.png |
| xsnpp-viirs | 200 | image/png | 207 | https://example.github.io | 2026-12-12 | https://gis.nnvl.noaa.gov/arcgis/rest/services/TRUE/TRUE_daily/ImageServer/exportImage?f=image&bbox=-180%2C-90%2C180%2C90&bboxSR=4326&imageSR=4326&size=256%2C128&time=1797033600000 |
