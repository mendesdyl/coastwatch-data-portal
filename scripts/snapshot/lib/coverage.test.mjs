import { describe, expect, it } from "vitest";
import {
  coverageRequest,
  lastDayOf,
  parseArcgisTime,
  parseErddapTimes,
  parseGibsDomains,
  parseTimeDomain,
  parseErddapDays,
  parseWmsTime,
  parseWmtsTime,
} from "./coverage.mjs";

describe("dates a service publishes", () => {
  it("takes the first and last day of a list with gaps", () => {
    expect(parseTimeDomain("2002-06-01/2021-02-19/P1D,2021-02-22/2026-12-23/P1D")).toEqual({
      start: "2002-06-01",
      end: "2026-12-23",
    });
    expect(parseTimeDomain("2024-01-01,2024-01-09")).toEqual({ start: "2024-01-01", end: "2024-01-09" });
    expect(parseTimeDomain("")).toBeNull();
    expect(parseTimeDomain(undefined)).toBeNull();
  });
  it("reads GIBS, Copernicus Marine, ArcGIS and ERDDAP answers", () => {
    expect(
      parseGibsDomains(
        "<DimensionDomain><ows:Identifier>time</ows:Identifier><Domain>2012-01-02/2026-11-02/P1D</Domain></DimensionDomain>",
      ),
    ).toEqual({ start: "2012-01-02", end: "2026-11-02" });
    expect(
      parseWmtsTime(
        "<Dimension><ows:Identifier>time</ows:Identifier><Default>2026-12-24T00:00:00.000Z</Default><Value>2024-07-01T00:00:00Z/2026-12-24T00:00:00Z/P1D</Value></Dimension>",
      ),
    ).toEqual({ start: "2024-07-01", end: "2026-12-24" });
    // A monthly set lists each month; the next dimension's values are not dates.
    expect(
      parseWmtsTime(
        "<Dimension><ows:Identifier>time</ows:Identifier><Default>2026-11-01T00:00:00Z</Default><Value>1997-09-01T00:00:00Z</Value><Value>1997-10-01T00:00:00Z</Value><Value>2026-11-01T00:00:00Z</Value></Dimension><Dimension><ows:Identifier>elevation</ows:Identifier><Value>-0.49</Value></Dimension>",
      ),
    ).toEqual({ start: "1997-09-01", end: "2026-11-01" });
    expect(parseArcgisTime('{"timeInfo":{"timeExtent":[726105600000,1788739199000]}}')).toEqual({
      start: "1993-01-04",
      end: "2026-09-06",
    });
    expect(
      parseErddapTimes(
        "datasetID,minTime,maxTime\n,UTC,UTC\ndhw_5km,1985-04-01T12:00:00Z,2026-12-23T12:00:00Z\n",
      ),
    ).toEqual({ start: "1985-04-01", end: "2026-12-23" });
  });
  it("reads the times of one layer of a THREDDS file", () => {
    const dim = (t) =>
      `<Dimension name="elevation">-0.5</Dimension><Dimension name="time" units="ISO8601">\n ${t}\n</Dimension>`;
    const xml = `<Layer><Name>D26</Name></Layer><Layer><Name>D20</Name>${dim(
      "2012-08-27T12:00:00.000Z,\n2012-08-28T12:00:00.000Z,2026-12-23T12:00:00.000Z",
    )}</Layer><Layer><Name>u.v</Name>${dim("2026-11-24T00:00:00.000Z/2027-01-09T12:00:00.000Z/PT3H")}</Layer>`;
    expect(parseWmsTime(xml, "D20")).toEqual({ start: "2012-08-27", end: "2026-12-23" });
    expect(parseWmsTime(xml, "u.v")).toEqual({ start: "2026-11-24", end: "2027-01-09" });
    expect(parseWmsTime(xml, "D26")).toBeNull(); // never another layer's times
    expect(parseWmsTime(xml, "uxv")).toBeNull();
  });
  it("lists the days a daily ERDDAP grid misses", () => {
    const csv = (days) => ["time (UTC)", ...days.map((d) => `${d}T00:00:00Z`), ""].join("\n");
    expect(parseErddapDays(csv(["2024-02-27", "2024-02-28", "2024-03-01", "2024-03-05"]))).toEqual({
      start: "2024-02-27",
      end: "2024-03-05",
      gaps: ["2024-02-29", "2024-03-02/2024-03-04"],
    });
    expect(parseErddapDays(csv(["2024-02-28", "2024-02-29"]))).toEqual({
      start: "2024-02-28",
      end: "2024-02-29",
    });
    expect(parseErddapDays("time (UTC)\n")).toBeNull();
  });
  it("gives nothing for an answer without dates", () => {
    expect(parseGibsDomains("<html>busy</html>")).toBeNull();
    expect(parseWmtsTime("<Capabilities/>")).toBeNull();
    expect(parseArcgisTime('{"timeInfo":null}')).toBeNull();
    expect(parseErddapTimes("<html>busy</html>")).toBeNull();
  });
  it("lets a monthly or yearly file cover its whole period", () => {
    expect(lastDayOf("2026-02-01", "P1M")).toBe("2026-02-28");
    expect(lastDayOf("2025-01-01", "P1Y")).toBe("2025-12-31");
    expect(lastDayOf("2026-12-23", "P1D")).toBe("2026-12-23");
  });
});

describe("where to ask", () => {
  const time = { code: "d", step: "P1D" };
  it("builds one small request per kind of service", () => {
    expect(
      coverageRequest({
        type: "gibs-wmts",
        url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/SST/default/{YYYY}-{MM}-{DD}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png",
        time,
      }).url,
    ).toBe(
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/SST/default/GoogleMapsCompatible_Level7/all/all.xml",
    );
    expect(
      coverageRequest({ type: "cmems-wmts", url: "https://w.example/wmts", layer: "PROD/set_P1D/sla", time })
        .url,
    ).toBe("https://w.example/wmts/PROD/set_P1D?service=WMTS&request=GetCapabilities");
    expect(
      coverageRequest({ type: "erddap-image", base: "https://e.example/erddap/griddap/dhw", time }).url,
    ).toBe("https://e.example/erddap/tabledap/allDatasets.csv?datasetID,minTime,maxTime&datasetID=%22dhw%22");
    expect(
      coverageRequest({ type: "arcgis-image", url: "https://a.example/X/ImageServer/exportImage", time }).url,
    ).toBe("https://a.example/X/ImageServer?f=json");
    const picture = { type: "erddap-picture", base: "https://e.example/erddap/griddap/eddies" };
    expect(coverageRequest({ ...picture, time }).url).toBe(
      "https://e.example/erddap/griddap/eddies.csvp?time",
    );
    expect(coverageRequest({ ...picture, time: { code: "d", step: "PT1H" } }).url).toContain("allDatasets");
    const file = { type: "thredds-wms", base: "https://h/thredds/wms/U/", layer: "D20" };
    expect(coverageRequest({ ...file, time: { code: "T", fileBase: "U.nc", step: "P1D" } }).url).toBe(
      "https://h/thredds/wms/U/U.nc?service=WMS&version=1.3.0&request=GetCapabilities",
    );
  });
  it("asks nothing for a service that publishes no dates", () => {
    expect(
      coverageRequest({ type: "xyz-time", url: "https://x.example/{YYYYMMDD}/{z}/{y}_{x}.png" }),
    ).toBeNull();
    expect(coverageRequest({ type: "thredds-wms", base: "https://h/thredds/wms/A/", time })).toBeNull();
  });
});
