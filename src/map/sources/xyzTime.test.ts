import type TileLayer from "ol/layer/Tile";
import type XYZ from "ol/source/XYZ";
import { describe, expect, it, vi } from "vitest";
import app from "../../../public/config/app.json";
import imagery from "../../../public/config/layers/imagery.json";
import { addLayer } from "../../core/actions";
import type { AppConfig, AppState, LayerConfig, LayerInstance } from "../../core/types";
import { getLayerFactory, type LayerContext } from "../registry";
import "./index";

const cfgs = imagery.layers as unknown as LayerConfig[];
const byId = (id: string) => cfgs.find((l) => l.id === id)!;
const ctx = (): LayerContext =>
  ({ app: app as unknown as AppConfig, status: vi.fn(), clearStatus: vi.fn(), snapshots: {} }) as never;
const st = (date: string, time: string | null = null) => ({ date, time }) as unknown as AppState;
const mk = (id: string): LayerInstance => ({ uid: `u-${id}`, id, opacity: 1, visible: true });
const build = (id: string, state: AppState, c = ctx()) => {
  const h = getLayerFactory("xyz-time")!(byId(id), mk(id), state, c);
  const source = (h.layer as TileLayer<XYZ>).getSource()!;
  return { h, source, c };
};
/** URL the source would request for the tile at [z, x, y]. */
const urlAt = (source: XYZ, z: number, x: number, y: number) =>
  source.getTileUrlFunction()([z, x, y], 1, source.getProjection()!);

describe("xyz-time factory", () => {
  it("is registered for every imagery layer's source type", () => {
    for (const c of cfgs) expect(getLayerFactory(c.source.type), c.id).toBeTypeOf("function");
  });

  it("reads EPSG:4326 512 px OCView tiles for the selected date, with CORS on the star host", () => {
    const { source } = build("tc-n20", st("2026-12-10"));
    expect(source.getProjection()?.getCode()).toBe("EPSG:4326");
    expect(source.getTileGrid()?.getTileSize(0)).toBe(512);
    expect(urlAt(source, 2, 3, 1)).toContain("/VIIRSJ1/truecolor/2026/20261210/2/1_3.png");
    expect((source as unknown as { crossOrigin: unknown }).crossOrigin).toBe("anonymous");
  });

  it("never sets crossOrigin for the non-CORS GOES host", () => {
    const { source } = build("tc-goes19", st("2026-12-14", "20:00"));
    expect((source as unknown as { crossOrigin: unknown }).crossOrigin).toBeNull();
    expect(urlAt(source, 1, 1, 0)).toBe(
      "https://oceanwatch.aoml.noaa.gov/GOES19_TRUECOLOR/20263482000/2/1/1.png",
    );
  });

  it("re-requests when the date changes, and for GOES when the time changes", () => {
    const { h, source } = build("tc-n20", st("2026-12-10"));
    const before = urlAt(source, 1, 0, 0);
    h.update(mk("tc-n20"), st("2026-12-09"));
    expect(urlAt(source, 1, 0, 0)).toContain("/20261209/");
    expect(urlAt(source, 1, 0, 0)).not.toBe(before);

    const g = build("tc-goes18", st("2026-12-14", "20:00"));
    g.h.update(mk("tc-goes18"), st("2026-12-14", "20:10"));
    expect(urlAt(g.source, 1, 0, 0)).toContain("/20263482010/");
  });

  it("does not rebuild the tile URL for a time change on a daily layer", () => {
    const { h, source } = build("tc-n20", st("2026-12-10"));
    const spy = vi.spyOn(source, "setTileUrlFunction");
    h.update(mk("tc-n20"), st("2026-12-10", "13:00"));
    expect(spy).not.toHaveBeenCalled();
  });

  it("keeps 404 tiles silent: no error status, busy cleared", () => {
    const { source, c } = build("tc-n20", st("2026-12-10"));
    source.dispatchEvent("tileloadstart");
    source.dispatchEvent("tileloadstart");
    source.dispatchEvent("tileloaderror");
    source.dispatchEvent("tileloaderror");
    expect(c.status).toHaveBeenCalledTimes(1);
    expect(c.status).toHaveBeenCalledWith(expect.objectContaining({ level: "busy" }));
    expect(c.status).not.toHaveBeenCalledWith(expect.objectContaining({ level: "error" }));
    expect(c.clearStatus).toHaveBeenCalledTimes(1);
  });
});

describe("imagery radio group", () => {
  const lookup = (id: string) => cfgs.find((l) => l.id === id);
  const base = { layers: [], selected: null } as unknown as AppState;

  it("keeps one active layer: adding another turns the first off", () => {
    let s = addLayer(base, lookup, "tc-n20");
    s = addLayer(s, lookup, "tc-goes19");
    expect(s.layers.map((l) => l.id)).toEqual(["tc-goes19"]);
    s = addLayer(s, lookup, "landmask");
    expect(s.layers.map((l) => l.id)).toEqual(["landmask"]);
  });

  it("every layer in the group shares one exclusiveGroup", () => {
    expect(new Set(cfgs.map((l) => l.exclusiveGroup))).toEqual(new Set(["imagery"]));
  });
});
