import { describe, expect, it } from "vitest";
import {
  catalogUrl,
  dayTimes,
  findEarliest,
  findLatest,
  findLatestUnbounded,
  MAX_START_LISTINGS,
  isAggregation,
  MAX_MISSING_DIRS,
  maxMissingDirs,
} from "./latest.mjs";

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
  it("looks further back for sub-daily products, whose per-day directories vanish when idle", async () => {
    const t = layer("https://h/thredds/wms/Viirs/", {
      code: "t",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDDHHmm",
      fileBase: "<fbftag>00-x.nc",
      step: "PT10M",
    });
    const s = server({});
    expect(await findLatest(t, "2026-12-14", s.listDir)).toBeNull();
    expect(new Set(s.calls).size).toBe(maxMissingDirs("PT10M")); // one directory per day
    expect(maxMissingDirs("PT10M")).toBeGreaterThan(MAX_MISSING_DIRS);
  });
  it("finds a product that stopped 42 days ago and reports its last time of day", async () => {
    const t = layer("https://h/thredds/wms/Viirs/", {
      code: "t",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDDHHmm",
      fileBase: "<fbftag>00-x.nc",
      step: "PT10M",
    });
    // 2026-11-02 is day 306.
    const s = server({
      "https://h/thredds/catalog/Viirs/2026/306/catalog.xml": ["20261102000000-x.nc", "20261102213000-x.nc"],
    });
    expect(await findLatest(t, "2026-12-14", s.listDir)).toEqual({
      latest: "2026-11-02",
      latestTime: "21:30",
    });
  });
  it("reports the hour for hourly products, which carry no minutes in the file name", async () => {
    const h = layer("https://h/thredds/wms/Ahi/", {
      code: "h",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDDHH",
      fileBase: "<fbftag>0000-x.nc",
      step: "PT1H",
    });
    const s = server({
      "https://h/thredds/catalog/Ahi/2026/348/catalog.xml": ["20261214200000-x.nc", "20261214210000-x.nc"],
    });
    expect(await findLatest(h, "2026-12-14", s.listDir)).toEqual({
      latest: "2026-12-14",
      latestTime: "21:00",
    });
  });
  it("treats the LEO daily composites (a fixed 12:00 file) as daily, with no time of day", async () => {
    const leo = layer("https://h/thredds/wms/Leo/", {
      code: "t",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDD",
      fileBase: "<fbftag>120000-x.nc",
      step: "P1D",
    });
    const s = server({ "https://h/thredds/catalog/Leo/2026/347/catalog.xml": ["20261213120000-x.nc"] });
    expect(await findLatest(leo, "2026-12-14", s.listDir)).toEqual({ latest: "2026-12-13" });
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

/** Catalog stub with folders: url → { files, folders }. Counts requests. */
function tree(map) {
  const calls = [];
  const seen = new Map(); // like the snapshot's dirLister: each catalog is fetched once
  return {
    calls,
    listing: async (url) => {
      if (!seen.has(url)) {
        calls.push(url);
        const e = map[url];
        seen.set(url, e ? { files: new Set(e.files ?? []), folders: new Set(e.folders ?? []) } : null);
      }
      return seen.get(url);
    },
  };
}
const C = "https://h/thredds/catalog/";

describe("findEarliest", () => {
  it("reads the oldest year's listing once for per-year directories", async () => {
    const s = tree({
      [`${C}Prod/catalog.xml`]: { folders: ["2015", "2016", "2026"] },
      [`${C}Prod/2015/catalog.xml`]: { files: ["20150310_x.nc", "20150311_x.nc"] },
      [`${C}Prod/2016/catalog.xml`]: { files: ["20160101_x.nc"] },
    });
    expect(await findEarliest(daily, "2026-12-11", s.listing)).toEqual({ start: "2015-03-10" });
    expect(s.calls.filter((u) => u.includes("/2015/"))).toHaveLength(1);
    expect(s.calls).toHaveLength(2);
  });
  it("skips year folders that hold no matching file", async () => {
    const s = tree({
      [`${C}Prod/catalog.xml`]: { folders: ["2014", "2015"] },
      [`${C}Prod/2014/catalog.xml`]: { files: ["readme.txt"] },
      [`${C}Prod/2015/catalog.xml`]: { files: ["20150720_x.nc"] },
    });
    expect(await findEarliest(daily, "2026-12-11", s.listing)).toEqual({ start: "2015-07-20" });
  });
  it("uses folder lists to jump over missing day directories (one request per level)", async () => {
    const perDay = layer("https://h/thredds/wms/Prod/", {
      code: "d",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDD",
      fileBase: "<fbftag>.nc",
      step: "P1D",
    });
    const s = tree({
      [`${C}Prod/catalog.xml`]: { folders: ["2025", "2026"] },
      [`${C}Prod/2025/catalog.xml`]: { folders: ["201", "202"] },
      [`${C}Prod/2025/201/catalog.xml`]: { files: ["20250720.nc"] }, // 2025-07-20 is day 201
    });
    expect(await findEarliest(perDay, "2026-12-11", s.listing)).toEqual({ start: "2025-07-20" });
    expect(s.calls).toEqual([
      `${C}Prod/catalog.xml`,
      `${C}Prod/2025/catalog.xml`,
      `${C}Prod/2025/201/catalog.xml`,
    ]);
  });
  it("reports the first slot of the first day for sub-daily layers", async () => {
    const t = layer("https://h/thredds/wms/Viirs/", {
      code: "t",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDDHHmm",
      fileBase: "<fbftag>00-x.nc",
      step: "PT10M",
    });
    const s = tree({
      [`${C}Viirs/catalog.xml`]: { folders: ["2018"] },
      [`${C}Viirs/2018/catalog.xml`]: { folders: ["121"] },
      // 2018-05-01 is day 121
      [`${C}Viirs/2018/121/catalog.xml`]: { files: ["20180501001000-x.nc", "20180501000000-x.nc"] },
    });
    expect(await findEarliest(t, "2026-12-11", s.listing)).toEqual({
      start: "2018-05-01",
      startTime: "00:00",
    });
  });
  it("finds the start in a flat catalog with no folders", async () => {
    const flat = layer("https://h/thredds/wms/Flat/", {
      code: "d",
      file: "YYYYMMDD",
      fileBase: "m_<fbftag>.nc",
      step: "P1D",
    });
    const s = tree({ [`${C}Flat/catalog.xml`]: { files: ["m_20200105.nc", "m_20200103.nc"] } });
    expect(await findEarliest(flat, "2026-12-11", s.listing)).toEqual({ start: "2020-01-03" });
    expect(s.calls).toHaveLength(1);
  });
  it("falls back to listing a directory directly when its parent names no folders", async () => {
    const s = tree({
      [`${C}Prod/catalog.xml`]: { files: ["other.nc"] },
      [`${C}Prod/2005/catalog.xml`]: { files: ["20050102_x.nc"] },
    });
    expect(await findEarliest(daily, "2026-12-11", s.listing)).toEqual({ start: "2005-01-02" });
  });
  it("treats an empty year folder as having no day directories (one request, not one per day)", async () => {
    const perDay = layer("https://h/thredds/wms/Prod/", {
      code: "d",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDD",
      fileBase: "<fbftag>.nc",
      step: "P1D",
    });
    const s = tree({
      [`${C}Prod/catalog.xml`]: { folders: ["2024", "2025"] },
      [`${C}Prod/2024/catalog.xml`]: {},
      [`${C}Prod/2025/catalog.xml`]: { folders: ["010"] },
      [`${C}Prod/2025/010/catalog.xml`]: { files: ["20250110.nc"] },
    });
    expect(await findEarliest(perDay, "2026-12-11", s.listing)).toEqual({ start: "2025-01-10" });
    expect(s.calls).toHaveLength(4);
  });
  it("is null when the catalog is missing or empty, and never searches past the newest date", async () => {
    expect(await findEarliest(daily, "2026-12-11", tree({}).listing)).toBeNull();
    const s = tree({
      [`${C}Prod/catalog.xml`]: { folders: ["2026"] },
      [`${C}Prod/2026/catalog.xml`]: { files: ["20261220_x.nc"] },
    });
    expect(await findEarliest(daily, "2026-12-11", s.listing)).toBeNull();
  });
  it("gives up after MAX_START_LISTINGS catalogs", async () => {
    const s = tree({ [`${C}Prod/catalog.xml`]: { files: ["other.nc"] } });
    expect(await findEarliest(daily, "2026-12-11", s.listing)).toBeNull();
    expect(s.calls.length).toBeLessThanOrEqual(MAX_START_LISTINGS + 1);
    expect(s.calls.length).toBeGreaterThan(10);
  });
  it("marks TIME= aggregations and non-THREDDS bases as unsupported", async () => {
    const agg = layer("https://h/thredds/wms/TCHP/", { code: "T", fileBase: "TCHP.nc", step: "P1D" });
    expect(
      await findEarliest(agg, "2026-12-11", tree({ [`${C}TCHP/catalog.xml`]: { files: [] } }).listing),
    ).toBe("unsupported");
    const other = layer("https://h/arcgis/rest/", {
      code: "d",
      file: "YYYYMMDD",
      fileBase: "x",
      step: "P1D",
    });
    expect(await findEarliest(other, "2026-12-11", async () => null)).toBe("unsupported");
  });
});

describe("findLatestUnbounded", () => {
  it("finds the newest file of a product that ended years ago, newest year first", async () => {
    const s = tree({
      [`${C}Prod/catalog.xml`]: { folders: ["2015", "2016", "2019"] },
      [`${C}Prod/2019/catalog.xml`]: { files: ["20190205_x.nc", "20190301_x.nc", "20190110_x.nc"] },
      [`${C}Prod/2016/catalog.xml`]: { files: ["20160101_x.nc"] },
    });
    expect(await findLatestUnbounded(daily, "2026-12-14", s.listing)).toEqual({ latest: "2019-03-01" });
    expect(s.calls).toEqual([`${C}Prod/catalog.xml`, `${C}Prod/2019/catalog.xml`]);
  });
  it("uses per-day folder lists and reports the last slot of a sub-daily day", async () => {
    const t = layer("https://h/thredds/wms/Ahi/", {
      code: "h",
      dir: "YYYY/JJJ/",
      file: "YYYYMMDDHH",
      fileBase: "<fbftag>0000-x.nc",
      step: "PT1H",
    });
    const s = tree({
      [`${C}Ahi/catalog.xml`]: { folders: ["2025"] },
      [`${C}Ahi/2025/catalog.xml`]: { folders: ["293", "294"] },
      // 2025-10-21 is day 294
      [`${C}Ahi/2025/294/catalog.xml`]: { files: ["20251021030000-x.nc", "20251021210000-x.nc"] },
    });
    expect(await findLatestUnbounded(t, "2026-12-14", s.listing)).toEqual({
      latest: "2025-10-21",
      latestTime: "21:00",
    });
    expect(s.calls).toHaveLength(3);
  });
  it("finds the newest file of a flat catalog, null when missing, unsupported for aggregations", async () => {
    const flat = layer("https://h/thredds/wms/Flat/", {
      code: "d",
      file: "YYYYMMDD",
      fileBase: "m_<fbftag>.nc",
      step: "P1D",
    });
    const s = tree({
      [`${C}Flat/catalog.xml`]: { files: ["m_20200105.nc", "m_20210203.nc", "m_20200103.nc"] },
    });
    expect(await findLatestUnbounded(flat, "2026-12-14", s.listing)).toEqual({ latest: "2021-02-03" });
    expect(await findLatestUnbounded(daily, "2026-12-14", tree({}).listing)).toBeNull();
    const agg = layer("https://h/thredds/wms/TCHP/", { code: "T", fileBase: "TCHP.nc", step: "P1D" });
    expect(
      await findLatestUnbounded(
        agg,
        "2026-12-14",
        tree({ [`${C}TCHP/catalog.xml`]: { files: ["x"] } }).listing,
      ),
    ).toBe("unsupported");
  });
});
