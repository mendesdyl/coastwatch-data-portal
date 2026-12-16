# src/ui: Lit components

- Components extend `CwElement` (`base.ts`): they receive `ctx` (config, store, map, status) and
  re-render when `watches(next, prev)` returns true. Override `watches` to the state slice you read.
- No decorators. Declare reactive props with `static override properties = { ...CwElement.properties, x: {...} }`
  and `declare x: T`, and set defaults in the constructor.
- All state changes go through `core/actions.ts` via `ctx.store.update(...)`. Components hold only
  ephemeral UI state (an open section, a search string).
- Extension points, so features stay in their own files:
  - `panels.ts` → `registerPanel()` adds a rail button and drawer panel (import it in `panels/index.ts`); `count` puts a number on the rail button. **Panels other than Layers and Basemaps are registered in `panels/index.ts` with `load: () => import("./cw-x-panel")`** (their module only defines the element, it does not call `registerPanel`): the shell awaits `load` in `openPanel` (click, shortcut, `cw-open-panel`) before it creates and focuses the element, and starts it on hover/focus of the rail button. Keep first-paint code out of them; `e2e/lazy-panels.spec.ts` fails if a lazy chunk is fetched at load.
  - Other code that loads on demand: the time-series window (`timeseriesButton.ts` imports `cw-timeseries` in `run`), the toolkit graph window (`tools/bindToolkitChart.ts` imports `cw-toolkit-chart` on the first selection), the notices banner and the tour (`overlays.ts`: `cw-notices` only when a notice is active or the tour prompt is due, `cw-tour` on the first start request), and KML/KMZ/GeoJSON parsing with fflate (`map/sources/vectorParse.ts`, imported inside the loaders). `vite.config.ts` puts `ol` and `lit` in their own chunks.
  - `layerTools.ts` → `registerLayerButton()` adds a per-layer tool (info, ERDDAP, download, …) to the shared row
    `layerCardTools.ts`, shown on an "on" tree row (minus Product info, which the row's (i) already opens) and on each
    "On the map" card. Palette editing is not a tool row editor: the "Edit palette" button and a click on the colour bar
    call `tools/paletteEditor.ts`, which lazy-loads the movable window `tools/cw-palette-window.ts` (id `palette`). Where the host supports transparency outside the range the window also offers "When narrowing the range": Stretch colours (default: the handles set the colour range) or Crop (the handles set `inst.crop` on a fixed colour range; the bar shows the cut-off ends as a checkerboard and "Outside the range" is replaced by a one-line note). Pure maths in `core/crop.ts` (clamp, scale fractions, mode switching); the layer-list bar, "On the map" card and legend draw only the cropped part of the palette (`paletteBar.ts` `crop` input, `cw-legend` draws its own bar since the server legend cannot).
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
  show ERDDAP links and the ERDDAP PNG in an `<img>`. The chart is a hand-rolled SVG (no Plotly). NOAA's ERDDAP copy of a
  dataset can lag the THREDDS files the map draws, so both read `snapshots.erddap()` (`public/snapshots/erddap.json`: each
  dataset's `maxTime` and `timeSpacing`) on first use, never at load (`e2e/lazy-panels.spec.ts` checks), waiting at most 1.5 s
  (`within`). `pointErddapLag` makes the popup say "ERDDAP has this product up to Dec 11" and link that date instead of a 404;
  `seriesErddapNewest` caps the tool's end date. ERDDAP answers up to half a time step past `maxTime`, so the checks use the
  template's time of day, not the calendar day. No snapshot or an unknown dataset keeps the plain link.
  With no relay the popup also shows ERDDAP's table itself: `tools/cw-erddap-frame.ts` frames the `.xhtml` URL (`pointErddapUrl(..., "xhtml")`) in a sandboxed (`sandbox=""`, `no-referrer`) `<iframe>`; a transparent `<a>` over it (aria-hidden, `tabindex=-1`, 2px accent outline on hover/focus) opens the `.htmlTable` page in a new tab, and the row's "Open value in ERDDAP" link stays as the keyboard path. Only for hosts with `app.json hosts.<host>.frame: true` (a cross-origin page cannot be cropped or read; `cwcgom.aoml.noaa.gov` forbids framing), only when the row has no `newest` (ERDDAP lacks the date: NOAA's 404 page is a whole website), and only for the top `ui.pointFrame.maxFrames` rows. The popup widens to `ui.pointFrame.popupWidth` while a frame shows; sizes via `resolvePointFrame()` (`core/ui.ts`). Tests stub ERDDAP with `e2e/fixtures/erddap-point.xhtml` (a real answer).
- L1/L2 search (`panels/cw-l2-panel.ts`, `map/l2Tools.ts`, `services/l2search.ts`, options in `public/config/l2search.json`): the panel owns its
  From/To dates (default: the selected date, never after the latest). Drawing uses OL `Draw` (map-click tools yield to it) and survives the drawer closing
  (phones close it while drawing; the drawer removes a closed panel from the DOM, so panels must not cancel work in `disconnectedCallback`). Search opens the
  movable window `panels/cw-l2-results.ts` (one, reused): with no relay it holds an `<iframe>` of the CGI URL (sandbox `allow-popups allow-popups-to-escape-sandbox`,
  no scripts or same-origin, `referrerpolicy="no-referrer"`, plus an "Open in new tab" link); with the relay it holds the parsed list. The panel owns the state and pushes it
  into the window. `cwn_L2.cgi` ignores `offset` (verified live), so paging is client-side.
- Movable windows (`cw-float-window.ts`, geometry in `floatMath.ts`): a generic non-modal `role="dialog"` with title-bar drag (pointer events), arrow-key move
  (Shift bigger, Alt+arrows resize), Esc to close, a resize grip, click-to-front and per-id position in sessionStorage; a bottom sheet at <= 640px. Size, minimums,
  `phoneHeight` and first anchor come from app.json `ui.windows.<id>` via `resolveWindow()` (`core/ui.ts`); never hard-code sizes in a component. Content is slotted, so in
  e2e tests scope queries to the owning element (`cw-timeseries`, `cw-l2-results`), not to the dialog role.
- Toolkit (`panels/cw-toolkit-panel.ts`, `tools/toolkitState.ts`, `tools/cw-series-chart.ts`, `map/featurePick.ts`, `map/toolkitOverlay.ts`, `map/sources/snapshotPoints.ts`,
  `services/toolkit.ts`, config `public/config/toolkit.json`): the selected record and current module live in `toolkitState` (bound once in `main.ts`) so a map click
  opens the panel on the right module while it is closed. Graphs read `public/snapshots/*-series.json`; a missing snapshot shows a link to the source CSV. Chart: `buildChart`
  plus extra series for the error bars, trend line and y bounds. A new points module is JSON only. The graphs live in the movable window `tools/cw-toolkit-chart.ts` (id `toolkitchart`, opened by `toolkit.select()` via `bindToolkitChart`, reused per record, Esc closes it and the selection stays); the drawer panel keeps the module picker, record list and layers. `cw-series-chart` sizes its SVG to its own width (ResizeObserver).
- My data (`panels/cw-userdata-panel.ts`, `tools/cw-userdata-popup.ts`, `tools/cw-userdata-active.ts`, `map/userData.ts`, `services/userData*.ts`, options in `public/config/userdata.json`):
  user layers live in `services/userDataStore.ts` (localStorage), deliberately **not** in AppState, so they never reach the URL codec. The map side is created once in `main.ts`
  (`initUserData`); components get it with `userDataTools(ctx.map)` and extend `tools/userDataBase.ts` to re-render on its store. User vector layers carry `claimsClicks: true`, which makes
  `pointQuery` skip the point-value popup for a click on one of their features. Drag-and-drop is a map-level target plus the panel; the file picker is the keyboard path.
- Tour and notices (`cw-tour.ts`, `cw-tour-prompt.ts`, `cw-notices.ts`, `panels/cw-help-extras.ts`, pure logic in `core/tour.ts` and `core/notices.ts`, flags in `services/flags.ts`, `tourState.ts`, `noticeState.ts`):
  `cw-notices` (banner stack plus the first-visit prompt) and `cw-tour` are mounted in `main.ts` (`cw-notices` just before `cw-app`, so the banner is first in tab order like it is on screen; `cw-tour` after); the Help panel's "Take the tour" button and the prompt both just call `startTour()` (a window event). Steps are `public/config/tour.json`: a target is a shadow-DOM path of selectors (`resolveTarget`), no component carries tour attributes; missing or hidden targets are skipped, and `action` can open or close a drawer panel, or click something (e.g. a collapsed group) first. Seen/dismissed state is localStorage only (`cw.tour.v1`, `cw.notices.dismissed.v1`).

## On the map (active layers)

- The Active layers panel is retired. `panels/cw-active-section.ts` is pinned (sticky) to the bottom of the Layers panel: header `On the map (n)` (collapsed by default, `app.json ui.activeLayers.startExpanded`; the user's choice is remembered in localStorage `cw.activeSection.open`, never the URL), and an expanded list (max height `ui.activeLayers.maxHeight` of the drawer cap) of cards in draw order, top of the map first: drag handle (pointer drag via `tools/dragReorder.ts`, which auto-scrolls the list; Alt+ArrowUp/Down on the handle or title), title (selects), hide/show (`h=1`), remove, palette bar (`cw-palette-bar` with `uid`, click opens the palette editor), tool row, opacity. Pure helpers in `panels/activeSectionLogic.ts`.
- The rail's Active layers button (count in a circle, shortcut `a`) is a `PanelDef` with `opens: { panel: "layers", section: "active" }`: `cw-app.openPanel` opens the target panel, sets `via`, then dispatches the window event `cw-reveal` ({panel, section, handled}); a section that handles it sets `handled`, expands and takes focus, otherwise the panel's `focusFirst()` runs.

## Phone rail

- At 640px and narrower the rail is one row at the top left. When the buttons do not all fit (320 to 390px wide) it scrolls, and a chevron (`.rail-more`, aria-hidden, not in the tab order) shows at each end that has buttons out of view and scrolls on tap; Tab scrolls the focused button into view and `railNudge` keeps it from sitting under a chevron. Pure logic in `railScroll.ts`.

## Date bar

- The To date (`dateEnd`, `d2=`) sits behind the calendar button (`aria-expanded`, controls `#to-control`); hiding keeps the value, which the data menu, time series and L1/L2 search still use as their end date, and the button then shows a dot and names the value. `d2=` on load opens it; its clear button drops `dateEnd` and hides it. The whole bar can retract to a pill showing the date (and UTC time for sub-daily layers); that preference is in localStorage (`cw.datebar.collapsed`), never the URL. Below `app.json ui.dateBar.collapseBelowHeight` px of viewport height (default 420; 400% zoom, a phone in landscape) the bar also shows as its pill without touching the saved preference; opening it there lasts until the window grows. Pure logic: `core/dateBar.ts`.

- Hour and Min selects exist only while an active layer that follows the app date (not a date-pinned study copy) is sub-daily (`subDailyLayers`): hourly only gives Hour, any 10-minute layer gives Hour and Min, none gives no time controls, no "UTC" label and a date-only pill. When the last sub-daily layer goes the bar clears `state.time` (no stale `THH:mmZ` in the URL); adding one starts at its newest slot (`watchSubDailyTime`). Adding one while the bar is retracted brings it up (`reveal`, `gainedSubDaily`) without touching the saved preference; retracting it, or removing the last such layer, goes back to the pill. A link that already has one keeps the saved choice. An unset time is 00:00 on the map, and moves to the nearest slot with a file when 00:00 has none. Availability comes from `ctx.slots` (`services/slots.ts`; `ensure()` while the controls show, re-render on `subscribe`): the selected day's slots are the union over those layers, snapped to the finest step. Hours or minutes with no file are `disabled` (hours read "07 (no data)"); a date change to a day without the selected time moves it to the nearest slot (same or earlier first, never past now), and a day with no slots keeps the time so the no-data notice speaks; ‹ › in sub-daily mode skip to the previous/next slot with a file across days. Unknown (`null`) means every grid slot, as before. All of it is pure in `core/slots.ts` (`unionSlots`, `hourOptions`, `minuteOptions`, `nearestAvailable`, `stepAvailable`, `limitFor`); the component only wires it.

## No-data notice

- A `StatusMessage` with `noData: { layerId, date, time?, layerUid? }` ("this layer has no data for this date": THREDDS tiles all failed, a dated KML 404s, `watchLatestNotices` for a lagging layer) is not shown by `cw-status`. `cw-nodata-notice` (mounted in `cw-app`) renders one notice per layer instance just above the date bar (it measures `cw-datebar`'s top edge into `--cw-nd-anchor`, so it follows the open bar, the pill and phone wrapping), with a Dock-style bounce on appearance (fade only under reduced motion), a "Jump to {last day}" button and a dismiss. The model is pure: `services/noData.ts` (`noDataNotices`, `lastDayOf`: snapshot latest, else an ended layer's configured end, else no button). New "no data for this date" cases set `noData` instead of inventing text.
- The grey date pill (`dateTag.ts`, tokens `--cw-tag-bg/-fg`) is shared by the layer list range tag and the "Latest:" line on "On the map" cards.

## Open questions

- For layers that are not near-real-time, should the selected date be treated as the range end, with the user picking a From date to compare back, instead of the current From/To order (selected date = start)? Undecided, raised by the owner; no behaviour change yet.
