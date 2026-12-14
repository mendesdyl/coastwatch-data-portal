# public/config: the app's data

Everything the app shows is defined here; `src/` has no layer ids.

- `app.json`: view, basemaps, featured layers, relay URL (`null` = off), host CORS table, layer
  files to load, modules on/off.
- `layertree.json`: drawer groups → ordered layer ids.
- `palettes.json`: palette ids, labels and swatch colours.
- `layers/*.json`: `{ "layers": [LayerConfig, ...] }`. Shapes are in `src/core/types.ts` and
  `schemas/`. `gridded.json` and `swaths.json` are **generated** by `pnpm gen:config` from
  `research/catalog/`; hand edits go in `scripts/config-overrides.json`, or they're lost on regeneration.
- Every file names its schema in `"$schema"`. `pnpm validate:config` checks the schemas plus the
  cross-file rules (unique ids and legacyIds, tree ids exist, palettes exist, default basemap exists).
- Adding a layer = adding JSON. If it needs a new `source.type`, that's a code change in
  `src/map/sources/`.
- Hosts: add any new host to `app.json` `hosts` with `cors: true` only after checking for an
  `Access-Control-Allow-Origin` response header.
