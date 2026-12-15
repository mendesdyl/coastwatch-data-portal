// Opens and closes the toolkit graph window as the toolkit state changes. The window, the chart and
// their styles live in cw-toolkit-chart.ts, which is imported on the first request for a graph so it
// stays out of the entry bundle. Call once at start-up.
import type { AppContext } from "../context";
import { toolkit } from "./toolkitState";

/** The focused element, looking through shadow roots (the drawer panel lives in several). */
export function deepActive(): HTMLElement | null {
  let el: Element | null = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el instanceof HTMLElement && el !== document.body ? el : null;
}

export function bindToolkitChart(ctx: AppContext): void {
  let mod: Promise<typeof import("./cw-toolkit-chart")> | null = null;
  toolkit.subscribe(() => {
    const want = toolkit.chartOpen() && toolkit.selection() !== null;
    if (!want && !mod) return; // nothing was ever shown
    // The element that had focus is read now, before the module arrives.
    const trigger = deepActive();
    mod ??= import("./cw-toolkit-chart");
    // Chained on one promise, so a quick open then close are applied in order.
    void mod.then((m) =>
      m.syncToolkitChart(ctx, toolkit.chartOpen() && toolkit.selection() !== null, trigger),
    );
  });
}
