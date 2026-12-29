import { describe, expect, it } from "vitest";
import {
  chainLength,
  chainOrder,
  covers,
  isRepainted,
  layerVia,
  nextIndex,
  primaryIndex,
  serviceOf,
} from "./sourceChain";
import type { AppConfig, LayerConfig, ServiceConfig } from "./types";

const time = { code: "d", step: "P1D" };
const cfg: LayerConfig = {
  id: "sst",
  title: "SST",
  group: "sst",
  kind: "data",
  status: "active",
  attribution: "NOAA",
  legend: { url: "https://a.example/legend.png" },
  style: { palette: "p", min: 0, max: 1, scale: "linear", sliderMin: 0, sliderMax: 1, units: "K" },
  source: {
    type: "thredds-wms",
    base: "https://a.example/wms/",
    layer: "sst",
    params: {},
    styleSyntax: "boxfill",
    time,
  },
  fallbacks: [
    {
      service: "ended",
      product: "Old",
      end: "2020-01-01",
      source: {
        type: "xyz-time",
        url: "https://b.example/{z}",
        projection: "EPSG:3857",
        tileSize: 256,
        minZoom: 0,
        maxZoom: 7,
      },
    },
    {
      service: "gibs",
      product: "MUR",
      start: "2002-06-01",
      attribution: "NASA",
      source: {
        type: "gibs-wmts",
        url: "https://c.example/{z}",
        layer: "MUR",
        maxZoom: 7,
        colormap: "https://c.example/c.xml",
        time,
      },
    },
  ],
};

describe("source chain", () => {
  it("counts the layer's own source and its fallbacks", () => {
    expect(chainLength(cfg)).toBe(3);
    expect(chainLength({ ...cfg, fallbacks: undefined } as unknown as LayerConfig)).toBe(1);
  });

  it("skips services that do not cover the date", () => {
    expect(covers(cfg, 0, "1990-01-01")).toBe(true);
    expect(nextIndex(cfg, 0, "2026-01-01")).toBe(2);
    expect(nextIndex(cfg, 0, "2010-01-01")).toBe(1);
    expect(nextIndex(cfg, 0, "2001-01-01")).toBe(1);
    expect(nextIndex(cfg, 1, "2001-01-01")).toBeNull();
    expect(nextIndex(cfg, 2, "2026-01-01")).toBeNull();
  });

  it("keeps the layer's identity and palette but uses the fallback's source and credit", () => {
    const via = layerVia(cfg, 2);
    expect(via).toMatchObject({ id: "sst", style: cfg.style, service: "gibs", attribution: "NASA" });
    expect(via.source.type).toBe("gibs-wmts");
    expect(via.legend).toBeUndefined();
    expect(cfg.legend).toBeDefined();
    expect(layerVia(cfg, 2)).toBe(via);
    expect(layerVia(cfg, 0)).toBe(cfg);
  });

  it("takes version and data type from the product drawing", () => {
    const own: LayerConfig = {
      ...cfg,
      version: "2.8",
      dataType: "NRT",
      fallbacks: [cfg.fallbacks![0]!, { ...cfg.fallbacks![1]!, version: "4.1", dataType: "STD" }],
    };
    expect(layerVia(own, 2)).toMatchObject({ version: "4.1", dataType: "STD" });
    const bare = layerVia(own, 1);
    expect(bare).not.toHaveProperty("version");
    expect(bare).not.toHaveProperty("dataType");
    expect(own.version).toBe("2.8");
  });

  it("knows which services are painted in the layer's own palette", () => {
    expect(isRepainted(layerVia(cfg, 2).source)).toBe(true);
    expect(isRepainted(cfg.source)).toBe(false);
    const cmems = { type: "cmems-wmts" as const, url: "https://d.example", layer: "a/b/c", maxZoom: 7, time };
    expect(isRepainted(cmems)).toBe(true);
    expect(isRepainted({ ...cmems, vector: true })).toBe(false);
  });

  it("names the service from the layer, else from its host", () => {
    const svc = (id: string): ServiceConfig => ({ id, name: id, url: "https://x.example" });
    const config = {
      app: { hosts: { "a.example": { cors: false, service: "thredds" } } } as unknown as AppConfig,
      services: new Map([svc("thredds"), svc("gibs")].map((s) => [s.id, s])),
    };
    expect(serviceOf(config, cfg)?.id).toBe("thredds");
    expect(serviceOf(config, layerVia(cfg, 2))?.id).toBe("gibs");
    expect(serviceOf(config, layerVia(cfg, 1))).toBeNull();
  });
});

describe("chainOrder", () => {
  const layer = {
    id: "a",
    service: "own",
    source: {},
    fallbacks: ["cmems", "gibs", "other", "cmems"].map((service) => ({ service, product: "p", source: {} })),
  } as unknown as LayerConfig;
  const service = (id: string, speed?: number) => [id, { id, ...(speed ? { speed } : {}) }] as const;
  const config = {
    app: { hosts: {} },
    services: new Map([service("own"), service("gibs", 1), service("cmems", 2), service("other")]),
  } as never;

  it("is config order when nothing is chosen", () => {
    expect(chainOrder(layer, { config })).toEqual([0, 1, 2, 3, 4]);
  });

  it("puts every entry of the chosen provider first, then the rest in config order", () => {
    expect(chainOrder(layer, { config, provider: "cmems" })).toEqual([1, 4, 0, 2, 3]);
    expect(chainOrder(layer, { config, provider: "gibs", prefer: "fastest" })).toEqual([2, 0, 1, 3, 4]);
  });

  it("orders by speed with fastest, unranked after and in config order", () => {
    expect(chainOrder(layer, { config, prefer: "fastest" })).toEqual([2, 1, 4, 0, 3]);
  });

  it("ignores a provider the layer has not got", () => {
    expect(chainOrder(layer, { config, provider: "nope" })).toEqual([0, 1, 2, 3, 4]);
    expect(chainOrder(layer, { config, provider: "nope", prefer: "fastest" })).toEqual([2, 1, 4, 0, 3]);
  });

  it("walks an order, and finds the first position worth asking for a date", () => {
    const dated = {
      id: "b",
      source: {},
      fallbacks: [{ service: "gibs", product: "p", source: {}, start: "2020-01-01" }],
    } as unknown as LayerConfig;
    expect(nextIndex(dated, 1, "2026-01-01", [1, 0])).toBe(0);
    expect(primaryIndex(dated, [1, 0], "2026-01-01")).toBe(1);
    expect(primaryIndex(dated, [1, 0], "2010-01-01")).toBe(0);
    expect(primaryIndex(dated, [1, 0], "2026-01-01", (i) => i === 1)).toBe(0);
  });
});
