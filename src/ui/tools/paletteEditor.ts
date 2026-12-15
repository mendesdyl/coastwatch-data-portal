// Entry point to the palette editor window (M13 WP2). Callers (layer cards) use only this module,
// so the window's code can load on demand. Until WP2 lands, opening is a no-op.
import type { LayerConfig, LayerInstance } from "../../core/types";
import type { AppContext } from "../context";

/** True when the layer has a palette and range the editor can change. */
export function hasPaletteEditor(cfg: LayerConfig): boolean {
  return Boolean(cfg.style);
}

/** Open (or bring to front) the palette editor for one layer instance; focus returns to `trigger` on close. */
export function openPaletteEditor(
  _ctx: AppContext,
  _inst: LayerInstance,
  _cfg: LayerConfig,
  _trigger?: HTMLElement,
): void {
  // WP2: lazy-import the window and open it for this instance.
}
