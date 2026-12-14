import type ImageLayer from "ol/layer/Image";
import type ImageArcGISRest from "ol/source/ImageArcGISRest";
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
    const source = (h.layer as ImageLayer<ImageArcGISRest>).getSource()!;
    expect(source.getParams()["time"]).toBe(millis("2026-12-10"));
    expect(source.getParams()["f"]).toBe("image");
    h.update(mk(nnvl.id), st("2026-12-09"));
    expect(source.getParams()["time"]).toBe(millis("2026-12-09"));
  });

  it("marks the NGDC night-lights layers unavailable and the radio group exclusive", () => {
    const dnb = special.filter((l) => l.status === "unavailable");
    expect(dnb.length).toBe(2);
    expect(special.every((l) => l.exclusiveGroup === "special-imagery")).toBe(true);
    const lookup = (id: string) => special.find((l) => l.id === id);
    let s = addLayer({ layers: [], selected: null } as unknown as AppState, lookup, dnb[0]!.id);
    s = addLayer(s, lookup, nnvl.id);
    expect(s.layers.map((l) => l.id)).toEqual([nnvl.id]);
  });
});
