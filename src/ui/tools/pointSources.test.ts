import { describe, expect, it } from "vitest";
import type { Config, LayerConfig, LayerFallback } from "../../core/types";
import { tempView } from "../../core/temperature";
import { blockLink, goneUids, intervalText, shownValue, sourceRows, tableValue } from "./pointSources";

const time = { code: "d", step: "P1D" };
const thredds = { type: "thredds-wms", base: "https://t.test/wms/", layer: "v", params: {}, time };
const gibs: LayerFallback = {
  service: "g",
  product: "MUR",
  start: "2020-01-01",
  source: { type: "gibs-wmts", url: "https://g.test/{z}", maxZoom: 7, time } as never,
};
const old: LayerFallback = { ...gibs, product: "Old", end: "2021-01-01", start: undefined };
const spare: LayerFallback = { service: "t2", product: "Spare WMS", source: thredds as never };

const cfg = {
  id: "x",
  title: "X",
  source: thredds,
  data: { timeseries: "https://e.test/erddap/griddap/abc.json?v%5B(SSSS):(EEEE)%5D%5B(PPPP)%5D%5B(GGGG)%5D" },
  fallbacks: [gibs, old, spare],
} as unknown as LayerConfig;

const config = {
  app: { hosts: { "e.test": { cors: false, jsonp: true } } },
  services: new Map([["g", { id: "g", name: "Gibs long", shortName: "GIBS", url: "https://g.test/" }]]),
} as unknown as Pick<Config, "app" | "services">;

const args = {
  config,
  cfg,
  inst: {},
  state: { date: "2026-12-10", time: null },
  lon: -68,
  lat: 38,
  relay: false,
  active: 0,
  lacks: () => false,
  newest: null,
};

describe("sourceRows", () => {
  it("lists the services covering the date, in chain order, with how each is read", () => {
    const rows = sourceRows(args);
    expect(rows.map((r) => [r.index, r.product, r.reader])).toEqual([
      [0, "Original product", "erddap"],
      [1, "MUR", "service"],
      [3, "Spare WMS", "none"],
    ]);
    expect(rows[0]!.url).toContain("/griddap/abc.json?v%5B(2026-12-10)");
    expect(rows[1]!.name).toBe("GIBS");
  });
  it("leaves out a service known to miss the day, but never the one on the map", () => {
    const lacks = (_c: LayerConfig, i: number) => i === 1;
    expect(sourceRows({ ...args, lacks }).map((r) => r.index)).toEqual([0, 3]);
    expect(sourceRows({ ...args, lacks, active: 1 }).map((r) => r.index)).toEqual([0, 1, 3]);
  });
  it("reads THREDDS through the relay when there is one", () => {
    expect(sourceRows({ ...args, relay: true }).map((r) => r.reader)).toEqual(["wms", "service", "wms"]);
  });
  it("asks ERDDAP for its newest date when its copy lags, and says which", () => {
    const [own] = sourceRows({ ...args, newest: "2026-12-08" });
    expect(own!.asOf).toBe("2026-12-08");
    expect(own!.url).toContain("(2026-12-08)");
  });
  it("cannot read an ERDDAP whose host is not marked jsonp", () => {
    const none = { ...config, app: { ...config.app, hosts: {} } };
    expect(sourceRows({ ...args, config: none })[0]!.reader).toBe("none");
  });
  it("reads a picture source's own ERDDAP, and knows a point outside its grid", () => {
    const axis = { min: -80, max: 80, step: 1 };
    const picture = {
      ...cfg,
      data: undefined,
      fallbacks: undefined,
      source: {
        type: "erddap-picture",
        base: "https://e.test/erddap/griddap/p",
        variable: "v",
        grid: { lat: axis, lon: { min: -180, max: 180, step: 1 } },
        colorBar: { palette: "p", min: 0, max: 1 },
        time,
      },
    } as unknown as LayerConfig;
    const [row] = sourceRows({ ...args, cfg: picture });
    expect(row!.reader).toBe("erddap");
    expect(row!.url).toContain("/griddap/p.json?");
    expect(blockLink({ ...args, cfg: picture }).link).toContain("/griddap/p.htmlTable?");
    expect(sourceRows({ ...args, cfg: picture, lat: 89 })[0]!.reader).toBe("outside");
  });
  it("links ERDDAP's page for the layer's own data", () => {
    expect(blockLink(args).link).toContain("abc.htmlTable?");
    expect(blockLink({ ...args, newest: "2026-12-08" }).newest).toBe("2026-12-08");
    expect(blockLink({ ...args, cfg: { ...cfg, data: undefined } }).link).toBeNull();
  });
});

describe("values", () => {
  const table = (unit: string | null, v: unknown) => ({
    columnNames: ["time", "v"],
    columnUnits: ["UTC", unit],
    rows: [["2026-12-10T00:00:00Z", v as number]],
  });
  it("takes the last column, converted into the layer's temperature unit", () => {
    expect(tableValue(table("kelvin", 296.15), { units: "Celsius" })).toBe(23);
    expect(tableValue(table("degree_C", 23), { units: "Kelvin" })).toBe(296.15);
    expect(tableValue(table("degree_C", 1.5), { units: "K", temperature: "difference" })).toBe(1.5);
    expect(tableValue(table("m", 3), { units: "m" })).toBe(3);
  });
  it("has no value for NaN, null or an empty table", () => {
    expect(tableValue(table("m", "NaN"), { units: "m" })).toBeNull();
    expect(tableValue(table("m", null), { units: "m" })).toBeNull();
    expect(tableValue({ columnNames: ["v"], columnUnits: [null], rows: [] }, {})).toBeNull();
  });
  it("shows temperatures in the chosen unit with at most two decimals", () => {
    const f = tempView({ units: "Kelvin" }, "F")!;
    expect(shownValue(294.71, f)).toBe("70.81");
    expect(shownValue(294.71, null)).toBe("294.7");
    expect(intervalText([293.15, 293.3], null)).toBe("293.15 to 293.3");
    expect(intervalText([null, 273.15], f)).toBe("below 32");
    expect(intervalText([305.15, null], f)).toBe("89.6 or more");
  });
});

describe("goneUids", () => {
  it("names the layers that were removed or hidden", () => {
    const layers = [
      { uid: "a", visible: true },
      { uid: "b", visible: false },
      { uid: "d", visible: true },
    ];
    expect(goneUids(["a", "b", "c"], layers)).toEqual(["b", "c"]);
  });
});
