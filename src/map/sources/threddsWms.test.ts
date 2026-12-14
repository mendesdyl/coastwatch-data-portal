import { describe, expect, it, vi } from "vitest";
import app from "../../../public/config/app.json";
import gridded from "../../../public/config/layers/gridded.json";
import type { AppConfig, AppState, LayerConfig, LayerInstance } from "../../core/types";
import { getLayerFactory, type LayerContext } from "../registry";
import "./index";

const layers = (gridded.layers as unknown as LayerConfig[]).filter((l) => l.source.type === "thredds-wms");
const ctx = (): LayerContext =>
  ({ app: app as unknown as AppConfig, status: vi.fn(), clearStatus: vi.fn(), snapshots: {} }) as never;
const st = (date: string) => ({ date, time: null }) as unknown as AppState;
const mk = (id: string): LayerInstance => ({ uid: `u-${id}`, id, opacity: 1, visible: true });

describe("thredds-wms factory", () => {
  it("is registered, so no layer reports 'no renderer'", () => {
    expect(getLayerFactory("thredds-wms")).toBeTypeOf("function");
  });

  it("builds a Web Mercator TileWMS without crossOrigin for the non-CORS NOAA host", () => {
    const cfg = layers.find((l) => l.id === "sla")!;
    const h = getLayerFactory("thredds-wms")!(cfg, mk("sla"), st("2026-12-01"), ctx());
    const source = (h.layer as unknown as { getSource(): import("ol/source/TileWMS").default }).getSource();
    expect(source.getProjection()?.getCode()).toBe("EPSG:3857");
    expect(source.getUrls()?.[0]).toContain(
      "/thredds/wms/AltimetryBlendedGlobal/2026/rads_global_nrt_sla_20261201_20261202",
    );
    expect(source.getParams()).toMatchObject({ LAYERS: "sla", VERSION: "1.3.0" });
    expect(source.getParams()["COLORSCALERANGE"]).toMatch(/^-?[\d.]+,-?[\d.]+$/);
    expect((source as unknown as { crossOrigin_: unknown }).crossOrigin_ ?? null).toBeNull();
  });

  it("re-points every layer at the new date on update and reports nothing", () => {
    for (const cfg of layers.filter((l) => l.status !== "ended")) {
      const c = ctx();
      const h = getLayerFactory("thredds-wms")!(cfg, mk(cfg.id), st("2026-12-01"), c);
      const source = (h.layer as unknown as { getSource(): import("ol/source/TileWMS").default }).getSource();
      const before = [source.getUrls()?.[0], source.getParams()["TIME"]].join("|");
      h.update(mk(cfg.id), st("2025-06-20"));
      const after = [source.getUrls()?.[0], source.getParams()["TIME"]].join("|");
      if (cfg.source.type === "thredds-wms" && cfg.source.time.code !== "f")
        expect(after, cfg.id).not.toBe(before);
      expect(c.status).not.toHaveBeenCalledWith(expect.objectContaining({ level: "error" }));
    }
  });
});
