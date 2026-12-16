// ⌖ Time series at a point: a per-layer button for every layer whose config has a `data.timeseries`
// template (the original's ncPlotVar). Opens <cw-timeseries>; the button toggles it.
import { within, type ErddapCoverage } from "../../services/snapshots";
import { hasTimeseries } from "../../services/timeseries";
import { registerLayerButton, type LayerToolButton } from "../layerTools";
import type { CwTimeseries } from "./cw-timeseries";

registerLayerButton({
  id: "timeseries",
  label: "Time series at a point",
  icon: "crosshair",
  order: 40,
  applies: hasTimeseries,
  run(ctx, inst, cfg, trigger) {
    // The window and its chart load on first use, with ERDDAP's newest times (snapshots/erddap.json, which caps
    // the end date; a missing or slow snapshot leaves it uncapped); a second click while it loads is a no-op.
    void Promise.all([import("./cw-timeseries"), within(ctx.snapshots.erddap(), 1500, null)]).then(
      ([, erddap]) => toggle(ctx, inst, cfg, trigger, erddap?.datasets ?? null),
    );
  },
});

function toggle(
  ctx: Parameters<LayerToolButton["run"]>[0],
  inst: Parameters<LayerToolButton["run"]>[1],
  cfg: Parameters<LayerToolButton["run"]>[2],
  trigger: HTMLElement,
  erddap: Record<string, ErddapCoverage> | null,
): void {
  const open = document.querySelector<CwTimeseries>("cw-timeseries");
  if (open) {
    const same = open.trigger === trigger;
    open.remove();
    if (same) return;
  }
  const tool = document.createElement("cw-timeseries") as CwTimeseries;
  tool.ctx = ctx;
  tool.inst = inst;
  tool.cfg = cfg;
  tool.trigger = trigger;
  tool.erddap = erddap;
  document.body.appendChild(tool);
  void tool.updateComplete.then(() => tool.focusFirst());
}
