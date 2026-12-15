// Recognising ArcGIS REST service URLs (MapServer, FeatureServer, ImageServer) and building the query
// that reads a feature layer as GeoJSON. Pure.

export type ArcgisKind = "feature-layer" | "map-server" | "image-server";

export interface ArcgisTarget {
  kind: ArcgisKind;
  /** The service URL without a layer id, query or trailing slash. */
  serviceUrl: string;
  /** Layer id: required for a feature layer (0 when the URL named only the FeatureServer), optional for a MapServer. */
  layerId?: number;
  /** True when a FeatureServer URL named no layer and layer 0 was assumed. */
  assumedLayer?: boolean;
  title: string;
}

/** Classify an ArcGIS REST URL, or null when it is not one. `?f=json` style query strings are ignored. */
export function classifyArcgisUrl(input: string): ArcgisTarget | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const m = /^(.*\/([^/]+)\/(FeatureServer|MapServer|ImageServer))(?:\/(\d+))?\/?$/i.exec(u.pathname);
  if (!m) return null;
  const type = (m[3] as string).toLowerCase();
  const serviceUrl = `${u.origin}${m[1]}`;
  const layer = m[4] === undefined ? undefined : Number(m[4]);
  const name = decodeURIComponent(m[2] as string).replace(/_/g, " ");
  if (type === "featureserver")
    return {
      kind: "feature-layer",
      serviceUrl,
      layerId: layer ?? 0,
      ...(layer === undefined ? { assumedLayer: true } : {}),
      title: layer === undefined ? name : `${name} (layer ${layer})`,
    };
  if (type === "mapserver")
    return {
      kind: "map-server",
      serviceUrl,
      ...(layer !== undefined ? { layerId: layer } : {}),
      title: layer === undefined ? name : `${name} (layer ${layer})`,
    };
  return { kind: "image-server", serviceUrl, title: name };
}

/** Query URL for a feature layer: GeoJSON in lon/lat, optionally limited to a lon/lat box. */
export function featureQueryUrl(
  t: Pick<ArcgisTarget, "serviceUrl" | "layerId">,
  extent: [number, number, number, number] | null,
  maxRecords: number,
): string {
  const q = new URLSearchParams({
    f: "geojson",
    where: "1=1",
    outFields: "*",
    outSR: "4326",
    returnGeometry: "true",
    resultRecordCount: String(maxRecords),
  });
  if (extent) {
    q.set("geometry", extent.join(","));
    q.set("geometryType", "esriGeometryEnvelope");
    q.set("inSR", "4326");
    q.set("spatialRel", "esriSpatialRelIntersects");
  }
  return `${t.serviceUrl}/${t.layerId ?? 0}/query?${q.toString()}`;
}
