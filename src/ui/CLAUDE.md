# src/ui: Lit components

- Components extend `CwElement` (`base.ts`): they receive `ctx` (config, store, map, status) and
  re-render when `watches(next, prev)` returns true. Override `watches` to the state slice you read.
- No decorators. Declare reactive props with `static override properties = { ...CwElement.properties, x: {...} }`
  and `declare x: T`, and set defaults in the constructor.
- All state changes go through `core/actions.ts` via `ctx.store.update(...)`. Components hold only
  ephemeral UI state (an open section, a search string).
- Extension points, so features stay in their own files:
  - `panels.ts` → `registerPanel()` adds a rail button and drawer panel (import it in `panels/index.ts`); `count` puts a number on the rail button.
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
  A panel can show a number on its rail button via `PanelDef.count` (`mode: "badge"` corner badge, or `"icon"` number in a circle); counts outside AppState (the cart) pass `subscribe`.
- Analysis (`tools/cw-point-popup.ts`, `tools/cw-timeseries.ts`, `tools/timeseriesButton.ts`, `tools/lineChart.ts`): the popup and the ⌖ time-series tool
  share `map/pointQuery.ts` (click, Enter on the map, one-shot pick; ignored while a Draw/DragBox tool is active). URLs come from
  `map/pointValue.ts` (GetFeatureInfo) and `services/timeseries.ts` (ERDDAP). Both need `relayFetch`; with `relay.url` null they
  show ERDDAP links and the ERDDAP PNG in an `<img>`. The chart is a hand-rolled SVG (no Plotly).
- L1/L2 search (`panels/cw-l2-panel.ts`, `map/l2Tools.ts`, `services/l2search.ts`, options in `public/config/l2search.json`): the panel owns its
  From/To dates (default: the selected date, never after the latest). Drawing uses OL `Draw` (map-click tools yield to it) and survives the drawer closing
  (phones close it while drawing; the drawer removes a closed panel from the DOM, so panels must not cancel work in `disconnectedCallback`). With no relay,
  Search opens the CGI in a new tab. `cwn_L2.cgi` ignores `offset` (verified live), so paging is client-side.
- My data (`panels/cw-userdata-panel.ts`, `tools/cw-userdata-popup.ts`, `tools/cw-userdata-active.ts`, `map/userData.ts`, `services/userData*.ts`, options in `public/config/userdata.json`):
  user layers live in `services/userDataStore.ts` (localStorage), deliberately **not** in AppState, so they never reach the URL codec. The map side is created once in `main.ts`
  (`initUserData`); components get it with `userDataTools(ctx.map)` and extend `tools/userDataBase.ts` to re-render on its store. User vector layers carry `claimsClicks: true`, which makes
  `pointQuery` skip the point-value popup for a click on one of their features. Drag-and-drop is a map-level target plus the panel; the file picker is the keyboard path.
