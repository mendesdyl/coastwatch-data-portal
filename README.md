# CoastWatch Data Portal

An open-source, static map viewer for NOAA CoastWatch satellite ocean data: sea surface temperature, ocean colour, winds, altimetry, sea ice, satellite imagery and more. It is rebuilt with OpenLayers and has no backend. It is modelled on the NOAA CoastWatch Data Portal.

This is not an official NOAA product. It is not affiliated with or endorsed by NOAA.

**Live site: https://mendesdyl.github.io/coastwatch-data-portal/**

<!-- screenshot: add once the display is final -->

## Data and credits

- Satellite data is from NOAA CoastWatch / OceanWatch and the other providers credited on the map for each layer.
- When a NOAA server does not answer, some layers are drawn by NASA GIBS, the Copernicus Marine Service or another NOAA server instead; the app says which.
- Some layers are generated using E.U. Copernicus Marine Service Information.
- Basemaps are from Esri and NASA GIBS.
- Attribution for every layer is shown in the app. The terms and credits of each provider are in [`DATA-LICENSES.md`](DATA-LICENSES.md).

If a data service ever needs a key, the portal asks you for your own and keeps it in your browser only; you can change or remove it under Help. No service needs one today.

## Development

```sh
pnpm install
pnpm dev     # local dev server
pnpm build   # validate config, type-check, build to dist/
pnpm test    # unit tests
```

See `CLAUDE.md`, `PLAN.md` and `RESEARCH.md` for architecture, status and how the portal works, and `PARITY.md` for how this site differs from the original.

## Licence

The code is Apache-2.0: see `LICENSE` and `NOTICE`. Maps and data have their own terms: see [`DATA-LICENSES.md`](DATA-LICENSES.md).
