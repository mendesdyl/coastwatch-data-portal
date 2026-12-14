import { describe, expect, it } from "vitest";
import gridded from "../../../public/config/layers/gridded.json";
import type { AppState, LayerConfig, LayerInstance } from "../../core/types";
import { fileName, getMapParams, getMapUrl, datedPart, legendUrlFor, effectiveStyle } from "./threddsParams";

const layers = gridded.layers as unknown as LayerConfig[];
const byId = (id: string) => {
  const l = layers.find((x) => x.id === id);
  if (!l || l.source.type !== "thredds-wms") throw new Error(`missing ${id}`);
  return l as LayerConfig & { source: Extract<LayerConfig["source"], { type: "thredds-wms" }> };
};
const state = (date: string, time: string | null = null) =>
  ({ date, time }) as Pick<AppState, "date" | "time">;
const inst = (over: Partial<LayerInstance> = {}): LayerInstance => ({
  uid: "u1",
  id: "x",
  opacity: 1,
  visible: true,
  ...over,
});

describe("thredds GetMap URL and params", () => {
  const cfg = byId("ghrsst-blended-ospo");
  it("appends the dated file path to the base", () => {
    expect(getMapUrl(cfg.source, undefined, state("2026-12-12"))).toBe(
      "https://coastwatch.noaa.gov/thredds/wms/Blended/SST5km/Night/GHRSSTOSPO/2026/20261212000000-OSPO-L4_GHRSST-SSTfnd-Geo_Polar_Blended_Night-GLOB-v02.0-fv01.0.nc",
    );
  });
  it("a pinned instance date wins over the app date", () => {
    expect(getMapUrl(cfg.source, "2026-01-02", state("2026-12-12"))).toContain("/2026/20260102000000-");
  });
  it("uses config defaults for style", () => {
    const p = getMapParams(cfg, inst(), datedPart(cfg.source, undefined, state("2026-12-12")));
    expect(p).toMatchObject({
      LAYERS: "analysed_sst",
      VERSION: "1.3.0",
      STYLES: "boxfill/Rainbow",
      COLORSCALERANGE: "271,310",
      NUMCOLORBANDS: "215",
      TRANSPARENT: "true",
    });
    expect(p["LOGSCALE"]).toBeUndefined();
  });
  it("instance palette and range override the config", () => {
    const i = inst({ palette: "greyscale", range: [280, 300.5] });
    expect(effectiveStyle(cfg, i)).toEqual({ palette: "greyscale", range: [280, 300.5], scale: "linear" });
    const p = getMapParams(cfg, i, null);
    expect(p["STYLES"]).toBe("boxfill/greyscale");
    expect(p["COLORSCALERANGE"]).toBe("280,300.5");
  });
  it("log scale sets LOGSCALE=true; linear drops a passthrough LOGSCALE", () => {
    const logLayer = layers.find((l) => l.source.type === "thredds-wms" && l.style?.scale === "log");
    expect(logLayer).toBeDefined();
    const c = logLayer as ReturnType<typeof byId>;
    expect(getMapParams(c, inst(), null)["LOGSCALE"]).toBe("true");
    expect(getMapParams(c, inst({ scale: "linear" }), null)["LOGSCALE"]).toBeUndefined();
    expect(getMapParams(cfg, inst({ scale: "log" }), null)["LOGSCALE"]).toBe("true");
  });
  it("aggregation layers send TIME from the time engine", () => {
    const agg = layers.find(
      (l) => l.source.type === "thredds-wms" && ["N", "S", "T"].includes(l.source.time.code),
    );
    const c = agg as ReturnType<typeof byId>;
    const p = getMapParams(c, inst(), datedPart(c.source, undefined, state("2026-12-12")));
    expect(p["TIME"]).toMatch(/^\d{4}-\d{2}-\d{2}T12:00:00Z$/);
  });
  it("barb layers use the barb style syntax", () => {
    const c = byId("nceiblendwindb");
    expect(getMapParams(c, inst(), null)["STYLES"]).toBe("barb/greyscale");
  });
  it("derives a file name for the legend caption", () => {
    expect(fileName(cfg.source, undefined, state("2026-12-12"))).toMatch(/^20261212000000-OSPO/);
  });
  it("builds a URL for every thredds layer that has a file per date", () => {
    for (const l of layers) {
      if (l.source.type !== "thredds-wms") continue;
      const u = getMapUrl(l.source, undefined, state("2026-12-12"));
      if (l.source.time.code === "f") expect(u).toBeNull();
      else expect(u, l.id).toMatch(/^https:\/\//);
    }
  });
});

describe("thredds legend URL", () => {
  const cfg = byId("ghrsst-blended-ospo");
  it("adds palette, range and styles to the configured legend URL", () => {
    const u = new URL(
      legendUrlFor(cfg, inst({ palette: "greyscale", range: [280, 290] }), state("2026-12-12"))!,
    );
    expect(u.origin + u.pathname).toBe(
      "https://coastwatch.noaa.gov/thredds/wms/staticNetCDF_Test_Cases/colorbar_files/Blended_sst.nc",
    );
    expect(u.searchParams.get("REQUEST")).toBe("GetLegendGraphic");
    expect(u.searchParams.get("LAYER")).toBe("sst_analysis");
    expect(u.searchParams.get("PALETTE")).toBe("greyscale");
    expect(u.searchParams.get("STYLES")).toBe("boxfill/greyscale");
    expect(u.searchParams.get("COLORSCALERANGE")).toBe("280,290");
    expect(u.searchParams.get("NUMCOLORBANDS")).toBe("215");
    expect(u.searchParams.get("BGCOLOR")).toBe("0xFFFFFF");
    expect(u.searchParams.get("TRANSPARENT")).toBeNull();
    expect(u.searchParams.get("LEGEND_OPTIONS")).toBeNull();
    expect(u.searchParams.get("LOGSCALE")).toBeNull();
  });
  it("defaults to the config palette and range, and passes LOGSCALE for log", () => {
    const u = new URL(legendUrlFor(cfg, inst(), state("2026-12-12"))!);
    expect(u.searchParams.get("PALETTE")).toBe("Rainbow");
    expect(u.searchParams.get("COLORSCALERANGE")).toBe("271,310");
    const v = new URL(legendUrlFor(cfg, inst({ scale: "log" }), state("2026-12-12"))!);
    expect(v.searchParams.get("LOGSCALE")).toBe("true");
  });
  it("falls back to the dated data file when the config has no legend URL", () => {
    const noLegend = layers.find(
      (l) => l.source.type === "thredds-wms" && !l.legend && l.source.time.code !== "f",
    );
    if (!noLegend) return;
    const u = new URL(legendUrlFor(noLegend, inst(), state("2026-12-12"))!);
    expect(u.searchParams.get("REQUEST")).toBe("GetLegendGraphic");
    expect(u.searchParams.get("LAYER")).toBe((noLegend.source as { layer: string }).layer);
    expect(u.searchParams.get("BGCOLOR")).toBe("0xFFFFFF");
    expect(u.searchParams.get("TRANSPARENT")).toBeNull();
  });
});
