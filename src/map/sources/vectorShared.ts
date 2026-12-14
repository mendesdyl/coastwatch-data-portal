// Shared by the vector families (kml, arcgis-featureserver, snapshot-vector): fetching bytes, unzipping
// KMZ, parsing KML/GeoJSON/EsriJSON into OpenLayers features, and config-driven symbols.
import { unzipSync } from "fflate";
import type { Feature } from "ol";
import GeoJSON from "ol/format/GeoJSON";
import KML from "ol/format/KML";
import { Circle as CircleStyle, Fill, Stroke, Style } from "ol/style";
import type { VectorSymbol } from "../../core/types";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`HTTP ${status} for ${url}`);
  }
}

export type Fetcher = typeof fetch;

export async function fetchBytes(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new HttpError(res.status, url);
  return new Uint8Array(await res.arrayBuffer());
}

const isZip = (b: Uint8Array) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b;

/** KML text from a KML or KMZ payload (detected by the zip signature, not the file name). */
export function kmlText(bytes: Uint8Array): string {
  if (!isZip(bytes)) return new TextDecoder().decode(bytes);
  const files = unzipSync(bytes);
  const names = Object.keys(files);
  const name = names.find((n) => n.toLowerCase() === "doc.kml") ?? names.find((n) => /\.kml$/i.test(n));
  if (!name) throw new Error("KMZ contains no .kml file");
  return new TextDecoder().decode(files[name]);
}

/** A page served in place of a missing file (dev servers fall back to index.html) is not data. */
export function looksLikeHtml(text: string): boolean {
  return /^\s*<(!doctype html|html)/i.test(text);
}

const PROJ = { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" } as const;

export function parseKml(text: string): Feature[] {
  if (looksLikeHtml(text)) throw new Error("not a KML file");
  return new KML({ extractStyles: true, showPointNames: false }).readFeatures(text, PROJ);
}

export function parseGeoJson(text: string): Feature[] {
  if (looksLikeHtml(text)) throw new Error("not a GeoJSON file");
  return new GeoJSON().readFeatures(text, PROJ);
}

/** Style from config; undefined leaves the KML's own styles (or OL's default) in charge. */
export function symbolStyle(symbol: VectorSymbol | undefined): Style | undefined {
  if (!symbol) return undefined;
  const stroke = symbol.stroke
    ? new Stroke({ color: symbol.stroke, width: symbol.strokeWidth ?? 1.5 })
    : undefined;
  const fill = symbol.fill ? new Fill({ color: symbol.fill }) : undefined;
  return new Style({
    stroke,
    fill,
    image: new CircleStyle({
      radius: symbol.radius ?? 4,
      fill: fill ?? new Fill({ color: symbol.stroke ?? "#0b5394" }),
      stroke: stroke ?? new Stroke({ color: "#ffffff", width: 1 }),
    }),
  });
}

/** When a config symbol is set it replaces the file's own styles. */
export function applySymbol(features: Feature[], symbol: VectorSymbol | undefined): void {
  if (symbol) for (const f of features) f.setStyle(null);
}

export const layerLabel = (cfg: { title: string; shortTitle?: string }) => cfg.shortTitle ?? cfg.title;
