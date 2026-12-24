// "arcgis-image": one image per view from an ArcGIS ImageServer/MapServer export endpoint (NNVL
// true colour, the unavailable NGDC night-lights service). The date goes in `time=` as epoch ms.
// A load error is shown as a status error, since a single image failing means no data.
import ImageLayer from "ol/layer/Image";
import ImageArcGISRest from "ol/source/ImageArcGISRest";
import { isCorsHost } from "../../core/config";
import type { ArcGisImageSource, LayerConfig, LayerInstance, AppState } from "../../core/types";
import { millis } from "../../time/engine";
import { registerLayerFactory } from "../registry";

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

const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

registerLayerFactory("arcgis-image", (cfg: LayerConfig, inst, state, ctx) => {
  const src = cfg.source as ArcGisImageSource;
  const title = cfg.shortTitle ?? cfg.title;
  /** The last image was the blank one, which is not an answer from the service. */
  let blocked = false;
  const source = new ImageArcGISRest({
    url: serviceRoot(src.url),
    params: imageParams(src, inst, state),
    ratio: 1,
    // A missing service key loads a blank inline pixel instead: no request leaves the browser.
    imageLoadFunction: (image, url) => {
      const keyed = ctx.withKey ? ctx.withKey(cfg, url, inst.uid) : url;
      blocked = keyed === undefined;
      (image.getImage() as HTMLImageElement).src = keyed ?? BLANK;
    },
    crossOrigin: isCorsHost(ctx.app, src.url) ? "anonymous" : undefined,
    attributions: cfg.attribution,
  });
  const layer = new ImageLayer({ source });
  const onStart = () => {
    ctx.status({ level: "busy", text: `Loading ${title}…`, uid: inst.uid });
    ctx.health?.(inst.uid, "request");
  };
  const onEnd = () => {
    if (!blocked) ctx.health?.(inst.uid, "ok");
    ctx.clearStatus?.(inst.uid);
  };
  const onErr = () => {
    ctx.health?.(inst.uid, "fail");
    ctx.status({ level: "error", text: `${title}: could not load image`, uid: inst.uid });
  };
  source.on("imageloadstart", onStart);
  source.on("imageloadend", onEnd);
  source.on("imageloaderror", onErr);
  return {
    layer,
    update(next, st) {
      source.updateParams(imageParams(src, next, st));
    },
    dispose() {
      source.un("imageloadstart", onStart);
      source.un("imageloadend", onEnd);
      source.un("imageloaderror", onErr);
      ctx.clearStatus?.(inst.uid);
      source.dispose();
    },
  };
});
