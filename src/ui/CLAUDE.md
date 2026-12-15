# src/ui: Lit components

- Components extend `CwElement` (`base.ts`): they receive `ctx` (config, store, map, status) and
  re-render when `watches(next, prev)` returns true. Override `watches` to the state slice you read.
- No decorators. Declare reactive props with `static override properties = { ...CwElement.properties, x: {...} }`
  and `declare x: T`, and set defaults in the constructor.
- All state changes go through `core/actions.ts` via `ctx.store.update(...)`. Components hold only
  ephemeral UI state (an open section, a search string).
- Extension points, so features stay in their own files:
  - `panels.ts` → `registerPanel()` adds a rail button and drawer panel (import it in `panels/index.ts`).
  - `layerTools.ts` → `registerLayerButton()` / `registerLayerEditor()` add per-layer tools to the
    Active Layers panel (info, ERDDAP, download, style editor, …).
  - `services/legend.ts` → `registerLegendBuilder()` per source type.
- Accessibility rules: every control has an accessible name (a visible label or `aria-label`); icon
  buttons get `aria-label` + `title`; toggles use `aria-pressed` or `aria-expanded`; accessible names
  must contain their visible text (axe `label-content-name-mismatch`); colours come from the tokens in
  `src/theme.css`, which are checked for AA contrast. Respect `prefers-reduced-motion`.
- Panels can implement `focusFirst()` to take focus when opened. Esc closes the drawer and focus
  returns to the rail button.
- Data access (`tools/dataButtons.ts`, `tools/cw-data-menu.ts`, `tools/cw-extent-setting.ts`, `panels/cw-cart-panel.ts`):
  URLs come from `services/dataAccess.ts` (pure); the cart and extent setting live in `tools/dataAccessState.ts`.
  `tools/railBadge.ts` puts the cart count on the rail button from outside, because the shell has no badge slot.
