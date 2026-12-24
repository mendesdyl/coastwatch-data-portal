// "thredds-wms": one NetCDF file per date served by THREDDS ncWMS. TileWMS in EPSG:3857 (the server
// accepts it; verified). The host is not CORS-enabled, so crossOrigin is decided by isCorsHost.
// A date, palette, range or scale change re-points the same source (no layer rebuild).
import TileLayer from "ol/layer/Tile";
import type RenderEvent from "ol/render/Event";
import type { TileSourceEvent } from "ol/source/Tile";
import TileWMS from "ol/source/TileWMS";
import type Tile from "ol/Tile";
import { isCorsHost } from "../../core/config";
import type { LayerConfig, LayerInstance, AppState, ThreddsWmsSource } from "../../core/types";
import { registerLegendBuilder, registerLegendCaption } from "../../services/legend";
import { registerLayerFactory, type LayerContext } from "../registry";
import { focusTiles, wasCancelled } from "../tileFocus";
import {
  activeCrop,
  fileName,
  getCropMaskParams,
  getMapParams,
  getMapUrl,
  datedPart,
  legendUrlFor,
} from "./threddsParams";

type ThreddsCfg = LayerConfig & { source: ThreddsWmsSource };

registerLayerFactory("thredds-wms", (cfg, inst, state, ctx) => {
  const c = cfg as ThreddsCfg;
  const src = c.source;
  const crossOrigin = isCorsHost(ctx.app, src.base) ? "anonymous" : undefined;
  const makeSource = (params: Record<string, string>, url: string) =>
    new TileWMS({
      url,
      params,
      projection: "EPSG:3857",
      serverType: undefined,
      transition: 0,
      crossOrigin,
      hidpi: false,
    });
  const zoomLimits = {
    ...(cfg.minZoom != null ? { minZoom: cfg.minZoom } : {}),
    ...(cfg.maxZoom != null ? { maxZoom: cfg.maxZoom } : {}),
  };
  const dated0 = datedPart(src, inst.date, state);
  const url0 = getMapUrl(src, inst.date, state) ?? src.base;
  const crop0 = activeCrop(c, inst, ctx.app);

  // `layer` is the one layerSync gives opacity, visibility and z-index. Uncropped it draws the colour
  // request. Cropped it draws the mask request (colours stretched over the crop window, transparent
  // outside) and, in postrender, replaces its pixels by the colour layer's, keeping only where the mask
  // has some ("source-in"). The colour layer (a companion) is then visible but its canvas is hidden with
  // `visibility: hidden`, so the user sees only the composite. Each layer has its own className so each
  // has its own canvas. drawImage of a tainted canvas is allowed, so this works on non-CORS hosts.
  // Opacity is applied once: the colour layer stays at opacity 1 (its pixels are copied as they are)
  // and `layer` carries the layer's opacity, which OL bakes into the mask's alpha.
  const mainSource = makeSource(
    crop0 ? getCropMaskParams(c, inst, dated0, crop0, ctx.app) : getMapParams(c, inst, dated0, ctx.app),
    url0,
  );
  const colourSource = makeSource(getMapParams(c, inst, dated0, ctx.app), url0);
  const layer = new TileLayer({
    source: mainSource,
    className: `cw-crop-mask-${inst.uid}`,
    ...zoomLimits,
  });
  const colourLayer = new TileLayer({
    source: colourSource,
    className: `cw-crop-colour-${inst.uid}`,
    visible: crop0 !== null && inst.visible,
    ...zoomLimits,
  });
  let cropped = crop0 !== null;
  let colourCanvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  let colourFrame: unknown = null;

  const onColourPost = (e: RenderEvent) => {
    const canvas = e.context?.canvas;
    if (!canvas) return;
    if (canvas instanceof HTMLCanvasElement) canvas.style.visibility = "hidden";
    colourCanvas = canvas;
    colourFrame = e.frameState;
  };
  const onMaskPost = (e: RenderEvent) => {
    const ctx2 = e.context as CanvasRenderingContext2D | undefined;
    if (!cropped || !ctx2) return;
    ctx2.save();
    ctx2.setTransform(1, 0, 0, 1, 0, 0);
    if (colourCanvas && colourFrame === e.frameState) {
      ctx2.globalCompositeOperation = "source-in";
      ctx2.drawImage(colourCanvas, 0, 0);
    } else {
      // The colour layer has not drawn for this frame: show nothing rather than the mask's own colours.
      ctx2.clearRect(0, 0, ctx2.canvas.width, ctx2.canvas.height);
    }
    ctx2.restore();
  };
  colourLayer.on("postrender", onColourPost);
  layer.on("postrender", onMaskPost);

  const unfocus = [
    focusTiles(mainSource, layer, ctx),
    focusTiles(colourSource, colourLayer, ctx, { follow: layer }),
  ];

  let currentDate: string = inst.date ?? state.date;
  const trackedSource = () => (cropped ? colourSource : mainSource);
  let tracker = trackLoading(trackedSource(), c, inst.uid, () => currentDate, ctx);

  return {
    layer,
    companions: [colourLayer],
    update(next: LayerInstance, st: AppState) {
      const dated = datedPart(src, next.date, st);
      const url = getMapUrl(src, next.date, st);
      currentDate = next.date ?? st.date;
      const crop = activeCrop(c, next, ctx.app);
      const colourParams = getMapParams(c, next, dated, ctx.app);
      for (const s of [mainSource, colourSource]) if (url && url !== s.getUrls()?.[0]) s.setUrl(url);
      setParams(colourSource, colourParams);
      setParams(mainSource, crop ? getCropMaskParams(c, next, dated, crop, ctx.app) : colourParams);
      if ((crop !== null) !== cropped) {
        tracker.dispose();
        cropped = crop !== null;
        tracker = trackLoading(trackedSource(), c, inst.uid, () => currentDate, ctx);
        if (!cropped) colourCanvas = colourFrame = null;
      }
      colourLayer.setVisible(cropped && next.visible);
      tracker.reset();
    },
    dispose() {
      tracker.dispose();
      for (const stop of unfocus) stop();
      colourLayer.un("postrender", onColourPost);
      layer.un("postrender", onMaskPost);
      ctx.clearStatus?.(inst.uid);
      colourCanvas = colourFrame = null;
      mainSource.dispose();
      colourSource.dispose();
    },
  };
});

/**
 * Replace a source's params. `updateParams` only merges, so a key that is no longer wanted
 * (BELOWMINCOLOR once crop is off) is set to undefined, which the URL builder leaves out.
 */
function setParams(source: TileWMS, params: Record<string, string>): void {
  const stale: Record<string, undefined> = {};
  for (const k of Object.keys(source.getParams())) if (!(k in params)) stale[k] = undefined;
  source.updateParams({ ...stale, ...params });
}

/** Counts tile loads between idle moments and reports busy / error / "no data" per layer uid. */
function trackLoading(
  source: TileWMS,
  cfg: LayerConfig,
  uid: string,
  date: () => string,
  ctx: LayerContext,
): { reset(): void; dispose(): void } {
  // The tiles themselves, so that loads from before a reset() do not count against the new ones.
  const pending = new Set<Tile>();
  let loaded = 0;
  let failed = 0;
  let disposed = false;
  const title = cfg.shortTitle ?? cfg.title;

  const settle = () => {
    if (disposed || pending.size > 0) return;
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
  const onStart = ({ tile }: TileSourceEvent) => {
    if (disposed) return;
    if (pending.size === 0) ctx.status({ level: "busy", text: `Loading ${title}…`, uid });
    pending.add(tile);
    ctx.health?.(uid, "request");
  };
  const end =
    (ok: boolean) =>
    ({ tile }: TileSourceEvent) => {
      if (!pending.delete(tile)) return;
      // A tile cancelled because it left the view says nothing about the data.
      if (ok) loaded++;
      else if (!wasCancelled(tile)) failed++;
      if (ok || !wasCancelled(tile)) ctx.health?.(uid, ok ? "ok" : "fail");
      settle();
    };
  const onEnd = end(true);
  const onErr = end(false);
  source.on("tileloadstart", onStart);
  source.on("tileloadend", onEnd);
  source.on("tileloaderror", onErr);
  return {
    reset() {
      pending.clear();
      loaded = failed = 0;
    },
    dispose() {
      disposed = true;
      source.un("tileloadstart", onStart);
      source.un("tileloadend", onEnd);
      source.un("tileloaderror", onErr);
    },
  };
}

registerLegendBuilder("thredds-wms", (cfg, inst, state, app) => legendUrlFor(cfg, inst, state, app));
registerLegendCaption("thredds-wms", (cfg, inst, state) =>
  cfg.source.type === "thredds-wms" ? fileName(cfg.source, inst.date, state) : null,
);
