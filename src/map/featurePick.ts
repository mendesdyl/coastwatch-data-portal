// Picking a record from a pickable point layer (a layer with the `pickLayerId` property, see
// sources/snapshotPoints.ts) by clicking it. Ignored while a drawing tool is active.
import type OlMap from "ol/Map";
import type { FeatureLike } from "ol/Feature";
import { toLonLat } from "ol/proj";
import type { LonLat } from "../core/types";
import type { MapApi } from "./createMap";
import { drawingActive } from "./pointQuery";

export interface PickedRecord {
  layerId: string;
  /** Feature id (the record's id field). */
  id: string;
  properties: Record<string, unknown>;
}

/** The pickable record under a pixel, if any (a few pixels of tolerance for fingers). */
export function recordAtPixel(map: OlMap, pixel: number[]): PickedRecord | null {
  let found: PickedRecord | null = null;
  map.forEachFeatureAtPixel(
    pixel,
    (f: FeatureLike, layer) => {
      const layerId = layer?.get("pickLayerId") as string | undefined;
      if (!layerId || f.getId() === undefined) return undefined;
      const { geometry: _g, ...properties } = f.getProperties();
      found = { layerId, id: String(f.getId()), properties };
      return true;
    },
    { hitTolerance: 6, layerFilter: (l) => Boolean(l.get("pickLayerId")) && l.getVisible() },
  );
  return found;
}

/** Calls `fn` for a click on a pickable record. Returns an unsubscribe. */
export function onRecordPick(api: MapApi, fn: (r: PickedRecord) => void): () => void {
  const map = api.map;
  let drawingAtClick = false;
  const onClick = () => {
    drawingAtClick = drawingActive(map);
  };
  const onSingle = (e: { pixel: number[] }) => {
    if (drawingAtClick || drawingActive(map)) return;
    const r = recordAtPixel(map, e.pixel);
    if (r) fn(r);
  };
  map.on("click", onClick);
  map.on("singleclick", onSingle);
  return () => {
    map.un("click", onClick);
    map.un("singleclick", onSingle);
  };
}

export const lonLatOfCoordinate = (c: number[]): LonLat => toLonLat(c) as LonLat;
