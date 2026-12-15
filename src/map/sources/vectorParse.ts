// KML, KMZ and GeoJSON text to OpenLayers features. Heavy (fflate, OL format readers), so callers
// load this module with `await import("./vectorParse")` when a file is actually being read.
import { unzipSync } from "fflate";
import type { Feature } from "ol";
import GeoJSON from "ol/format/GeoJSON";
import KML from "ol/format/KML";
import { looksLikeHtml } from "./vectorShared";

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

const PROJ = { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" } as const;

export function parseKml(text: string): Feature[] {
  if (looksLikeHtml(text)) throw new Error("not a KML file");
  return new KML({ extractStyles: true, showPointNames: false }).readFeatures(text, PROJ);
}

export function parseGeoJson(text: string): Feature[] {
  if (looksLikeHtml(text)) throw new Error("not a GeoJSON file");
  return new GeoJSON().readFeatures(text, PROJ);
}
