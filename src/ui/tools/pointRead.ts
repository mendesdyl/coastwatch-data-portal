// Reads one row of a point value table (pointSources.ts) from whoever can answer it. Never throws: a failure
// is a result the table shows.
import { layerVia, serviceOf } from "../../core/sourceChain";
import type { AppState, LayerConfig, LayerInstance } from "../../core/types";
import { featureInfoUrl, isGridded, parseFeatureInfo } from "../../map/pointValue";
import { fetchServiceValue, isServiceDrawn } from "../../map/serviceValue";
import { readErddap } from "../../services/erddapJsonp";
import { relayFetch } from "../../services/relay";
import { applyKey } from "../../services/serviceKeys";
import { toLayerUnits } from "../../services/serviceRequests";
import type { AppContext } from "../context";
import { tableValue, type SourceRow } from "./pointSources";

export type Reading =
  | { state: "loading" | "nodata" | "nodate" | "none" }
  | { state: "error"; message: string }
  | {
      state: "value";
      /** In the layer's units. */
      value: number;
      /** The class the value stands for (GIBS). */
      interval?: [number | null, number | null];
      vector?: { x: number; y: number };
    };

export interface ReadRequest {
  cfg: LayerConfig;
  row: SourceRow;
  inst: Pick<LayerInstance, "date">;
  state: Pick<AppState, "date" | "time">;
  lon: number;
  lat: number;
  signal: AbortSignal;
}

const value = (v: number | null): Reading =>
  v === null ? { state: "nodata" } : { state: "value", value: v };

export async function readValue(ctx: AppContext, r: ReadRequest): Promise<Reading> {
  const { app } = ctx.config;
  const via = layerVia(r.cfg, r.row.index);
  try {
    if (r.row.reader === "outside") return { state: "nodata" };
    if (r.row.reader === "erddap" && r.row.url) {
      const source = via.source.type === "erddap-picture" ? via.source : null;
      const style = r.cfg.style ?? { units: source?.colorBar.units };
      return value(tableValue(await readErddap(app, r.row.url, r.signal), style));
    }
    if (r.row.reader === "service" && isServiceDrawn(via)) {
      const service = serviceOf(ctx.config, via);
      const key = service?.key ? ctx.keys.get(service.id) : null;
      if (service?.key && !key) return { state: "none" };
      const v = await fetchServiceValue(app, via, r.inst, r.state, r.lon, r.lat, r.signal, (url) =>
        applyKey(url, service, key),
      );
      if (v.noDate) return { state: "nodate" };
      const found = value(v.value);
      return found.state === "value" && v.interval ? { ...found, interval: v.interval } : found;
    }
    if (r.row.reader !== "wms" || !isGridded(via)) return { state: "none" };
    const url = featureInfoUrl(via, r.inst, r.state, r.lon, r.lat);
    const res = url ? await relayFetch(app, url, { signal: r.signal }) : null;
    if (!res) return { state: "none" };
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = parseFeatureInfo(await res.text());
    if (info.value === null) return { state: "nodata" };
    if (info.vector) return { state: "value", value: info.value, vector: info.vector };
    return value(toLayerUnits(info.value, via.source.units));
  } catch (e) {
    return { state: "error", message: e instanceof Error ? e.message : "request failed" };
  }
}
