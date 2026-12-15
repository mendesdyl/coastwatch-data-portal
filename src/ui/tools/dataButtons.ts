// Per-layer data-access buttons in the Active Layers panel: open in ERDDAP, download menu, add to
// cart. Each shows only when the layer's config has the fields it needs.
import { erddapLink, hasDownloads, hasErddap } from "../../services/dataAccess";
import { registerLayerButton } from "../layerTools";
import { CwDataMenu } from "./cw-data-menu";
import { addDefaultToCart, bindExtentOverlay, currentExtent, requestFor } from "./dataAccessState";

registerLayerButton({
  id: "erddap",
  label: "Open in ERDDAP",
  icon: "external",
  order: 50,
  applies: hasErddap,
  run(ctx, inst, cfg) {
    bindExtentOverlay(ctx);
    const url = erddapLink(cfg, requestFor(ctx, inst), currentExtent(ctx), ctx.config.app.erddapBase);
    if (!url) {
      ctx.status.push({ level: "error", text: `No ERDDAP link for ${cfg.title}.`, uid: inst.uid });
      return;
    }
    window.open(url, "_blank", "noopener");
  },
});

registerLayerButton({
  id: "download",
  label: "Download data",
  icon: "download",
  order: 51,
  applies: hasDownloads,
  run(ctx, inst, cfg, trigger) {
    bindExtentOverlay(ctx);
    const open = document.querySelector<CwDataMenu>("cw-data-menu");
    if (open) {
      const same = open.trigger === trigger;
      open.remove();
      if (same) return; // the button toggles its own menu
    }
    const menu = document.createElement("cw-data-menu") as CwDataMenu;
    menu.ctx = ctx;
    menu.inst = inst;
    menu.cfg = cfg;
    menu.trigger = trigger;
    document.body.appendChild(menu);
    void menu.updateComplete.then(() => menu.focusFirst());
  },
});

registerLayerButton({
  id: "cart",
  label: "Add to download cart",
  icon: "cart",
  order: 52,
  applies: hasDownloads,
  run(ctx, inst, cfg) {
    bindExtentOverlay(ctx);
    ctx.status.push({ level: "info", text: addDefaultToCart(ctx, inst, cfg), uid: inst.uid });
  },
});
