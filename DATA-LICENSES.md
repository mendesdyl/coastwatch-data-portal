# Data licences and credits

The code of this portal is licensed under Apache-2.0 (see `LICENSE`). That licence does **not** cover the
maps and data the portal shows: they belong to their providers and come with the terms below.

The portal keeps no copy of the Copernicus or NASA maps: your browser asks each provider for them directly. It
does keep small copies of some NOAA files (buoys, storms, fire points; see `public/snapshots/README.md`). The credit for
every layer on the map is shown on the map's "Source" line and in the layer description, which also names
the service in use ("Displayed via").

## Copernicus Marine Service

Used as a stand-in when NOAA's own server does not answer for a layer, mainly sea level, currents and winds.

- **Licence:** [Licence to use the Copernicus Marine Service products](https://marine.copernicus.eu/user-corner/service-commitments-and-licence)
  (annex to the Service Level Agreement), between the user and Mercator Ocean. Accepted by the project
  owner on 2026-12-24.
- **What it allows (section 2.2):** free, worldwide use; making and sharing adapted products for any
  purpose; passing on the original products in any medium.
- **What it asks (sections 2.3 to 2.6):** a clearly visible credit naming the Copernicus Marine Service and
  the DOI of each product, in the wording below; and records of which products are used (the table below),
  a duty that carries over to any further licence we grant.
- **No warranty (section 4).** All rights in the products belong to the European Union (section 3.1).

Where the portal recolours the maps in a layer's own palette, the credit reads:

> Generated using E.U. Copernicus Marine Service Information; https://doi.org/…

Where it shows the service's own picture unchanged (arrows for winds and currents), the credit reads:

> E.U. Copernicus Marine Service Information; https://doi.org/…

### Copernicus Marine products the portal can show

| Product                                                                                                                                    | Title                                                                                                                                     | DOI                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| [GLOBAL_ANALYSISFORECAST_PHY_001_024](https://data.marine.copernicus.eu/product/GLOBAL_ANALYSISFORECAST_PHY_001_024/description)           | Global Ocean Physics Analysis and Forecast                                                                                                | [10.48670/moi-00016](https://doi.org/10.48670/moi-00016) |
| [GLOBAL_MULTIYEAR_PHY_001_030](https://data.marine.copernicus.eu/product/GLOBAL_MULTIYEAR_PHY_001_030/description)                         | Global Ocean Physics Reanalysis                                                                                                           | [10.48670/moi-00021](https://doi.org/10.48670/moi-00021) |
| [MULTIOBS_GLO_PHY_S_SURFACE_MYNRT_015_013](https://data.marine.copernicus.eu/product/MULTIOBS_GLO_PHY_S_SURFACE_MYNRT_015_013/description) | Multi Observation Global Ocean Sea Surface Salinity and Sea Surface Density                                                               | [10.48670/moi-00051](https://doi.org/10.48670/moi-00051) |
| [OCEANCOLOUR_GLO_BGC_L3_MY_009_103](https://data.marine.copernicus.eu/product/OCEANCOLOUR_GLO_BGC_L3_MY_009_103/description)               | Global Ocean Colour (Copernicus-GlobColour), Bio-Geo-Chemical, L3 (daily) from Satellite Observations (1997-ongoing)                      | [10.48670/moi-00280](https://doi.org/10.48670/moi-00280) |
| [OCEANCOLOUR_GLO_BGC_L3_NRT_009_101](https://data.marine.copernicus.eu/product/OCEANCOLOUR_GLO_BGC_L3_NRT_009_101/description)             | Global Ocean Colour (Copernicus-GlobColour), Bio-Geo-Chemical, L3 (daily) from Satellite Observations (Near Real Time)                    | [10.48670/moi-00278](https://doi.org/10.48670/moi-00278) |
| [OCEANCOLOUR_GLO_BGC_L4_MY_009_104](https://data.marine.copernicus.eu/product/OCEANCOLOUR_GLO_BGC_L4_MY_009_104/description)               | Global Ocean Colour (Copernicus-GlobColour), Bio-Geo-Chemical, L4 (monthly and interpolated) from Satellite Observations (1997-ongoing)   | [10.48670/moi-00281](https://doi.org/10.48670/moi-00281) |
| [OCEANCOLOUR_GLO_BGC_L4_NRT_009_102](https://data.marine.copernicus.eu/product/OCEANCOLOUR_GLO_BGC_L4_NRT_009_102/description)             | Global Ocean Colour (Copernicus-GlobColour), Bio-Geo-Chemical, L4 (monthly and interpolated) from Satellite Observations (Near Real Time) | [10.48670/moi-00279](https://doi.org/10.48670/moi-00279) |
| [SEALEVEL_GLO_PHY_L4_MY_008_047](https://data.marine.copernicus.eu/product/SEALEVEL_GLO_PHY_L4_MY_008_047/description)                     | Global Ocean Gridded L4 Sea Surface Heights and Derived Variables Reprocessed (1993-ongoing)                                              | [10.48670/moi-00148](https://doi.org/10.48670/moi-00148) |
| [SEALEVEL_GLO_PHY_L4_NRT_008_046](https://data.marine.copernicus.eu/product/SEALEVEL_GLO_PHY_L4_NRT_008_046/description)                   | Global Ocean Gridded L4 Sea Surface Heights and Derived Variables NRT                                                                     | [10.48670/moi-00149](https://doi.org/10.48670/moi-00149) |
| [SST_GLO_SST_L4_NRT_OBSERVATIONS_010_001](https://data.marine.copernicus.eu/product/SST_GLO_SST_L4_NRT_OBSERVATIONS_010_001/description)   | Global Ocean OSTIA Sea Surface Temperature and Sea Ice Analysis                                                                           | [10.48670/moi-00165](https://doi.org/10.48670/moi-00165) |
| [SST_GLO_SST_L4_REP_OBSERVATIONS_010_011](https://data.marine.copernicus.eu/product/SST_GLO_SST_L4_REP_OBSERVATIONS_010_011/description)   | Global Ocean OSTIA Sea Surface Temperature and Sea Ice Reprocessed                                                                        | [10.48670/moi-00168](https://doi.org/10.48670/moi-00168) |
| [WIND_GLO_PHY_CLIMATE_L4_MY_012_003](https://data.marine.copernicus.eu/product/WIND_GLO_PHY_CLIMATE_L4_MY_012_003/description)             | Global Ocean Monthly Mean Sea Surface Wind and Stress from Scatterometer and Model                                                        | [10.48670/moi-00181](https://doi.org/10.48670/moi-00181) |
| [WIND_GLO_PHY_L3_MY_012_005](https://data.marine.copernicus.eu/product/WIND_GLO_PHY_L3_MY_012_005/description)                             | Global Ocean Daily Gridded Reprocessed L3 Sea Surface Winds from Scatterometer                                                            | [10.48670/moi-00183](https://doi.org/10.48670/moi-00183) |
| [WIND_GLO_PHY_L3_NRT_012_002](https://data.marine.copernicus.eu/product/WIND_GLO_PHY_L3_NRT_012_002/description)                           | Global Ocean Daily Gridded Sea Surface Winds from Scatterometer                                                                           | [10.48670/moi-00182](https://doi.org/10.48670/moi-00182) |
| [WIND_GLO_PHY_L4_MY_012_006](https://data.marine.copernicus.eu/product/WIND_GLO_PHY_L4_MY_012_006/description)                             | Global Ocean Hourly Reprocessed Sea Surface Wind and Stress from Scatterometer and Model                                                  | [10.48670/moi-00185](https://doi.org/10.48670/moi-00185) |
| [WIND_GLO_PHY_L4_NRT_012_004](https://data.marine.copernicus.eu/product/WIND_GLO_PHY_L4_NRT_012_004/description)                           | Global Ocean Hourly Sea Surface Wind and Stress from Scatterometer and Model                                                              | [10.48670/moi-00305](https://doi.org/10.48670/moi-00305) |

**If you run your own copy of this portal**, you become the user under that licence. Keep the credits, or
remove the `copernicus-marine` entries from `scripts/config-fallbacks.json` and run `pnpm gen:config`.

## NASA GIBS and Worldview

Terms: [data use guidance](https://nasa-gibs.github.io/gibs-api-docs/). NASA shares its data openly and asks
for this acknowledgement:

> We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS),
> part of NASA's Earth Science Data and Information System (ESDIS).

Where the portal recolours GIBS maps in a layer's own palette, the values are read back from NASA's published
colour scale and are approximate.

## NOAA

Layers from NOAA CoastWatch, OceanWatch, AOML, NESDIS STAR, the National Weather Service and other NOAA
offices are credited to the office named on the layer. Some datasets carry their own terms, which are shown
on the dataset's page.

- **NOAA Coral Reef Watch** (through the PacIOOS ERDDAP of the University of Hawaiʻi, dataset `dhw_5km`): credit
  "NOAA Coral Reef Watch". Its data for 1985 to 2002 include UK Met Office data (OSTIA) with
  [stricter terms](https://pae-paha.pacioos.hawaii.edu/erddap/info/dhw_5km/index.html): academic research only,
  with an application form. The portal does not use this service for dates before 2003.

- **GOES-18 temperature** (CoastWatch West Coast Node ERDDAP, dataset `goes_west`): free and open under the GHRSST
  protocol; the credit line is the wording the dataset asks for.
- **Long Island Sound colour** (PolarWatch ERDDAP), **eddies and MESI** (CoastWatch ERDDAP): made with Copernicus
  Sentinel data, and the last two with AVISO+ products. The credit says so, as the datasets ask.

## NSF Unidata (UCAR)

Used as a stand-in for the four GFS layers, whose own NOAA NCEI server answers every map request with an error. The forecasts are
NOAA's; NSF Unidata passes them on.

- **Terms:** [UCAR data repositories](https://www.ucar.edu/terms-of-use/data) (read 2026-12-24): Creative Commons Attribution 4.0
  where there is copyright, otherwise any lawful purpose. No warranty.
- **Credit:** "NOAA NCEP GFS via NSF Unidata THREDDS". Unidata also welcomes an
  [acknowledgement](https://www.unidata.ucar.edu/about/acknowledge-nsf-unidata).

## Basemaps

Esri and NASA GIBS, credited on the map's "Source" line.

## Adding a provider

1. Read its terms before adding it to `public/config/services.json`. If using it means accepting a licence,
   the project owner decides.
2. Set `attribution` (the exact wording it asks for) and `licenseUrl` in `services.json`, or `attribution`
   on the single layer or fallback.
3. Add a section here: licence link, what it allows, what it asks for, and the date it was accepted.

Nothing here is legal advice; the providers' own pages are what counts.
