import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  allDatasetsUrl,
  erddapDatasetsByHost,
  mergeErddap,
  parseAllDatasets,
  splitErddapUrl,
} from "./erddap.mjs";

const sample = readFileSync(new URL("../fixtures/allDatasets.sample.csv", import.meta.url), "utf8");
const CW = "https://coastwatch.noaa.gov/erddap/";
const AOML = "https://cwcgom.aoml.noaa.gov/erddap/";

describe("splitErddapUrl", () => {
  it("splits griddap and tabledap URLs into server root and dataset id", () => {
    expect(splitErddapUrl(`${CW}griddap/noaacrwhotspotDaily.json?hotspot%5B(SSSS)%5D`)).toEqual({
      root: CW,
      id: "noaacrwhotspotDaily",
    });
    expect(splitErddapUrl(`${AOML}tabledap/allDatasets.csv`)).toEqual({ root: AOML, id: "allDatasets" });
    expect(splitErddapUrl(`${CW}griddap/noaacwBLENDEDsstDaily`)).toEqual({
      root: CW,
      id: "noaacwBLENDEDsstDaily",
    });
  });
  it("ignores other ERDDAP pages and other URLs", () => {
    expect(splitErddapUrl(`${CW}search/index.html?searchFor=sst`)).toBeNull();
    expect(splitErddapUrl("https://coastwatch.noaa.gov/thredds/wms/x")).toBeNull();
  });
});

describe("erddapDatasetsByHost", () => {
  it("collects every ERDDAP URL in data, and erddapId on its subset's server or erddapBase", () => {
    const layers = [
      { data: { timeseries: `${CW}griddap/a.json?x`, erddapSubset: `${CW}griddap/a?x` } },
      { data: { erddapSubset: `${AOML}griddap/b?x`, erddapId: "b360" } },
      { data: { erddapId: "winds" } },
      { data: { info: "https://example.test/page" } },
      { source: {} },
    ];
    const out = erddapDatasetsByHost(layers, `${CW}griddap/`);
    expect([...out.keys()]).toEqual([CW, AOML]);
    expect([...out.get(CW)]).toEqual(["a", "winds"]);
    expect([...out.get(AOML)]).toEqual(["b", "b360"]);
  });
  it("skips an erddapId with no server to put it on", () => {
    expect(erddapDatasetsByHost([{ data: { erddapId: "x" } }], undefined).size).toBe(0);
  });
});

describe("allDatasetsUrl", () => {
  it("asks one server for id, newest time and time step", () => {
    expect(allDatasetsUrl(CW)).toBe(`${CW}tabledap/allDatasets.csv?datasetID,maxTime,timeSpacing`);
  });
});

describe("parseAllDatasets", () => {
  it("reads id, maxTime and whole-second spacing, skipping the units row and datasets without time", () => {
    const out = parseAllDatasets(sample);
    expect(out.get("noaacrwhotspotDaily")).toEqual({ maxTime: "2026-12-11T12:00:00Z", timeSpacing: 86400 });
    expect(out.get("noaa_aoml_seascapes_8day")).toEqual({
      maxTime: "2026-06-26T12:00:00Z",
      timeSpacing: 691676,
    });
    expect(out.get("argo_bgc_aoml_1902800")).toEqual({ maxTime: "2026-12-14T00:47:23Z" });
    expect(out.has("allDatasets")).toBe(false);
    expect(out.has("erdNoTimeAxis")).toBe(false);
    expect(out.size).toBe(4);
  });
  it("accepts CRLF line ends", () => {
    expect(parseAllDatasets(sample.replace(/\n/g, "\r\n")).size).toBe(4);
  });
  it("throws on anything that is not the table (an HTML error page served with 200)", () => {
    expect(() => parseAllDatasets("<!DOCTYPE html><html>Proxy Error</html>")).toThrow(/allDatasets/);
  });
});

describe("mergeErddap", () => {
  const byHost = new Map([
    [CW, new Set(["a", "b", "c"])],
    [AOML, new Set(["d"])],
  ]);
  const prev = {
    a: { maxTime: "2026-12-01T12:00:00Z", timeSpacing: 86400 },
    b: { maxTime: "2026-12-02T12:00:00Z", timeSpacing: 86400 },
    d: { maxTime: "2026-06-01T12:00:00Z" },
    gone: { maxTime: "2020-01-01T00:00:00Z" },
  };
  it("takes each id from its server's reply, sorted by id, and drops ids no layer uses", () => {
    const fresh = new Map([
      [
        CW,
        new Map([
          ["c", { maxTime: "2026-12-10T00:00:00Z" }],
          ["b", { maxTime: "2026-12-11T12:00:00Z" }],
          ["a", { maxTime: "2026-12-12T12:00:00Z" }],
        ]),
      ],
      [AOML, new Map([["d", { maxTime: "2026-06-26T12:00:00Z" }]])],
    ]);
    const r = mergeErddap(byHost, fresh, prev);
    expect(Object.keys(r.datasets)).toEqual(["a", "b", "c", "d"]);
    expect(r.datasets.a).toEqual({ maxTime: "2026-12-12T12:00:00Z" });
    expect(r).toMatchObject({ updated: 4, kept: 0, missing: 0 });
  });
  it("keeps the previous entries of a failed server and of ids a partial reply lacks", () => {
    const fresh = new Map([
      [CW, new Map([["a", { maxTime: "2026-12-12T12:00:00Z" }]])], // restarting: only a is loaded
      [AOML, null],
    ]);
    const r = mergeErddap(byHost, fresh, prev);
    expect(r.datasets).toEqual({
      a: { maxTime: "2026-12-12T12:00:00Z" },
      b: prev.b,
      d: prev.d,
    });
    expect(r).toMatchObject({ updated: 1, kept: 2, missing: 1 });
  });
  it("gives an id on two servers the older maxTime", () => {
    const two = new Map([
      [CW, new Set(["x"])],
      [AOML, new Set(["x"])],
    ]);
    const fresh = new Map([
      [CW, new Map([["x", { maxTime: "2026-12-12T00:00:00Z" }]])],
      [AOML, new Map([["x", { maxTime: "2026-12-10T00:00:00Z" }]])],
    ]);
    expect(mergeErddap(two, fresh, {}).datasets.x.maxTime).toBe("2026-12-10T00:00:00Z");
  });
});
