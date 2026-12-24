import type TileLayer from "ol/layer/Tile";
import type TileArcGISRest from "ol/source/TileArcGISRest";
import { get as getProjection } from "ol/proj";
import { describe, expect, it, vi } from "vitest";
import app from "../../../public/config/app.json";
import gridded from "../../../public/config/layers/gridded.json";
import { addLayer } from "../../core/actions";
import type { AppConfig, AppState, LayerConfig, LayerInstance } from "../../core/types";
import { millis } from "../../time/engine";
import { getLayerFactory, type LayerContext } from "../registry";
import { serviceRoot } from "./arcgisImage";
import "./index";

const special = (gridded.layers as unknown as LayerConfig[]).filter(
  (l) => l.exclusiveGroup === "special-imagery",
);
const nnvl = special.find((l) => l.source.type === "arcgis-image" && l.status === "active")!;
const ctx = (): LayerContext =>
  ({ app: app as unknown as AppConfig, status: vi.fn(), clearStatus: vi.fn(), snapshots: {} }) as never;
const st = (date: string) => ({ date, time: null }) as unknown as AppState;
const mk = (id: string): LayerInstance => ({ uid: `u-${id}`, id, opacity: 1, visible: true });

describe("arcgis-image factory (special imagery)", () => {
  it("strips the export endpoint so OpenLayers can add it", () => {
    expect(serviceRoot("https://h/x/ImageServer/exportImage")).toBe("https://h/x/ImageServer");
    expect(serviceRoot("https://h/x/MapServer/export")).toBe("https://h/x/MapServer");
  });

  it("requests the selected date as epoch milliseconds and follows date changes", () => {
    const c = ctx();
    const h = getLayerFactory("arcgis-image")!(nnvl, mk(nnvl.id), st("2026-12-10"), c);
    const source = (h.layer as TileLayer<TileArcGISRest>).getSource()!;
    expect(source.getParams()["time"]).toBe(millis("2026-12-10"));
    expect(source.getParams()["f"]).toBe("image");
    h.update(mk(nnvl.id), st("2026-12-09"));
    expect(source.getParams()["time"]).toBe(millis("2026-12-09"));
  });

  it("continues across the date line", () => {
    const h = getLayerFactory("arcgis-image")!(nnvl, mk(nnvl.id), st("2026-12-10"), ctx());
    const source = (h.layer as TileLayer<TileArcGISRest>).getSource()!;
    expect(source.getWrapX()).toBe(true);
    // The column left of the map's edge is the last one of the world.
    const proj = getProjection("EPSG:3857")!;
    const url = source.getTileUrlFunction()(
      source.getTileCoordForTileUrlFunction([3, -1, 3], proj)!,
      1,
      proj,
    )!;
    const [w, , e] = new URL(url).searchParams.get("bbox")!.split(",").map(Number) as number[];
    expect(w).toBeCloseTo(15028131, -1);
    expect(e).toBeCloseTo(20037508, -1);
    h.dispose?.();
  });

  it("serves the night-lights layers from GIBS (the NGDC service is gone) in the exclusive radio group", () => {
    const dnb = special.filter((l) => l.source.type === "xyz-time");
    expect(dnb.map((l) => l.id).sort()).toEqual(["x-viirsdnb", "x-xviirsdnb"]);
    expect(dnb.map((l) => l.status).sort()).toEqual(["active", "ended"]);
    for (const l of dnb) expect((l.source as { url: string }).url).toContain("gibs.earthdata.nasa.gov/wmts/");
    expect(JSON.stringify(special)).not.toContain("NPP_VIIRS_DNB");
    expect(special.every((l) => l.exclusiveGroup === "special-imagery")).toBe(true);
    const lookup = (id: string) => special.find((l) => l.id === id);
    let s = addLayer({ layers: [], selected: null } as unknown as AppState, lookup, "x-viirsdnb");
    s = addLayer(s, lookup, nnvl.id);
    expect(s.layers.map((l) => l.id)).toEqual([nnvl.id]);
  });
});
