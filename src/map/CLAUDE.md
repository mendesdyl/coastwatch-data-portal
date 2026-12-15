# src/map: OpenLayers

- The view is EPSG:3857. `createMap` wires view ⇄ store (`moveend` → `setView`; store → `view.animate`).
- **Layer families are factories registered by `source.type`** in `registry.ts`. Add a family by writing
  `sources/<family>.ts` that calls `registerLayerFactory(type, factory)` and importing it from
  `sources/index.ts`. Never branch on a layer id.
- `layerSync.ts` owns create / update / reorder / dispose. Factories only build the OL layer and
  implement `update(inst, state)` for style and date changes. Opacity, visibility and z-index are
  applied by layerSync for every layer.
- A date-pinned instance (`inst.date`) ignores app date changes; resolve the effective date as
  `inst.date ?? state.date`.
- `crossOrigin`: use `isCorsHost(app, url)` from `core/config`. Never hard-code `"anonymous"` for
  NOAA hosts; non-CORS hosts (THREDDS, oceanwatch GOES tiles) break with it.
- Report loading through `ctx.status` (`busy` on start, clear or `info` when done, `error` on
  failure), keyed by `inst.uid`.
- OL's `Map` defaults interactions to `onFocusOnly`; we pass `defaultInteractions({ onFocusOnly: false })`
  so the first drag works. Keep it that way.
- **THREDDS legend text colour (verified live 2026-12-14).** ncWMS ignores `LEGEND_OPTIONS=fontColor:...`
  (the original portal's parameter): the PNG is byte-identical with or without it. The text colour is
  chosen by the server from the background: default (no `TRANSPARENT`) is an opaque black background
  with white text; `TRANSPARENT=true` is a transparent background with white text (invisible on a light
  surface); `BGCOLOR=0xFFFFFF` gives an opaque white background with black text (any light `BGCOLOR` flips
  the text to black). `legendUrlFor` therefore sends `BGCOLOR=0xFFFFFF` and drops `TRANSPARENT` and
  `LEGEND_OPTIONS`, and the image sits on `--cw-legend-img-bg` (white in both themes). Don't add
  `TRANSPARENT=true` back to legend URLs.
- Heavy parsers stay out of the entry bundle: `sources/vectorParse.ts` (KML/KMZ via fflate, GeoJSON) is loaded with `await import()` inside the loaders. `snapshot-vector` and `snapshot-points` availability reads `snapshots/index.json` once (cached by the client); it never sends HEAD requests.
