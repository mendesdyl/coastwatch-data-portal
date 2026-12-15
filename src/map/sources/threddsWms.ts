// "thredds-wms": one NetCDF file per date served by THREDDS ncWMS. TileWMS in EPSG:3857 (the server
// accepts it; verified). The host is not CORS-enabled, so crossOrigin is decided by isCorsHost.
// A date, palette, range or scale change re-points the same source (no layer rebuild).
import TileLayer from "ol/layer/Tile";
import TileWMS from "ol/source/TileWMS";
import { isCorsHost } from "../../core/config";
import type { LayerConfig, LayerInstance, AppState, ThreddsWmsSource } from "../../core/types";
import { registerLegendBuilder, registerLegendCaption } from "../../services/legend";
import { registerLayerFactory, type LayerContext } from "../registry";
import { fileName, getMapParams, getMapUrl, datedPart, legendUrlFor } from "./threddsParams";

type ThreddsCfg = LayerConfig & { source: ThreddsWmsSource };

registerLayerFactory("thredds-wms", (cfg, inst, state, ctx) => {
  const c = cfg as ThreddsCfg;
  const src = c.source;
  const source = new TileWMS({
    url: getMapUrl(src, inst.date, state) ?? src.base,
    params: getMapParams(c, inst, datedPart(src, inst.date, state), ctx.app),
    projection: "EPSG:3857",
    serverType: undefined,
    transition: 0,
    crossOrigin: isCorsHost(ctx.app, src.base) ? "anonymous" : undefined,
    hidpi: false,
  });
  const layer = new TileLayer({
    source,
    ...(cfg.minZoom != null ? { minZoom: cfg.minZoom } : {}),
    ...(cfg.maxZoom != null ? { maxZoom: cfg.maxZoom } : {}),
  });
  const tracker = trackLoading(source, c, inst.uid, () => currentDate, ctx);
  let currentDate: string = inst.date ?? state.date;

  return {
    layer,
    update(next: LayerInstance, st: AppState) {
      const dated = datedPart(src, next.date, st);
      const url = getMapUrl(src, next.date, st);
      currentDate = next.date ?? st.date;
      const params = getMapParams(c, next, dated, ctx.app);
      if (url && url !== source.getUrls()?.[0]) source.setUrl(url);
      source.updateParams(params);
      tracker.reset();
    },
    dispose() {
      tracker.dispose();
      ctx.clearStatus?.(inst.uid);
      source.dispose();
    },
  };
});

/** Counts tile loads between idle moments and reports busy / error / "no data" per layer uid. */
function trackLoading(
  source: TileWMS,
  cfg: LayerConfig,
  uid: string,
  date: () => string,
  ctx: LayerContext,
): { reset(): void; dispose(): void } {
  let pending = 0;
  let loaded = 0;
  let failed = 0;
  let disposed = false;
  const title = cfg.shortTitle ?? cfg.title;

  const settle = () => {
    if (disposed || pending > 0) return;
    if (failed > 0 && loaded === 0) {
      const d = date();
      ctx.status({
        level: "error",
        text: `${title}: No data for ${d}`,
        uid,
        noData: { layerId: cfg.id, date: d },
      });
    } else {
      ctx.clearStatus?.(uid);
    }
    loaded = failed = 0;
  };
  const start = () => {
    if (disposed) return;
    if (pending === 0) ctx.status({ level: "busy", text: `Loading ${title}…`, uid });
    pending++;
  };
  const end = (ok: boolean) => () => {
    pending = Math.max(0, pending - 1);
    if (ok) loaded++;
    else failed++;
    settle();
  };
  const onStart = start;
  const onEnd = end(true);
  const onErr = end(false);
  source.on("tileloadstart", onStart);
  source.on("tileloadend", onEnd);
  source.on("tileloaderror", onErr);
  return {
    reset() {
      pending = loaded = failed = 0;
    },
    dispose() {
      disposed = true;
      source.un("tileloadstart", onStart);
      source.un("tileloadend", onEnd);
      source.un("tileloaderror", onErr);
    },
  };
}

registerLegendBuilder("thredds-wms", (cfg, inst, state) => legendUrlFor(cfg, inst, state));
registerLegendCaption("thredds-wms", (cfg, inst, state) =>
  cfg.source.type === "thredds-wms" ? fileName(cfg.source, inst.date, state) : null,
);
