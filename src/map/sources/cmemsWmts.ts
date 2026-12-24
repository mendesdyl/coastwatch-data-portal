// "cmems-wmts": Copernicus Marine WMTS. Scalar fields are asked for in a colour map over the layer's colour
// range (see rampRange), inverted with the service's own legend and repainted. `vector: true` shows the
// service's arrows as they are.
import type ImageTile from "ol/ImageTile";
import TileLayer from "ol/layer/Tile";
import XYZ from "ol/source/XYZ";
import TileState from "ol/TileState";
import { isCorsHost } from "../../core/config";
import type { CmemsWmtsSource } from "../../core/types";
import {
  cmemsLegendUrl,
  cmemsStyle,
  cmemsUrl,
  parseCmemsLegend,
  rampRange,
  rampStepOf,
  rampValue,
  serviceSlot,
  toLayerUnits,
} from "../../services/serviceRequests";
import { registerLayerFactory, type LayerContext, type LayerHandle } from "../registry";
import { focusTiles, wasCancelled } from "../tileFocus";
import { fetchPixels, HttpError } from "./readPixels";
import { repaintedLayer, type Keyed } from "./repaintedTiles";
import { effectiveStyle } from "./threddsParams";
import type { AppState, LayerConfig, LayerInstance } from "../../core/types";

const legends = new Map<string, Promise<Map<number, number>>>();
function loadLegend(src: CmemsWmtsSource, keyed: Keyed): Promise<Map<number, number>> {
  // One colour map, one legend, whatever the layer.
  let p = legends.get(src.url);
  if (!p) {
    p = fetch(keyed(cmemsLegendUrl(src))).then(async (res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parseCmemsLegend(await res.text());
    });
    p.catch(() => legends.delete(src.url));
    legends.set(src.url, p);
  }
  return p;
}

/** Variables the service refused to draw on a log scale: asked for linearly from then on. */
const linearOnly = new Set<string>();

registerLayerFactory("cmems-wmts", (cfg, inst, state, ctx) => {
  const src = cfg.source as CmemsWmtsSource;
  if (src.vector) return arrows(cfg, inst, state, ctx);
  return repaintedLayer(cfg, inst, state, ctx, {
    maxZoom: src.maxZoom,
    hostUrl: src.url,
    async request(tile, slot, style, keyed) {
      const lut = await loadLegend(src, keyed);
      const build = () => {
        const ramp = rampRange(style.range, linearOnly.has(src.layer) ? "linear" : style.scale, src.units);
        return { ramp, url: cmemsUrl(src, slot, tile, cmemsStyle(src, ramp)) };
      };
      const first = build();
      let ramp = first.ramp;
      return {
        url: first.url,
        decode: (r, g, b) => {
          const step = rampStepOf(lut, r, g, b);
          return step === undefined ? NaN : toLayerUnits(rampValue(step, ramp), src.units);
        },
        async load(signal) {
          try {
            return (await fetchPixels(keyed(first.url), signal)).data;
          } catch (e) {
            if (!(first.ramp.log && e instanceof HttpError && /log scale/i.test(e.body))) throw e;
            linearOnly.add(src.layer);
            const again = build();
            ramp = again.ramp;
            return (await fetchPixels(keyed(again.url), signal)).data;
          }
        },
      };
    },
  });
});

/** The service's own arrows, drawn as they come. */
function arrows(cfg: LayerConfig, inst: LayerInstance, state: AppState, ctx: LayerContext): LayerHandle {
  const src = cfg.source as CmemsWmtsSource;
  const title = cfg.shortTitle ?? cfg.title;
  let slot = serviceSlot(src.time, inst, state);
  let style = cmemsStyle(src, rampRange(effectiveStyle(cfg, inst).range, "linear", src.units));
  const urlFn = () => {
    const [s, st] = [slot, style];
    return (tc: number[] | null) =>
      tc ? cmemsUrl(src, s, { z: tc[0] as number, x: tc[1] as number, y: tc[2] as number }, st) : undefined;
  };
  const source = new XYZ({
    tileUrlFunction: urlFn(),
    maxZoom: src.maxZoom,
    // A missing service key sends nothing.
    tileLoadFunction: (tile, url) => {
      const withKey = ctx.withKey ? ctx.withKey(cfg, url, inst.uid) : url;
      if (withKey === undefined) tile.setState(TileState.ERROR);
      else ((tile as ImageTile).getImage() as HTMLImageElement).src = withKey;
    },
    crossOrigin: isCorsHost(ctx.app, src.url) ? "anonymous" : undefined,
    attributions: cfg.attribution,
    transition: 0,
  });
  const layer = new TileLayer({ source });
  let pending = 0;
  let loaded = 0;
  let failed = 0;
  source.on("tileloadstart", () => {
    if (pending++ === 0) ctx.status({ level: "busy", text: `Loading ${title}…`, uid: inst.uid });
    ctx.health?.(inst.uid, "request");
  });
  const end = (ok: boolean) => (e: { tile: Parameters<typeof wasCancelled>[0] }) => {
    pending = Math.max(0, pending - 1);
    if (!wasCancelled(e.tile)) {
      ctx.health?.(inst.uid, ok ? "ok" : "fail");
      if (ok) loaded++;
      else failed++;
    }
    if (pending > 0) return;
    if (failed > 0 && loaded === 0)
      ctx.status({
        level: "error",
        text: `${title}: No data for ${slot.date}`,
        uid: inst.uid,
        noData: { layerId: cfg.id, date: slot.date },
      });
    else ctx.clearStatus?.(inst.uid);
    loaded = failed = 0;
  };
  source.on("tileloadend", end(true));
  source.on("tileloaderror", end(false));
  const unfocus = focusTiles(source, layer, ctx);
  return {
    layer,
    update(next, st) {
      slot = serviceSlot(src.time, next, st);
      style = cmemsStyle(src, rampRange(effectiveStyle(cfg, next).range, "linear", src.units));
      pending = loaded = failed = 0;
      source.setTileUrlFunction(urlFn(), `${slot.date}T${slot.time ?? ""}|${style}`);
    },
    dispose() {
      unfocus();
      ctx.clearStatus?.(inst.uid);
      source.dispose();
    },
  };
}
