# Contributing

Thanks for helping. This is an open-source, static rebuild of the NOAA CoastWatch Data Portal
(Vite, TypeScript, OpenLayers, Lit). For how the code fits together, read [ARCHITECTURE.md](ARCHITECTURE.md) first.

## Set up

You need Node 24 or newer. pnpm is pinned by the `packageManager` field in `package.json`, so use corepack:

```
corepack enable
pnpm install
pnpm dev          # local dev server
```

## Checks

```
pnpm check        # format:check + typecheck + lint + unit tests (Vitest)
pnpm test:e2e     # Playwright against the production build (desktop and phone projects, with axe)
pnpm validate:config
pnpm format       # fix formatting
```

`pnpm check` and `pnpm test:e2e` must pass before you open a pull request. Install the browser once with
`pnpm exec playwright install chromium`. The e2e tests hit real tile servers, so if one fails, look at the
trace before changing code.

Checks that call NOAA live are opt-in so CI stays deterministic. They write their results to `reports/`:

```
pnpm check:time-live        pnpm check:data-access-live    pnpm check:toolkit-live
pnpm check:overlays-live    pnpm check:subdaily-live       pnpm check:timeseries-live
pnpm smoke:gridded          pnpm smoke:imagery
```

## The rules, in plain words

1. **Layers are config, not code.** Every layer, legend, palette, default and tree entry comes from JSON in
   `public/config/`, checked against `schemas/`. Code switches on a layer's `source.type`, never on its id.
2. **Be careful with CORS.** Only set `crossOrigin` on an image source whose host is marked `cors: true` in
   `public/config/app.json` (`hosts`). Setting it on any other host breaks the layer. Add a host as CORS-enabled
   only after you have seen an `Access-Control-Allow-Origin` header from it.
3. **No backend.** If a feature needs a server NOAA hasn't opened to browsers, read it from `public/snapshots/`
   (written by a scheduled job) or through the optional relay (`app.json` `relay.url`). Every such feature must
   still work, in a reduced form, when the relay is `null`.
4. **The URL is the state.** View, layers, styles and dates go through `src/url/`. A new layer in config is
   addressable by URL with no code change, and old CoastWatch permalinks must keep working.
5. **Accessibility is a feature.** Everything is keyboard operable, has a visible focus ring and an accessible
   name, and meets WCAG 2.1 AA contrast. New panels get an axe scan in their e2e test.

Several folders have their own `CLAUDE.md` with the detail: [src/map](src/map/CLAUDE.md),
[src/ui](src/ui/CLAUDE.md), [src/time](src/time/CLAUDE.md), [src/url](src/url/CLAUDE.md),
[public/config](public/config/CLAUDE.md), [scripts](scripts/CLAUDE.md) and [e2e](e2e/CLAUDE.md). Read the one for
the folder you are changing. [relay/README.md](relay/README.md) covers the optional Cloudflare Worker.

## Adding a layer

1. Add an entry to a file in `public/config/layers/` and list its id in `public/config/layertree.json`.
2. If the file is generated (`gridded.json`, `swaths.json`), do not edit it. Put your change in
   `scripts/config-overrides.json` and run `pnpm gen:config`. Commit the regenerated files in the same commit.
3. Run `pnpm validate:config`. It checks schemas and cross-file rules (unique ids, tree ids exist, palettes exist).
4. Only a brand new `source.type` needs code: a factory in `src/map/sources/`.

## Workflow

- `main` is protected: changes arrive by pull request, and the `check` CI job must pass.
- Work on a branch (`feat/legend-units`, `fix/date-clamp`), keep commits small (one logical change each) and write
  them as [Conventional Commits](https://www.conventionalcommits.org/) (`feat(time): ...`, `fix(url): ...`,
  `test(map): ...`, `docs: ...`). Commits must be signed.
- Every feature gets a unit test next to the code (`foo.ts` and `foo.test.ts`) and, if visible, an e2e assertion.
- Releases are GitHub releases tagged `vX.Y.Z`. The site root serves the latest release and `/next/` previews `main`.

## Licence

Apache-2.0 (see [LICENSE](LICENSE) and [NOTICE](NOTICE)). By contributing you agree your work is released under it.
