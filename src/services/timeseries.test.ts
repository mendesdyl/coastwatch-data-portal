import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/timeseries-urls.json";
import gridded from "../../public/config/layers/gridded.json";
import type { LayerConfig } from "../core/types";
import {
  clampWindow,
  defaultWindow,
  erddapAnswers,
  erddapNewestDate,
  fillTimeseries,
  hasTimeseries,
  initialWindow,
  normalizePoint,
  parseErddapJson,
  pointErddapLag,
  pointErddapUrl,
  requestedTime,
  seriesErddapNewest,
  timeseriesUrl,
} from "./timeseries";

const layers = gridded.layers as unknown as (LayerConfig & { legacyId: string })[];
const byLegacy = new Map(layers.map((l) => [l.legacyId, l]));
/** Layers whose ERDDAP dataset was retired or renamed; scripts/config-overrides.json deliberately differs from the original. */
const CURATED = new Set(["chln21VIIRSp", "geocurrentUc", "geocurrentVc"]);
/** gen-config collapses `host//path` to `host/path`; the original's URLs keep the double slash. */
const slash = (u: string) => u.replace(/^(https?:\/\/[^/?#]+)\/{2,}/, "$1/");
const sst = layers.find((l) => l.id === "ghrsst-blended-ospo")!;

describe("time-series URLs against the original's buildTimeSeriesURL()", () => {
  it("has fixtures for every layer that carries a template", () => {
    const withTemplate = layers.filter((l) => l.data?.timeseries);
    expect(withTemplate.length).toBeGreaterThan(50);
    for (const l of withTemplate) {
      if (CURATED.has(l.legacyId)) continue;
      expect(
        fixtures.cases.some((c) => c.id === l.legacyId),
        l.id,
      ).toBe(true);
    }
  });
  it("fillTimeseries matches the original for every product, point and window", () => {
    for (const c of fixtures.cases) {
      if (CURATED.has(c.id)) continue;
      const cfg = byLegacy.get(c.id);
      expect(cfg, c.id).toBeDefined();
      expect(cfg!.data?.timeseries, c.id).toBe(slash(c.template));
      expect(fillTimeseries(slash(c.template), c, c.lat, c.lon), `${c.id} ${c.start} ${c.lon},${c.lat}`).toBe(
        slash(c.url),
      );
    }
  });
  it("curated layers use a live dataset or offer no chart", () => {
    expect(byLegacy.get("chln21VIIRSp")!.data?.timeseries).toBeUndefined();
    for (const id of ["geocurrentUc", "geocurrentVc"])
      expect(byLegacy.get(id)!.data?.timeseries).toContain("noaacwBLENDEDNRTcurrentsDaily.json?");
  });
  it("timeseriesUrl(json) is the original's URL for the same inputs", () => {
    for (const c of fixtures.cases) {
      if (CURATED.has(c.id)) continue;
      const cfg = byLegacy.get(c.id)!;
      const got = timeseriesUrl(cfg, c, "json");
      // The one `.nc` template is fetched as `.json` here (the original asked for `.nc` and could not parse it).
      expect(got, c.id).toBe(slash(c.url).replace(/\/([^/?.]+)\.nc\?/, "/$1.json?"));
    }
  });
});

describe("URL forms", () => {
  const req = { start: "2026-11-25", end: "2026-12-10", lat: 36.5, lon: -70.1234 };
  it("builds the PNG graph, the data files and the ERDDAP page", () => {
    expect(timeseriesUrl(sst, req, "png")).toBe(
      "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.png?analysed_sst%5B(2026-11-25T12:00:00Z):(2026-12-10T12:00:00Z)%5D%5B(36.5)%5D%5B(-70.1234)%5D&.draw=linesAndMarkers&.marker=5%7C5&.color=0x000000&.size=720%7C420",
    );
    expect(timeseriesUrl(sst, req, "csv")).toMatch(/noaacwBLENDEDsstDaily\.csv\?analysed_sst/);
    expect(timeseriesUrl(sst, req, "json")).not.toContain(".draw");
    expect(timeseriesUrl(sst, req, "graph")).toMatch(/\.graph\?analysed_sst/);
  });
  it("is null for a layer without a template", () => {
    const none = { ...sst, data: { erddapId: "x" } } as LayerConfig;
    expect(hasTimeseries(none)).toBe(false);
    expect(timeseriesUrl(none, req, "png")).toBeNull();
    expect(hasTimeseries(sst)).toBe(true);
  });
  it("point link for one date uses the series template, else the subset template", () => {
    expect(pointErddapUrl(sst, "2026-12-10", -70.1234, 36.5)).toBe(
      "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDsstDaily.htmlTable?analysed_sst%5B(2026-12-10T12:00:00Z):(2026-12-10T12:00:00Z)%5D%5B(36.5)%5D%5B(-70.1234)%5D",
    );
    const subsetOnly = { ...sst, data: { ...sst.data, timeseries: undefined } } as LayerConfig;
    const u = pointErddapUrl(subsetOnly, "2026-12-10", 10.5, -3)!;
    expect(u).toContain(".htmlTable?analysed_sst");
    expect(decodeURIComponent(u)).toContain("[(-3):1:(-3)][(10.5):1:(10.5)]");
    expect(pointErddapUrl({ ...sst, data: { erddapId: "x" } } as LayerConfig, "2026-12-10", 0, 0)).toBeNull();
  });
  it("the xhtml point URL is the htmlTable one with only the file type changed", () => {
    const subsetOnly = { ...sst, data: { ...sst.data, timeseries: undefined } } as LayerConfig;
    for (const cfg of [sst, subsetOnly]) {
      const html = pointErddapUrl(cfg, "2026-12-10", -70.1234, 36.5)!;
      expect(pointErddapUrl(cfg, "2026-12-10", -70.1234, 36.5, "htmlTable")).toBe(html);
      expect(pointErddapUrl(cfg, "2026-12-10", -70.1234, 36.5, "xhtml")).toBe(
        html.replace(".htmlTable?", ".xhtml?"),
      );
    }
  });
  it("wraps longitude and clamps latitude", () => {
    expect(normalizePoint(190, 10)).toEqual([-170, 10]);
    expect(normalizePoint(-181.5, 95)).toEqual([178.5, 90]);
    expect(normalizePoint(180, 0)).toEqual([-180, 0]);
  });
});

describe("ERDDAP coverage", () => {
  const hotspot = layers.find((l) => l.id === "crwssthot-spot")!;
  const DAY = 86400;
  // Found 2026-12-15: THREDDS had CRW HotSpot for Dec 13, ERDDAP only up to Dec 11 12:00Z.
  const datasets = { noaacrwhotspotDaily: { maxTime: "2026-12-11T12:00:00Z", timeSpacing: DAY } };
  const at = (iso: string) => Date.parse(iso);

  it("reads the time of day a template asks for, URL-encoded or not, midnight without one", () => {
    expect(requestedTime("hotspot%5B(SSSST12%3a00%3a00Z)%3a1%3a(EEEET12%3a00%3a00Z)%5D", "2026-12-11")).toBe(
      at("2026-12-11T12:00:00Z"),
    );
    expect(requestedTime("analysed_sst[(SSSST09:00:00Z):1:(EEEET09:00:00Z)]", "2026-12-11")).toBe(
      at("2026-12-11T09:00:00Z"),
    );
    expect(requestedTime("chlor_a%5B(SSSS)%3a1%3a(EEEE)%5D", "2026-12-11")).toBe(at("2026-12-11T00:00:00Z"));
    expect(requestedTime("no placeholders", "2026-12-11")).toBe(at("2026-12-11T00:00:00Z"));
  });

  it("answers up to half a time step past maxTime, like ERDDAP", () => {
    const tpl = "x%5B(SSSST00%3a00%3a00Z)%5D";
    // 8-day seascapes: maxTime Jun 26 12:00Z, ERDDAP still answered Jun 30 (and refused Jul 4).
    const seascapes = { maxTime: "2026-06-26T12:00:00Z", timeSpacing: 691676 };
    expect(erddapAnswers(tpl, "2026-06-30", seascapes)).toBe(true);
    expect(erddapAnswers(tpl, "2026-07-04", seascapes)).toBe(false);
    // Daily at 00:00Z with a 12:00Z template: the newest day is still answered.
    expect(
      erddapAnswers("x(SSSST12:00:00Z)", "2026-12-13", { maxTime: "2026-12-13T00:00:00Z", timeSpacing: DAY }),
    ).toBe(true);
    // No spacing: nothing past maxTime.
    expect(erddapAnswers(tpl, "2026-12-14", { maxTime: "2026-12-13T12:00:00Z" })).toBe(false);
    expect(erddapAnswers(tpl, "2026-12-14", { maxTime: "garbage" })).toBe(true);
  });

  it("gives the newest date to link: maxTime's day, or the day before when its time of day is too late", () => {
    expect(erddapNewestDate("x(SSSST12:00:00Z)", datasets.noaacrwhotspotDaily)).toBe("2026-12-11");
    // 6-hourly data ending 06:00Z: a 12:00Z request is 6 h past, more than the 3 h half step.
    expect(
      erddapNewestDate("x(SSSST12:00:00Z)", { maxTime: "2026-12-11T06:00:00Z", timeSpacing: 21600 }),
    ).toBe("2026-12-10");
    expect(erddapNewestDate("x(SSSS)", { maxTime: "nope" })).toBeNull();
  });

  it("flags a point link for a date after ERDDAP's newest, with the date to link instead", () => {
    expect(pointErddapLag(hotspot, "2026-12-13", datasets)).toBe("2026-12-11");
    expect(pointErddapLag(hotspot, "2026-12-12", datasets)).toBe("2026-12-11");
    expect(pointErddapLag(hotspot, "2026-12-11", datasets)).toBeNull();
    expect(pointErddapLag(hotspot, "2026-01-01", datasets)).toBeNull();
  });

  it("keeps today's link when nothing is known", () => {
    expect(pointErddapLag(hotspot, "2026-12-13", null)).toBeNull();
    expect(pointErddapLag(hotspot, "2026-12-13", {})).toBeNull();
    expect(pointErddapLag(sst, "2026-12-13", datasets)).toBeNull(); // another dataset
    expect(
      pointErddapLag({ ...hotspot, data: { erddapId: "noaacrwhotspotDaily" } }, "2026-12-13", datasets),
    ).toBeNull();
  });

  it("checks the subset template's dataset when the layer has no time-series template", () => {
    const subsetOnly = { ...hotspot, data: { ...hotspot.data, timeseries: undefined } } as LayerConfig;
    expect(pointErddapLag(subsetOnly, "2026-12-13", datasets)).toBe("2026-12-11");
  });

  it("caps the time-series tool at the newest date of its dataset", () => {
    expect(seriesErddapNewest(hotspot, datasets)).toBe("2026-12-11");
    expect(seriesErddapNewest(hotspot, null)).toBeNull();
    expect(
      seriesErddapNewest(
        { ...hotspot, data: { ...hotspot.data, timeseries: undefined } } as LayerConfig,
        datasets,
      ),
    ).toBeNull();
  });
});

describe("date window", () => {
  it("defaults to the selected date minus 15 days up to the selected date", () => {
    expect(defaultWindow("2026-12-10", "2026-12-14")).toEqual({ start: "2026-11-25", end: "2026-12-10" });
    expect(defaultWindow("2024-03-05", "2026-12-14")).toEqual({ start: "2024-02-19", end: "2024-03-05" });
  });
  it("never ends after the latest selectable date", () => {
    expect(defaultWindow("2026-12-20", "2026-12-14")).toEqual({ start: "2026-11-29", end: "2026-12-14" });
  });
  it("opens as selected date to the date bar's range end when one is set", () => {
    expect(initialWindow("2026-12-01", "2026-12-10", "2026-12-14")).toEqual({
      start: "2026-12-01",
      end: "2026-12-10",
    });
    expect(initialWindow("2026-12-01", "2026-12-30", "2026-12-14")).toEqual({
      start: "2026-12-01",
      end: "2026-12-14",
    });
    expect(initialWindow("2026-12-10", null, "2026-12-14")).toEqual(
      defaultWindow("2026-12-10", "2026-12-14"),
    );
  });
  it("orders and clamps a typed window", () => {
    expect(clampWindow({ start: "2026-12-10", end: "2026-12-01" }, "2026-12-14")).toEqual({
      start: "2026-12-01",
      end: "2026-12-10",
      changed: true,
    });
    expect(clampWindow({ start: "2026-12-01", end: "2027-01-01" }, "2026-12-14")).toEqual({
      start: "2026-12-01",
      end: "2026-12-14",
      changed: true,
    });
    expect(clampWindow({ start: "2027-01-01", end: "2027-02-01" }, "2026-12-14")).toMatchObject({
      start: "2026-12-14",
      end: "2026-12-14",
    });
    expect(clampWindow({ start: "2026-12-01", end: "2026-12-05" }, "2026-12-14").changed).toBe(false);
  });
});

describe("ERDDAP JSON", () => {
  const doc = JSON.stringify({
    table: {
      columnNames: ["time", "latitude", "longitude", "analysed_sst"],
      columnUnits: ["UTC", "degrees_north", "degrees_east", "kelvin"],
      rows: [
        ["2026-12-09T12:00:00Z", 36.025, -69.975, 294.7],
        ["2026-12-10T12:00:00Z", 36.025, -69.975, null],
      ],
    },
  });
  it("reads times, values, units and the answering grid cell", () => {
    expect(parseErddapJson(doc)).toEqual({
      times: ["2026-12-09T12:00:00Z", "2026-12-10T12:00:00Z"],
      values: [294.7, null],
      name: "analysed_sst",
      units: "kelvin",
      lat: 36.025,
      lon: -69.975,
    });
  });
  it("rejects other shapes", () => {
    expect(() => parseErddapJson("<html>")).toThrow(/not JSON/);
    expect(() => parseErddapJson("{}")).toThrow(/ERDDAP table/);
  });
});
