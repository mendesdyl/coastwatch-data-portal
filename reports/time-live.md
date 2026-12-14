# Time engine: live check

Run 2026-12-14T20:35:47.200Z by `node scripts/check-time-live.mjs`. For each time code, the most recent date whose file loads (WMS GetMap → PNG) using our engine's URL, and what the original portal's createFilename() builds for the same date.

| Code | Layer | Latest date found | Our path | Original portal |
|---|---|---|---|---|
| N | seascapes8 | — | `no date found in 12 steps` | n/a |
| S | seascapes-m | 2026-06-14 | `SEASCAPES.nc TIME=2026-06-15T12:00:00Z` | same URL |
| T | tchp | — | `no date found in 12 steps` | n/a |
| b | mesi | — | `no date found in 12 steps` | n/a |
| c | sla | 2026-12-13 | `2026/rads_global_nrt_sla_20261213_20261214_001.nc` | same URL |
| d | ghrsst-blended-ospo | 2026-12-13 | `2026/20261213000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc` | same URL |
| e | nrcs-sar | 2026-12-13 | `2026/SAR_composite_2026347T0000_2026347T2359_NP06_1km_nrcs.nc` | same URL |
| g | nceiblendmthwind | 2026-10-14 | `2026/NBSv02_wind_monthly_202610.nc` | same URL |
| h | acspoh09-ahil3-c | 2026-12-13 | `2026/347/20261213120000-STAR-L3C_GHRSST-SSTsubskin-AHI_H09-ACSPO_V2.90-v02.0-fv01.0.nc` | same URL |
| m | k490-viirs-m | 2026-10-14 | `V2026274_2026304_D31_WW00_kd490.nc` | same URL |
| m | chl-viirs-m | 2026-10-14 | `V2026274_2026304_F31_WW00_chlora.nc` | same URL |
| o | murssteez-o | — | `no date found in 12 steps` | n/a |
| p | acsponppviirscw | — | `no date found in 12 steps` | n/a |
| t | acsponrt-dyl3-s | 2026-12-13 | `2026/347/20261213120000-STAR-L3S_GHRSST-SSTsubskin-LEO_Daily-ACSPO_V2.81-v02.0-fv01.0.nc` | same URL |
| v | murssteez-v | 2021-06-15 | `JPLMUR_2021001_ANNUAL_L4ANALYSIS_SST_EC_1KM.nc` | same URL |
| w | k490-viirs-w | 2026-11-02 | `V2026302_2026308_D7_WW00_kd490.nc` | throws: Cannot read properties of undefined (reading 'indexOf') |
| w | chl-viirs-w | 2026-11-02 | `V2026302_2026308_F7_WW00_chlora.nc` | throws: Cannot read properties of undefined (reading 'indexOf') |
| x | chl-nppviirs | 2026-11-09 | `VRSVCW_B2026313_B2026319_F7_WW00_edgemask_chlora.nc` | same URL |
| x | chl-n20-viirs-x | 2026-11-30 | `2026/VR1VCW_C2026334_C2026340_F7_WW00_edgemask_chlora.nc` | same URL |
