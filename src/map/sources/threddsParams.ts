// Pure helpers for THREDDS ncWMS requests (no OpenLayers): GetMap parameters, the dated URL and the
// GetLegendGraphic URL. Verified against coastwatch.noaa.gov: GetMap accepts CRS=EPSG:3857 and
// STYLES=<style>/<palette> (spelled per host, see
// app.json `wmsStyles`), COLORSCALERANGE, NUMCOLORBANDS, LOGSCALE; GetLegendGraphic accepts
// PALETTE, STYLES, COLORSCALERANGE, NUMCOLORBANDS, LOGSCALE on top of the config's legend URL.
import { isRepainted } from "../../core/sourceChain";
import type {
  AppConfig,
  AppState,
  IsoDate,
  IsoTime,
  LayerConfig,
  LayerInstance,
  ScaleType,
  ThreddsWmsSource,
  WmsStyleDialect,
} from "../../core/types";
import { serviceRange } from "../../services/serviceRequests";
import { clampCrop, type Crop } from "../../core/crop";
import { effectiveOutside, SERVER_OUTSIDE, sameOutside } from "../../core/outsideRange";
import { isSubDaily, parseStep, snapToStep } from "../../core/steps";
import { buildDatedPart, type DatedPart } from "../../time/engine";

export interface ThreddsStyle {
  palette: string;
  range: [number, number];
  scale: ScaleType;
}

/** Effective palette / range / scale: instance overrides, else the layer's config defaults. */
export function effectiveStyle(cfg: LayerConfig, inst: LayerInstance): ThreddsStyle {
  const s = cfg.style;
  return {
    palette: inst.palette ?? s?.palette ?? "Rainbow",
    range: inst.range ?? [s?.min ?? 0, s?.max ?? 1],
    scale: inst.scale ?? s?.scale ?? "linear",
  };
}

export function isThredds(cfg: LayerConfig): cfg is LayerConfig & { source: ThreddsWmsSource } {
  return cfg.source.type === "thredds-wms";
}

/** Dated file path and TIME parameter for the instance (pinned date wins over the app date). */
export function datedPart(
  src: ThreddsWmsSource,
  instDate: IsoDate | undefined,
  state: Pick<AppState, "date" | "time">,
): DatedPart | null {
  // Sub-daily files exist only on the product's own slots: 12:07 asks for the 12:00 file (10-minute
  // product) or the 12:00 hour (hourly product). Daily products ignore the time of day.
  const step = parseStep(src.time.step);
  const time: IsoTime | null =
    step && isSubDaily(step) ? snapToStep(state.time ?? "00:00", step) : state.time;
  return buildDatedPart(src.time, instDate ?? state.date, time);
}

/**
 * The names the host of `url` uses for a style syntax and one of our palette ids (app.json
 * `hosts.<host>.wmsStyles`). A host without the field, or an id it does not list, passes through.
 */
export function wmsStyleNames(
  url: string,
  syntax: ThreddsWmsSource["styleSyntax"],
  palette: string,
  app: Pick<AppConfig, "hosts">,
): { style: string; palette: string } {
  let dialect: WmsStyleDialect | undefined;
  try {
    dialect = app.hosts[new URL(url).host]?.wmsStyles;
  } catch {
    dialect = undefined;
  }
  return {
    style: dialect?.prefixes?.[syntax] ?? syntax,
    palette: dialect?.palettes?.[palette] ?? palette,
  };
}

/** `STYLES` value: the host's style name + palette name. */
export function stylesParam(src: ThreddsWmsSource, palette: string, app: Pick<AppConfig, "hosts">): string {
  const n = wmsStyleNames(src.base, src.styleSyntax, palette, app);
  return `${n.style}/${n.palette}`;
}

const fmt = (n: number): string => String(Number(n.toPrecision(8)));

/**
 * True when the layer's WMS honours BELOWMINCOLOR / ABOVEMAXCOLOR: a thredds-wms layer on a host
 * flagged `outsideRange` in app.json (verified live; see reports/palette-params-live.md). The UI hides
 * its "outside the range" control when this is false.
 */
export function supportsOutsideRange(cfg: LayerConfig, app: Pick<AppConfig, "hosts">): boolean {
  if (isRepainted(cfg.source)) return true;
  if (!isThredds(cfg)) return false;
  try {
    return app.hosts[new URL(cfg.source.base).host]?.outsideRange === true;
  } catch {
    return false;
  }
}

/** Everything TileWMS needs except the URL, in WMS 1.3.0, in the style names of the layer's host. */
export function getMapParams(
  cfg: LayerConfig & { source: ThreddsWmsSource },
  inst: LayerInstance,
  dated: DatedPart | null,
  app: Pick<AppConfig, "hosts">,
): Record<string, string> {
  const src = cfg.source;
  const st = effectiveStyle(cfg, inst);
  const params: Record<string, string> = {
    ...src.params,
    LAYERS: src.layer,
    VERSION: "1.3.0",
    STYLES: stylesParam(src, st.palette, app),
    COLORSCALERANGE: serviceRange(st.range, src).map(fmt).join(","),
    ...(dated?.params ?? {}),
  };
  // Log scale comes from the instance/config scale, not from the passthrough params.
  delete params["LOGSCALE"];
  if (st.scale === "log") params["LOGSCALE"] = "true";
  // Outside the range: only sent when it differs from the server default (opaque black) and the host
  // honours it. The legend ignores both params (live probe), so legendUrlFor never sends them.
  delete params["BELOWMINCOLOR"];
  delete params["ABOVEMAXCOLOR"];
  const outside = effectiveOutside(cfg, inst);
  if (supportsOutsideRange(cfg, app) && !sameOutside(outside, SERVER_OUTSIDE)) {
    if (outside.below !== "default") params["BELOWMINCOLOR"] = outside.below;
    if (outside.above !== "default") params["ABOVEMAXCOLOR"] = outside.above;
  }
  return params;
}

/**
 * The crop window in force for an instance, or null: only on a host that draws transparency outside
 * the range (crop is built from two requests, one of which relies on it), and only a window that lies
 * inside the colour range and is narrower than it.
 */
export function activeCrop(
  cfg: LayerConfig,
  inst: LayerInstance,
  app: Pick<AppConfig, "hosts">,
): Crop | null {
  if (!inst.crop || !supportsOutsideRange(cfg, app)) return null;
  return clampCrop(inst.crop, effectiveStyle(cfg, inst).range);
}

/**
 * GetMap params of the crop's mask request: the same file, layer, styles and scale as the colour
 * request, but COLORSCALERANGE is the crop window and everything outside it is transparent. Only its
 * alpha is used (the client keeps the colour request's pixels where the mask has some), so the band
 * count is small. Pass the same `dated` as for the colour request.
 */
export function getCropMaskParams(
  cfg: LayerConfig & { source: ThreddsWmsSource },
  inst: LayerInstance,
  dated: DatedPart | null,
  crop: Crop,
  app: Pick<AppConfig, "hosts">,
): Record<string, string> {
  const params = getMapParams(cfg, inst, dated, app);
  params["COLORSCALERANGE"] = serviceRange(crop, cfg.source).map(fmt).join(",");
  params["BELOWMINCOLOR"] = "transparent";
  params["ABOVEMAXCOLOR"] = "transparent";
  params["NUMCOLORBANDS"] = "2";
  return params;
}

/** Full WMS endpoint for the date: base + dated file path. Null when the layer has no file per date. */
export function getMapUrl(
  src: ThreddsWmsSource,
  instDate: IsoDate | undefined,
  state: Pick<AppState, "date" | "time">,
): string | null {
  const d = datedPart(src, instDate, state);
  return d ? src.base + d.path : null;
}

/** File name of the product for the date (the legend caption, like the original's "file" label). */
export function fileName(
  src: ThreddsWmsSource,
  instDate: IsoDate | undefined,
  state: Pick<AppState, "date" | "time">,
): string | null {
  const d = datedPart(src, instDate, state);
  return d ? (d.path.split("/").pop() ?? null) : null;
}

/** Opaque white legend background: the only way to get dark text out of ncWMS. */
export const LEGEND_BGCOLOR = "0xFFFFFF";

/**
 * GetLegendGraphic URL reflecting palette, range and scale. Uses the config's legend URL when there
 * is one (a small static colour-bar file), else the dated data file itself.
 */
export function legendUrlFor(
  cfg: LayerConfig,
  inst: LayerInstance,
  state: Pick<AppState, "date" | "time">,
  app: Pick<AppConfig, "hosts">,
): string | null {
  if (!isThredds(cfg)) return cfg.legend?.url ?? null;
  const src = cfg.source;
  const st = effectiveStyle(cfg, inst);
  let url: URL;
  if (cfg.legend?.url) {
    url = new URL(cfg.legend.url);
  } else {
    const dated = getMapUrl(src, inst.date, state);
    if (!dated) return null;
    url = new URL(dated);
    url.searchParams.set("REQUEST", "GetLegendGraphic");
    url.searchParams.set("LAYER", src.layer);
  }
  const q = url.searchParams;
  // ncWMS ignores LEGEND_OPTIONS=fontColor and draws white text on a transparent (TRANSPARENT=true)
  // or black background; an opaque white BGCOLOR makes it draw black text (see src/map/CLAUDE.md).
  q.delete("TRANSPARENT");
  q.delete("LEGEND_OPTIONS");
  q.set("BGCOLOR", LEGEND_BGCOLOR);
  q.set("COLORSCALERANGE", serviceRange(st.range, src).map(fmt).join(","));
  // The colour bar is always a scalar one, whatever the layer draws; the legend file's host names it.
  const syntax = src.styleSyntax === "raster" ? "raster" : "boxfill";
  const names = wmsStyleNames(url.toString(), syntax, st.palette, app);
  q.set("PALETTE", names.palette);
  q.set("STYLES", `${names.style}/${names.palette}`);
  if (src.params["NUMCOLORBANDS"]) q.set("NUMCOLORBANDS", src.params["NUMCOLORBANDS"]);
  if (st.scale === "log") q.set("LOGSCALE", "true");
  else q.delete("LOGSCALE");
  return url.toString();
}
