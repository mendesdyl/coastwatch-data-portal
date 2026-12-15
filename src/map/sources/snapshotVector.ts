// "snapshot-vector": a vector file the scheduled Action mirrors into public/snapshots/ because its origin
// (NDBC, NHC, OSPO fire) sends no CORS headers. Date-independent. When the file is missing the layer
// is "unavailable": the layer list disables it with a reason and, if it's switched on anyway
// (e.g. from a shared link), the status bar says so. Never fetches the origin host.
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import type { LayerConfig, SnapshotVectorSource } from "../../core/types";
import { registerAvailability } from "../../services/availability";
import type { SnapshotClient } from "../../services/snapshots";
import { registerLayerFactory } from "../registry";
import { applySymbol, fetchBytes, layerLabel, symbolStyle } from "./vectorShared";

type SnapCfg = LayerConfig & { source: SnapshotVectorSource };

export const MISSING = "The scheduled snapshot for this feed has not been generated yet.";

/** Null when the snapshot file exists (HEAD, and not an HTML fallback page). */
export async function snapshotMissing(snapshots: SnapshotClient, file: string): Promise<string | null> {
  try {
    const res = await fetch(snapshots.url(file), { method: "HEAD" });
    if (!res.ok) return MISSING;
    if ((res.headers.get("content-type") ?? "").includes("text/html")) return MISSING;
    return null;
  } catch {
    return MISSING;
  }
}

registerAvailability("snapshot-vector", (cfg, env) =>
  snapshotMissing(env.snapshots, (cfg as SnapCfg).source.file),
);

registerLayerFactory("snapshot-vector", (cfg, inst, _state, ctx) => {
  const c = cfg as SnapCfg;
  const src = c.source;
  const title = layerLabel(c);
  const source = new VectorSource();
  const layer = new VectorLayer({
    source,
    style: symbolStyle(src.symbol),
    ...(c.minZoom != null ? { minZoom: c.minZoom } : {}),
    ...(c.maxZoom != null ? { maxZoom: c.maxZoom } : {}),
  });
  const ctl = new AbortController();
  ctx.status({ level: "busy", text: `Loading ${title}…`, uid: inst.uid });
  void (async () => {
    try {
      const bytes = await fetchBytes(ctx.snapshots.url(src.file), ctl.signal);
      const { kmlText, parseGeoJson, parseKml } = await import("./vectorParse");
      const features =
        src.format === "geojson" ? parseGeoJson(new TextDecoder().decode(bytes)) : parseKml(kmlText(bytes));
      if (ctl.signal.aborted) return;
      applySymbol(features, src.symbol);
      source.addFeatures(features);
      ctx.clearStatus?.(inst.uid);
    } catch {
      if (ctl.signal.aborted) return;
      ctx.status({ level: "error", text: `${title}: unavailable. ${MISSING}`, uid: inst.uid });
    }
  })();
  return {
    layer,
    update() {},
    dispose() {
      ctl.abort();
      ctx.clearStatus?.(inst.uid);
      source.dispose();
    },
  };
});
