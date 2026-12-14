import { describe, expect, it } from "vitest";
import { catalogUrl, dayTimes, findLatest, isAggregation, MAX_MISSING_DIRS } from "./latest.mjs";

const layer = (base, time) => ({ source: { base, time } });
const daily = layer("https://h/thredds/wms/Prod/", {
  code: "d",
  dir: "YYYY/",
  file: "YYYYMMDD",
  fileBase: "<fbftag>_x.nc",
  step: "P1D",
});

/** A catalog server stub: url → file names. Counts requests. */
function server(map) {
  const calls = [];
  return {
    calls,
    listDir: async (url) => {
      calls.push(url);
      return map[url] ? new Set(map[url]) : null;
    },
  };
}

describe("catalogUrl", () => {
  it("maps a WMS base to its catalog", () => {
    expect(catalogUrl("https://h/thredds/wms/A/B/", "2026/")).toBe(
      "https://h/thredds/catalog/A/B/2026/catalog.xml",
    );
    expect(catalogUrl("https://h/thredds/wms/A", "")).toBe("https://h/thredds/catalog/A/catalog.xml");
  });
  it("tolerates the double slash and thredds-coastal", () => {
    expect(catalogUrl("https://h/thredds//wms/A/", "")).toBe("https://h/thredds/catalog/A/catalog.xml");
    expect(catalogUrl("https://h/thredds-coastal/wms/A/", "")).toBe(
      "https://h/thredds-coastal/catalog/A/catalog.xml",
    );
  });
  it("is null for non-THREDDS URLs", () => {
    expect(catalogUrl("https://h/arcgis/rest/", "")).toBeNull();
  });
});

describe("dayTimes", () => {
  it("walks sub-daily steps newest first", () => {
    expect(dayTimes("PT1H")[0]).toBe("23:00");
    expect(dayTimes("PT1H")).toHaveLength(24);
    expect(dayTimes("PT10M").slice(0, 2)).toEqual(["23:50", "23:40"]);
    expect(dayTimes("PT10M").at(-1)).toBe("00:00");
    expect(dayTimes("P1D")).toEqual([null]);
  });
});

describe("findLatest", () => {
  it("finds the newest dated file in the year directory", async () => {
    const s = server({
      "https://h/thredds/catalog/Prod/2026/catalog.xml": ["20261210_x.nc", "20261211_x.nc", "20261105_x.nc"],
    });
    expect(await findLatest(daily, "2026-12-14", s.listDir)).toEqual({ latest: "2026-12-11" });
    expect(new Set(s.calls).size).toBe(1);
  });
  it("crosses into the previous year's directory", async () => {
    const s = server({ "https://h/thredds/catalog/Prod/2025/catalog.xml": ["20251230_x.nc"] });
    expect(await findLatest(daily, "2026-01-05", s.listDir)).toEqual({ latest: "2025-12-30" });
  });
  it("returns null when the product stopped and the directory is simply empty of dated files", async () => {
    const s = server({ "https://h/thredds/catalog/Prod/2026/catalog.xml": ["unrelated.nc"] });
    expect(await findLatest(daily, "2026-12-14", s.listDir)).toBeNull();
  });
  it("gives up after MAX_MISSING_DIRS missing per-day directories", async () => {
    const perDay = layer("https://h/thredds/wms/Prod/", {
      code: "d",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDD",
      fileBase: "<fbftag>.nc",
      step: "P1D",
    });
    const s = server({});
    expect(await findLatest(perDay, "2026-12-14", s.listDir)).toBeNull();
    expect(s.calls).toHaveLength(MAX_MISSING_DIRS);
  });
  it("reports the time of day for 10-minute products", async () => {
    const t = layer("https://h/thredds/wms/Leo/", {
      code: "t",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDD",
      fileBase: "<fbftag>120000-x.nc",
      step: "PT10M",
    });
    // Day 348 of 2026 is 2026-12-14. The file is named after the date and time of the step.
    const { calls, listDir } = server({});
    expect(await findLatest(t, "2026-12-14", listDir)).toBeNull();
    expect(calls[0]).toBe("https://h/thredds/catalog/Leo/2026/348/catalog.xml");
  });
  it("marks TIME= aggregations as unsupported (they use GetCapabilities)", async () => {
    const agg = layer("https://h/thredds/wms/TCHP/", { code: "T", fileBase: "TCHP.nc", step: "P1D" });
    expect(isAggregation(agg, "2026-12-14")).toBe(true);
    expect(isAggregation(daily, "2026-12-14")).toBe(false);
    expect(await findLatest(agg, "2026-12-14", async () => null)).toBe("unsupported");
  });
});
