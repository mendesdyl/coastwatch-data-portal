// "arcgis-image": an ArcGIS ImageServer/MapServer export endpoint (NNVL imagery and heat content), asked
// for as tiles: one image per view would stop at the date line and be fetched again on every move.
// The date goes in `time=` as epoch ms. A status error appears when nothing in view could be loaded.
import type { EventsKey } from "ol/events";
import type ImageTile from "ol/ImageTile";
import TileLayer from "ol/layer/Tile";
import { unByKey } from "ol/Observable";
import type { TileSourceEvent } from "ol/source/Tile";
import TileArcGISRest from "ol/source/TileArcGISRest";
import type Tile from "ol/Tile";
import TileState from "ol/TileState";
import { isCorsHost } from "../../core/config";
import type { ArcGisImageSource, LayerConfig, LayerInstance, AppState } from "../../core/types";
import { millis } from "../../time/engine";
import { registerLayerFactory } from "../registry";
import { focusTiles, wasCancelled } from "../tileFocus";

/** OpenLayers wants the service root and appends `/export` or `/exportImage` itself. */
export function serviceRoot(url: string): string {
  return url.replace(/\/export(Image)?\/?$/, "");
}

/** Request params for a date: the layer's own params plus `time=` for dated services. */
export function imageParams(src: ArcGisImageSource, inst: LayerInstance, state: AppState) {
  const params: Record<string, string | number> = { ...src.params };
  if (src.time) params["time"] = millis(inst.date ?? state.date);
  return params;
}

registerLayerFactory("arcgis-image", (cfg: LayerConfig, inst, state, ctx) => {
  const src = cfg.source as ArcGisImageSource;
  const title = cfg.shortTitle ?? cfg.title;
  /** Tiles not asked for because the service key is missing: that says nothing about the service. */
  const keyless = new WeakSet<Tile>();
  const source = new TileArcGISRest({
    url: serviceRoot(src.url),
    params: imageParams(src, inst, state),
    tileLoadFunction: (tile, url) => {
      const keyed = ctx.withKey ? ctx.withKey(cfg, url, inst.uid) : url;
      if (keyed === undefined) {
        keyless.add(tile);
        tile.setState(TileState.ERROR);
      } else ((tile as ImageTile).getImage() as HTMLImageElement).src = keyed;
    },
    crossOrigin: isCorsHost(ctx.app, src.url) ? "anonymous" : undefined,
    attributions: cfg.attribution,
    transition: 0,
  });
  const layer = new TileLayer({ source });

  const pending = new Set<Tile>();
  let loaded = 0;
  let failed = 0;
  const onStart = ({ tile }: TileSourceEvent) => {
    if (pending.size === 0) ctx.status({ level: "busy", text: `Loading ${title}…`, uid: inst.uid });
    pending.add(tile);
    ctx.health?.(inst.uid, "request");
  };
  const onEnd =
    (ok: boolean) =>
    ({ tile }: TileSourceEvent) => {
      if (!pending.delete(tile)) return;
      if (!wasCancelled(tile) && !keyless.has(tile)) {
        ctx.health?.(inst.uid, ok ? "ok" : "fail");
        if (ok) loaded++;
        else failed++;
      }
      if (pending.size > 0) return;
      if (failed > 0 && loaded === 0)
        ctx.status({ level: "error", text: `${title}: could not load image`, uid: inst.uid });
      else ctx.clearStatus?.(inst.uid);
      loaded = failed = 0;
    };
  const events: EventsKey[] = [
    source.on("tileloadstart", onStart),
    source.on("tileloadend", onEnd(true)),
    source.on("tileloaderror", onEnd(false)),
  ];
  const unfocus = focusTiles(source, layer, ctx);
  return {
    layer,
    update(next, st) {
      const params = imageParams(src, next, st);
      if (params["time"] === source.getParams()["time"]) return;
      pending.clear();
      loaded = failed = 0;
      source.updateParams(params);
    },
    dispose() {
      unByKey(events);
      unfocus();
      ctx.clearStatus?.(inst.uid);
      source.dispose();
    },
  };
});
