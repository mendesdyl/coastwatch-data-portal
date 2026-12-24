# CoastWatch Data Portal (OpenLayers, static)

Open-source, static (GitHub Pages) rebuild of the NOAA CoastWatch Data Portal. Licensed Apache-2.0.

## Sources of truth (read before changing behaviour)

- `RESEARCH.md`: how the current portal works, every layer family, the time rules, CORS facts, and the parity checklist (§4). Where it says "verify", verify against the live service.
- `PLAN.md`: milestones and status.
- `research/catalog/*`: catalog extracted from the live portal (`node scripts/extract-catalog.mjs`). `research/source/` is downloaded third-party JS, git-ignored, never committed.

## Non-negotiable rules

1. **No hard-coded layers in `src/`.** Every layer, legend, palette, default, module and tree entry comes from `public/config/**/*.json`, validated by `schemas/*.schema.json`. Code is driven by a layer's `source.type`, never by its id.
2. **Never set `crossOrigin` on an image source whose host isn't marked CORS-enabled** (`public/config/app.json` → `hosts`). Doing so breaks the layer.
3. **No backend.** Anything that needs CORS reads from `public/snapshots/` (written by a scheduled Action) or from the optional relay (`app.json` → `relay.url`). Every such feature must still work, in degraded form, when the relay is `null`.
4. **The URL is the state.** View, layers, styles and dates go through `src/url/`. Its layer codec is generic: a new layer in config is addressable by URL with no code change. Legacy CoastWatch permalink keys keep working.
5. Accessibility is a feature: keyboard operable, visible focus, labels on every control, WCAG 2.1 AA contrast.

## Layout

```
src/
  core/     store, config loading, shared types (no DOM, no OL)
  time/     pure time-template engine (date → file URL)
  url/      pure URL-state codec (state ⇄ query string)
  map/      OpenLayers: map setup, one factory per source.type, layer sync
  ui/       Lit web components (shell, drawer, date bar, legend, panels)
  services/ relay, snapshots, ERDDAP/THREDDS URL builders
public/config/   JSON config (see its CLAUDE.md)
schemas/         JSON Schemas for config
scripts/         node scripts (extraction, config generation, validation, smoke checks)
e2e/             Playwright tests
```

Dependencies point one way: `ui → map → core/time/url/services → core`. `core`, `time` and `url` must never import from `ol`, `lit` or the DOM, so they stay unit-testable in Node.

A data service that needs a key is configured in `services.json`; users supply their own. See "Services that need a key" in `public/config/CLAUDE.md`. Keys never go in the repository, config, URL state or messages.

Each folder with non-obvious rules has its own `CLAUDE.md`. Read it before editing there.

## Commands

```
pnpm dev            # local dev server
pnpm build          # validate config, type-check, build to dist/
pnpm typecheck
pnpm lint
pnpm test           # Vitest unit tests
pnpm test:e2e       # Playwright (builds and serves dist/)
pnpm validate:config
pnpm gen:config     # regenerate public/config/layers/* from research/catalog/*
```

## Workflow

- `main` is protected: no direct commits. Branch per change (`m4-gridded`, `fix/legend-units`), open a pull request into `main`, and merge after review once CI (job `check`: format, typecheck, lint, unit and e2e tests) passes.
- Small commits, one logical change each, Conventional Commit style (`feat(time): …`, `test(url): …`, `chore: …`). History should read as the story of the project.
- Unit tests live next to the code (`foo.ts` + `foo.test.ts`). Every feature gets a unit test and, if it is visible, an e2e assertion.
- Tests that hit NOAA live are opt-in (`LIVE=1`) so CI stays deterministic; their results go to `reports/`.
- Releases: bump `version` in `package.json` in a PR, merge it, then `gh release create vX.Y.Z --title vX.Y.Z --notes-file release-notes/vX.Y.Z.md --generate-notes`. The title is the tag and nothing else: GitHub shows it on the repository home page, so a summary goes in the notes. Every release has notes, patch releases included; do not publish without `release-notes/vX.Y.Z.md`. User-facing notes for the next release are drafted in `release-notes/` as features land. Publishing a release deploys the site root. Merges to `main` only rebuild the preview at `/next/` (not indexed, labelled as a preview in Help). Versions: 0.0.x were the pre-release deploys, 0.1.0 is the first tagged release.
- Deploys (`.github/workflows/deploy.yml`) also run `pnpm snapshot` every 3 h and before each build; nothing in CI pushes to `main`. Build metadata (`__APP_VERSION__`, `__APP_COMMIT__`, `__APP_CHANNEL__`) and the Google Tag Manager snippet (`app.json` → `analytics.gtmId`, release channel only) are injected by `vite.config.ts` via `build/`.
