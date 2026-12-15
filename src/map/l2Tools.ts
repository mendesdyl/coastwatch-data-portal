// Map side of the L1/L2 spatial search: draw a point or polygon (OL Draw interactions, which the
// map-click tools yield to while active), show the search shape and one granule footprint.
import type OlMap from "ol/Map";
import Draw from "ol/interaction/Draw";
import Feature from "ol/Feature";
import Point from "ol/geom/Point";
import Polygon from "ol/geom/Polygon";
import VectorLayer from "ol/layer/Vector";
import VectorSource from "ol/source/Vector";
import { Circle as CircleStyle, Fill, Stroke, Style } from "ol/style";
import { fromLonLat, toLonLat } from "ol/proj";
import { closeRing, validLonLat, wrapLon, type L2Shape } from "../services/l2search";
import type { MapApi } from "./createMap";

export interface L2Tools {
  /** Draw a point or polygon; `onDone` gets it in lon/lat. Esc cancels. Replaces a drawing in progress. */
  draw(type: "point" | "polygon", onDone: (s: L2Shape) => void, onCancel?: () => void): void;
  cancelDraw(): void;
  isDrawing(): boolean;
  /** Show the search shape, or remove it (null). */
  showShape(s: L2Shape | null): void;
  /** Show a granule footprint (rings of lon/lat) and zoom to it, or remove it (null). */
  showFootprint(rings: [number, number][][] | null): void;
}

const cache = new WeakMap<OlMap, L2Tools>();

const shapeStyle = new Style({
  stroke: new Stroke({ color: "#ffd34d", width: 3 }),
  fill: new Fill({ color: "rgba(255, 211, 77, 0.18)" }),
  image: new CircleStyle({
    radius: 7,
    fill: new Fill({ color: "#ffd34d" }),
    stroke: new Stroke({ color: "#1b1b1b", width: 2 }),
  }),
});
const footprintStyle = new Style({
  stroke: new Stroke({ color: "#33e0ff", width: 3, lineDash: [10, 6] }),
  fill: new Fill({ color: "rgba(51, 224, 255, 0.12)" }),
});

export function l2Tools(api: MapApi): L2Tools {
  const known = cache.get(api.map);
  if (known) return known;
  const map = api.map;
  const mk = (role: string, zIndex: number, style: Style) => {
    const source = new VectorSource();
    map.addLayer(new VectorLayer({ source, zIndex, style, properties: { role } }));
    return source;
  };
  const shapes = mk("l2-shape", 910, shapeStyle);
  const footprints = mk("l2-footprint", 905, footprintStyle);
  let active: { stop: () => void } | null = null;
  const proj = () => map.getView().getProjection();

  const tools: L2Tools = {
    draw(type, onDone, onCancel) {
      tools.cancelDraw();
      const draw = new Draw({ type: type === "point" ? "Point" : "Polygon" });
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") {
          tools.cancelDraw();
          onCancel?.();
        }
      };
      const stop = () => {
        map.removeInteraction(draw);
        document.removeEventListener("keydown", onKey, true);
        map.getTargetElement()?.style.removeProperty("cursor");
        active = null;
      };
      draw.on("drawend", (e) => {
        const g = e.feature.getGeometry();
        // Remove after the event so OL finishes its own cleanup first.
        setTimeout(stop, 0);
        if (g instanceof Point) {
          const [lon = 0, lat = 0] = toLonLat(g.getCoordinates(), proj());
          onDone({ type: "point", lon: wrapLon(lon), lat });
        } else if (g instanceof Polygon) {
          const ring = (g.getCoordinates()[0] ?? []).map((c): [number, number] => {
            const [lon = 0, lat = 0] = toLonLat(c, proj());
            return [wrapLon(lon), lat];
          });
          onDone({ type: "polygon", ring: closeRing(ring) });
        }
      });
      map.addInteraction(draw);
      document.addEventListener("keydown", onKey, true);
      map.getTargetElement()?.style.setProperty("cursor", "crosshair");
      active = { stop };
    },
    cancelDraw() {
      active?.stop();
    },
    isDrawing: () => active !== null,
    showShape(s) {
      shapes.clear();
      if (!s) return;
      if (s.type === "point") {
        if (!validLonLat(s.lon, s.lat)) return;
        shapes.addFeature(new Feature(new Point(fromLonLat([s.lon, s.lat], proj()))));
      } else {
        shapes.addFeature(new Feature(new Polygon([s.ring.map((c) => fromLonLat(c, proj()))])));
      }
    },
    showFootprint(rings) {
      footprints.clear();
      if (!rings?.length) return;
      for (const r of rings)
        footprints.addFeature(new Feature(new Polygon([r.map((c) => fromLonLat(c, proj()))])));
      const ext = footprints.getExtent();
      if (ext && ext.every(Number.isFinite))
        map.getView().fit(ext, { size: map.getSize(), padding: [40, 40, 40, 40], maxZoom: 8, duration: 300 });
    },
  };
  cache.set(map, tools);
  return tools;
}
