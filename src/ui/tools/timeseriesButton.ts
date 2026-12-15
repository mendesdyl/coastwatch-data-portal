// ⌖ Time series at a point: a per-layer button for every layer whose config has a `data.timeseries`
// template (the original's ncPlotVar). Opens <cw-timeseries>; the button toggles it.
import { hasTimeseries } from "../../services/timeseries";
import { registerLayerButton } from "../layerTools";
import type { CwTimeseries } from "./cw-timeseries";
import "./cw-timeseries";

registerLayerButton({
  id: "timeseries",
  label: "Time series at a point",
  icon: "crosshair",
  order: 40,
  applies: hasTimeseries,
  run(ctx, inst, cfg, trigger) {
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
    document.body.appendChild(tool);
    void tool.updateComplete.then(() => tool.focusFirst());
  },
});
