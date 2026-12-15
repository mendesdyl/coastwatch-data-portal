// Entry point to the palette editor window (M13 WP2). Callers (layer cards) use only this module,
// so the window's code (cw-palette-window, cw-float-window, the handle maths) loads on first use.
import type { LayerConfig, LayerInstance } from "../../core/types";
import type { AppContext } from "../context";

/** True when the layer has a palette and range the editor can change. */
export function hasPaletteEditor(cfg: LayerConfig): boolean {
  return Boolean(cfg.style);
}

/** Open (or retarget) the palette editor for one layer instance; focus returns to `trigger` on close. */
export function openPaletteEditor(
  ctx: AppContext,
  inst: LayerInstance,
  cfg: LayerConfig,
  trigger?: HTMLElement,
): void {
  void import("./cw-palette-window").then((m) => m.showPaletteWindow(ctx, inst, cfg, trigger));
}
