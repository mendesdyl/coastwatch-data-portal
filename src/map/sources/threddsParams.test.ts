import { describe, expect, it } from "vitest";
import appJson from "../../../public/config/app.json";
import gridded from "../../../public/config/layers/gridded.json";
import type { AppConfig, AppState, LayerConfig, LayerInstance } from "../../core/types";
import {
  fileName,
  getMapParams,
  getMapUrl,
  datedPart,
  legendUrlFor,
  effectiveStyle,
  supportsOutsideRange,
  activeCrop,
  getCropMaskParams,
  wmsStyleNames,
} from "./threddsParams";

/** A config with no host dialects: the style and palette names pass through. */
const plain: Pick<AppConfig, "hosts"> = { hosts: {} };
const shipped = appJson as unknown as AppConfig;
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
    const p = getMapParams(cfg, inst(), datedPart(cfg.source, undefined, state("2026-12-12")), plain);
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
    const p = getMapParams(cfg, i, null, plain);
    expect(p["STYLES"]).toBe("boxfill/greyscale");
    expect(p["COLORSCALERANGE"]).toBe("280,300.5");
  });
  it("log scale sets LOGSCALE=true; linear drops a passthrough LOGSCALE", () => {
    const logLayer = layers.find((l) => l.source.type === "thredds-wms" && l.style?.scale === "log");
    expect(logLayer).toBeDefined();
    const c = logLayer as ReturnType<typeof byId>;
    expect(getMapParams(c, inst(), null, plain)["LOGSCALE"]).toBe("true");
    expect(getMapParams(c, inst({ scale: "linear" }), null, plain)["LOGSCALE"]).toBeUndefined();
    expect(getMapParams(cfg, inst({ scale: "log" }), null, plain)["LOGSCALE"]).toBe("true");
  });
  it("aggregation layers send TIME from the time engine", () => {
    const agg = layers.find(
      (l) => l.source.type === "thredds-wms" && ["N", "S", "T"].includes(l.source.time.code),
    );
    const c = agg as ReturnType<typeof byId>;
    const p = getMapParams(c, inst(), datedPart(c.source, undefined, state("2026-12-12")), plain);
    expect(p["TIME"]).toMatch(/^\d{4}-\d{2}-\d{2}T12:00:00Z$/);
  });
  it("barb layers use the barb style syntax", () => {
    const c = byId("nceiblendwindb");
    expect(getMapParams(c, inst(), null, plain)["STYLES"]).toBe("barb/greyscale");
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
      legendUrlFor(cfg, inst({ palette: "greyscale", range: [280, 290] }), state("2026-12-12"), plain)!,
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
    const u = new URL(legendUrlFor(cfg, inst(), state("2026-12-12"), plain)!);
    expect(u.searchParams.get("PALETTE")).toBe("Rainbow");
    expect(u.searchParams.get("COLORSCALERANGE")).toBe("271,310");
    const v = new URL(legendUrlFor(cfg, inst({ scale: "log" }), state("2026-12-12"), plain)!);
    expect(v.searchParams.get("LOGSCALE")).toBe("true");
  });
  it("falls back to the dated data file when the config has no legend URL", () => {
    const noLegend = layers.find(
      (l) => l.source.type === "thredds-wms" && !l.legend && l.source.time.code !== "f",
    );
    if (!noLegend) return;
    const u = new URL(legendUrlFor(noLegend, inst(), state("2026-12-12"), plain)!);
    expect(u.searchParams.get("REQUEST")).toBe("GetLegendGraphic");
    expect(u.searchParams.get("LAYER")).toBe((noLegend.source as { layer: string }).layer);
    expect(u.searchParams.get("BGCOLOR")).toBe("0xFFFFFF");
    expect(u.searchParams.get("TRANSPARENT")).toBeNull();
  });
});

describe("outside the range params", () => {
  const cfg = byId("ghrsst-blended-ospo");
  const hosts = (outsideRange?: boolean) =>
    ({
      hosts: {
        "coastwatch.noaa.gov": { cors: false, ...(outsideRange === undefined ? {} : { outsideRange }) },
      },
    }) as Pick<AppConfig, "hosts">;
  const dated = datedPart(cfg.source, undefined, state("2026-12-12"));
  it("sends nothing by default, so tiles are unchanged", () => {
    const p = getMapParams(cfg, inst(), dated, hosts(true));
    expect(p["BELOWMINCOLOR"]).toBeUndefined();
    expect(p["ABOVEMAXCOLOR"]).toBeUndefined();
    const dd = inst({ outside: { below: "default", above: "default" } });
    expect(getMapParams(cfg, dd, dated, hosts(true))).toEqual(getMapParams(cfg, inst(), dated, plain));
  });
  it("sends only the sides that differ from the server default", () => {
    const p = getMapParams(
      cfg,
      inst({ outside: { below: "transparent", above: "default" } }),
      dated,
      hosts(true),
    );
    expect(p["BELOWMINCOLOR"]).toBe("transparent");
    expect(p["ABOVEMAXCOLOR"]).toBeUndefined();
    const q = getMapParams(cfg, inst({ outside: { below: "extend", above: "extend" } }), dated, hosts(true));
    expect([q["BELOWMINCOLOR"], q["ABOVEMAXCOLOR"]]).toEqual(["extend", "extend"]);
  });
  it("sends nothing for hosts that are not flagged or not listed", () => {
    const i = inst({ outside: { below: "extend", above: "extend" } });
    expect(getMapParams(cfg, i, dated, hosts(false))["BELOWMINCOLOR"]).toBeUndefined();
    expect(getMapParams(cfg, i, dated, hosts())["ABOVEMAXCOLOR"]).toBeUndefined();
    expect(getMapParams(cfg, i, dated, plain)["ABOVEMAXCOLOR"]).toBeUndefined();
  });
  it("the config default applies when the instance has no setting", () => {
    const c = { ...cfg, style: { ...cfg.style!, outside: { above: "extend" as const } } } as typeof cfg;
    expect(getMapParams(c, inst(), dated, hosts(true))["ABOVEMAXCOLOR"]).toBe("extend");
  });
  it("legend URLs never carry them", () => {
    const u = legendUrlFor(
      cfg,
      inst({ outside: { below: "extend", above: "extend" } }),
      state("2026-12-12"),
      plain,
    )!;
    expect(u).not.toMatch(/BELOWMINCOLOR|ABOVEMAXCOLOR/);
  });
  it("supportsOutsideRange follows the host flag, and only for thredds-wms", () => {
    expect(supportsOutsideRange(cfg, hosts(true))).toBe(true);
    expect(supportsOutsideRange(cfg, hosts(false))).toBe(false);
    expect(supportsOutsideRange(cfg, hosts())).toBe(false);
    expect(
      supportsOutsideRange({ ...cfg, source: { type: "kml" } } as unknown as LayerConfig, hosts(true)),
    ).toBe(false);
  });
  it("the shipped app.json flags exactly the probed hosts", async () => {
    const app = (await import("../../../public/config/app.json")).default as unknown as AppConfig;
    expect(supportsOutsideRange(cfg, app)).toBe(true);
    const ncei = layers.find(
      (l) => l.source.type === "thredds-wms" && l.source.base.includes("www.ncei.noaa.gov"),
    )!;
    expect(supportsOutsideRange(ncei, app)).toBe(false);
  });
});

describe("crop mask request", () => {
  const cfg = byId("ghrsst-blended-ospo");
  const app = { hosts: { "coastwatch.noaa.gov": { cors: false, outsideRange: true } } };
  const dated = datedPart(cfg.source, undefined, state("2026-12-12"));
  it("same file, layer and styles; window as colour range; transparent outside", () => {
    const i = inst({ palette: "greyscale", crop: [290, 300] });
    const colour = getMapParams(cfg, i, dated, app);
    const mask = getCropMaskParams(cfg, i, dated, [290, 300], app);
    expect(colour["COLORSCALERANGE"]).toBe("271,310");
    expect(mask).toMatchObject({
      LAYERS: colour["LAYERS"],
      STYLES: "boxfill/greyscale",
      COLORSCALERANGE: "290,300",
      BELOWMINCOLOR: "transparent",
      ABOVEMAXCOLOR: "transparent",
    });
    expect(mask["TIME"]).toBe(colour["TIME"]);
  });
  it("uses the same scale flag (log)", () => {
    const logLayer = layers.find((l) => l.source.type === "thredds-wms" && l.style?.scale === "log");
    if (!logLayer) return;
    const l = logLayer as typeof cfg;
    expect(getCropMaskParams(l, inst(), null, [1, 2], app)["LOGSCALE"]).toBe("true");
    expect(getCropMaskParams(cfg, inst({ scale: "log" }), null, [290, 300], app)["LOGSCALE"]).toBe("true");
    expect(getCropMaskParams(cfg, inst(), null, [290, 300], app)["LOGSCALE"]).toBeUndefined();
  });
  it("activeCrop needs outsideRange on the host and a window inside the range", () => {
    expect(activeCrop(cfg, inst({ crop: [290, 300] }), app)).toEqual([290, 300]);
    expect(activeCrop(cfg, inst({ crop: [260, 300] }), app)).toEqual([271, 300]);
    expect(
      activeCrop(cfg, inst({ crop: [290, 300] }), { hosts: { "coastwatch.noaa.gov": { cors: false } } }),
    ).toBeNull();
    expect(activeCrop(cfg, inst(), app)).toBeNull();
    expect(activeCrop(cfg, inst({ range: [280, 285], crop: [290, 300] }), app)).toBeNull();
  });
});

describe("a server that works in other units", () => {
  const kelvin = byId("ghrsst-blended-ospo");
  const cfg = { ...kelvin, source: { ...kelvin.source, units: { offset: 273.15 } } };
  it("asks for the colour range and the crop window in the server's units", () => {
    const i = inst({ range: [273.15, 310.5] });
    expect(getMapParams(cfg, i, null, plain)["COLORSCALERANGE"]).toBe("0,37.35");
    expect(getCropMaskParams(cfg, i, null, [283.15, 293.15], plain)["COLORSCALERANGE"]).toBe("10,20");
  });
});

describe("host style dialects (app.json wmsStyles)", () => {
  const cfg = byId("ghrsst-blended-ospo");
  const barb = byId("metop-bwindbas");
  const dated = datedPart(cfg.source, undefined, state("2026-12-12"));

  it("translates style and palette for a host with a dialect", () => {
    expect(getMapParams(cfg, inst(), dated, shipped)["STYLES"]).toBe("default-scalar/x-Rainbow");
    expect(getMapParams(cfg, inst({ palette: "cmocean_deep" }), dated, shipped)["STYLES"]).toBe(
      "default-scalar/CMOCEAN_deep",
    );
    expect(getMapParams(cfg, inst({ palette: "crw_sst" }), dated, shipped)["STYLES"]).toBe(
      "default-scalar/CRW_sst",
    );
  });
  it("translates barb and vector prefixes", () => {
    expect(getMapParams(barb, inst(), null, shipped)["STYLES"]).toBe("vector_wind_barbs/greyscale");
    expect(barb.source.layer).toBe("u_wind:v_wind-group");
    expect(wmsStyleNames(barb.source.base, "vector", "alg", shipped).style).toBe("vector_arrows");
  });
  it("keeps our names on a host without a dialect (AOML)", () => {
    const aoml = byId("seascapes8");
    expect(getMapParams(aoml, inst(), null, shipped)["STYLES"]).toBe("boxfill/seascapes");
  });
  it("passes an unlisted palette through", () => {
    expect(getMapParams(cfg, inst({ palette: "alg2" }), dated, shipped)["STYLES"]).toBe(
      "default-scalar/alg2",
    );
  });
  it("translates the legend URL by the legend file's host", () => {
    const u = new URL(legendUrlFor(cfg, inst(), state("2026-12-12"), shipped)!);
    expect(u.searchParams.get("PALETTE")).toBe("x-Rainbow");
    expect(u.searchParams.get("STYLES")).toBe("default-scalar/x-Rainbow");
    const w = new URL(legendUrlFor(barb, inst(), state("2026-12-12"), shipped)!);
    expect(w.searchParams.get("STYLES")).toBe("default-scalar/greyscale");
  });
  it("translates the crop mask request the same way", () => {
    const mask = getCropMaskParams(cfg, inst(), dated, [290, 300], shipped);
    expect(mask["STYLES"]).toBe("default-scalar/x-Rainbow");
  });
  it("lists a server name for every one of our palettes that the host does not have", () => {
    const names = shipped.hosts["coastwatch.noaa.gov"]!.wmsStyles!.palettes!;
    for (const l of layers) {
      if (l.source.type !== "thredds-wms" || !l.source.base.includes("//coastwatch.noaa.gov/")) continue;
      const p = l.style?.palette;
      if (p && /^(cmocean_|crw_|rainbow$|Rainbow$|gmt$|turtlewatch2$)/.test(p)) {
        expect(names[p], l.id).toBeDefined();
      }
    }
  });
});
