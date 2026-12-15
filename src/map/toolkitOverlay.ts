// What the Toolkit draws on the map besides its layers: a marker on the selected record, and its
// extent outline (Esri polyline paths), with a zoom to either.
import Feature from "ol/Feature";
import LineString from "ol/geom/LineString";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { fromLonLat } from "ol/proj";
import { Stroke, Style } from "ol/style";
import type { LonLat } from "../core/types";
import type { MapApi } from "./createMap";
import { pointQuery } from "./pointQuery";

export interface ToolkitOverlay {
  /** Mark (or clear, with null) the selected record. */
  select(lonLat: LonLat | null): void;
  /** Draw (or clear, with null) the extent outline and zoom to it. */
  showExtent(paths: LonLat[][] | null, style?: { stroke?: string; strokeWidth?: number }): void;
  /** Centre the view on a point at least at `zoom`. */
  flyTo(lonLat: LonLat, zoom: number): void;
}

const cache = new WeakMap<object, ToolkitOverlay>();

export function toolkitOverlay(api: MapApi): ToolkitOverlay {
  const known = cache.get(api.map);
  if (known) return known;
  const source = new VectorSource();
  const layer = new VectorLayer({ source, zIndex: 940, properties: { role: "toolkit-extent" } });
  api.map.addLayer(layer);
  const q = pointQuery(api);
  const o: ToolkitOverlay = {
    select: (p) => q.setMarker("toolkit", p),
    showExtent(paths, style) {
      source.clear();
      if (!paths?.length) return;
      layer.setStyle(
        new Style({
          stroke: new Stroke({ color: style?.stroke ?? "#ffd34d", width: style?.strokeWidth ?? 2 }),
        }),
      );
      for (const p of paths) source.addFeature(new Feature(new LineString(p.map((c) => fromLonLat(c)))));
      const extent = source.getExtent();
      const size = api.map.getSize();
      if (size && extent)
        api.map.getView().fit(extent, { size, padding: [60, 60, 60, 60], maxZoom: 13, duration: 300 });
    },
    flyTo(lonLat, zoom) {
      const view = api.map.getView();
      view.animate({ center: fromLonLat(lonLat), zoom: Math.max(view.getZoom() ?? 0, zoom), duration: 300 });
    },
  };
  cache.set(api.map, o);
  return o;
}
