// Point value on click, pure (no OpenLayers): the WMS GetFeatureInfo request for a THREDDS layer and a
// parser for ncWMS's answer. Verified live (2026-12-14): `INFO_FORMAT=text/xml` answers
// `<FeatureInfoResponse>…<FeatureInfo><time>…</time><value>294.71</value></FeatureInfo>`;
// `application/json` and `text/plain` are rejected (HTTP 400).
import type { AppState, IsoDate, LayerConfig, LayerInstance, ThreddsWmsSource } from "../core/types";
import { datedPart } from "./sources/threddsParams";

/** Half-width in degrees of the tiny query window around the point (ncWMS snaps to the nearest grid cell). */
const HALF = 0.05;
const SIZE = 101;

type ThreddsCfg = LayerConfig & { source: ThreddsWmsSource };

export function isGridded(cfg: LayerConfig): cfg is ThreddsCfg {
  return cfg.source.type === "thredds-wms";
}

/**
 * GetFeatureInfo URL for the value under a lon/lat. WMS 1.3.0 with EPSG:4326 lists the bbox as
 * lat,lon order. The dated file is part of the path (and `TIME=` for aggregations).
 */
export function featureInfoUrl(
  cfg: ThreddsCfg,
  inst: Pick<LayerInstance, "date">,
  state: Pick<AppState, "date" | "time">,
  lon: number,
  lat: number,
): string | null {
  const src = cfg.source;
  const d = datedPart(src, inst.date, state);
  if (!d) return null;
  // ncWMS answers HTTP 500 to GetFeatureInfo on a `u:v-group` vector layer (verified live
  // 2026-12-24); its `-mag` sibling gives the speed.
  const layer = src.layer.replace(/-group$/, "-mag");
  const params = new URLSearchParams({
    SERVICE: "WMS",
    VERSION: "1.3.0",
    REQUEST: "GetFeatureInfo",
    LAYERS: layer,
    QUERY_LAYERS: layer,
    STYLES: "",
    CRS: "EPSG:4326",
    BBOX: [lat - HALF, lon - HALF, lat + HALF, lon + HALF].map((n) => n.toFixed(5)).join(","),
    WIDTH: String(SIZE),
    HEIGHT: String(SIZE),
    I: String((SIZE - 1) / 2),
    J: String((SIZE - 1) / 2),
    INFO_FORMAT: "text/xml",
    ...d.params,
  });
  return `${src.base}${d.path}?${params.toString()}`;
}

export interface FeatureInfo {
  /** The value under the point; null when the cell has no data (land, cloud, outside the grid). */
  value: number | null;
  /** Vector layers (wind, currents) answer with two components. */
  vector?: { x: number; y: number };
  /** Time stamp the server answered for. */
  time?: string;
}

const tag = (xml: string, name: string): string | undefined =>
  new RegExp(`<${name}>\\s*([^<]*?)\\s*</${name}>`).exec(xml)?.[1];

/** Parse ncWMS's text/xml answer. Throws when the text is not a FeatureInfoResponse. */
export function parseFeatureInfo(xml: string): FeatureInfo {
  if (!xml.includes("<FeatureInfoResponse")) throw new Error("Not a GetFeatureInfo response.");
  const info = /<FeatureInfo>([\s\S]*?)<\/FeatureInfo>/.exec(xml)?.[1] ?? "";
  const out: FeatureInfo = { value: null };
  const time = tag(info, "time");
  if (time) out.time = time;
  const x = Number(tag(info, "x"));
  const y = Number(tag(info, "y"));
  if (tag(info, "x") !== undefined && Number.isFinite(x) && Number.isFinite(y)) {
    out.vector = { x, y };
    out.value = Math.hypot(x, y);
    return out;
  }
  const raw = tag(info, "value");
  const n = raw === undefined || raw === "" ? NaN : Number(raw);
  out.value = Number.isFinite(n) ? n : null;
  return out;
}

/** Up to 4 significant digits, no exponent for ordinary magnitudes. */
export function formatValue(v: number): string {
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) return v.toExponential(2);
  return String(Number(v.toPrecision(4)));
}

/** Date the value is for: a study layer's pinned date, else the app date. */
export const valueDate = (inst: Pick<LayerInstance, "date">, state: Pick<AppState, "date">): IsoDate =>
  inst.date ?? state.date;
