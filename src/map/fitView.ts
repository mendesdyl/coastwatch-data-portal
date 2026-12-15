// Fit the view to an extent, clear of the UI that floats over the map (drawer, date bar, legend,
// controls, movable windows). The UI publishes what it covers under COVERS_KEY on the OL map; the
// map layer never imports from ui.
import type OlMap from "ol/Map";
import type { Extent } from "ol/extent";
import { COVERS_KEY, insetsFor, type Insets, type Rect } from "./insets";

export interface FitOptions {
  maxZoom: number;
  duration?: number;
  /** Clear space beyond the covered strips, px (default 24). */
  margin?: number;
}

/** Padding (top, right, bottom, left) for the map as it is laid out now. */
export function currentInsets(map: OlMap, margin?: number): Insets {
  const el = map.getTargetElement();
  const r = el?.getBoundingClientRect();
  const provider = map.get(COVERS_KEY) as (() => Rect[]) | undefined;
  if (!r || !provider) {
    const m = margin ?? 24;
    return [m, m, m, m];
  }
  const rect: Rect = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  return insetsFor(rect, provider(), { margin });
}

/** `view.fit` with padding for whatever floats over the map. No-op when the extent or size is unusable. */
export function fitToVisible(map: OlMap, extent: Extent | null | undefined, opts: FitOptions): void {
  const size = map.getSize();
  if (!size || !extent || !extent.every(Number.isFinite)) return;
  map.getView().fit(extent, {
    size,
    padding: currentInsets(map, opts.margin),
    maxZoom: opts.maxZoom,
    duration: opts.duration ?? 300,
  });
}
