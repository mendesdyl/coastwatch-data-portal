import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isoDay,
  looksLikeZip,
  parseCatalogXml,
  parseCsv,
  parseEpaEstuaries,
  parseEpaSeries,
  parseSddSeries,
  kmlToFeatures,
  ndbcSummary,
  parseDateListing,
  parseSlotListing,
  isoSlot,
  parseNdbcKml,
  parseNhcStorms,
  parseSddPonds,
  parseSectorFiles,
  parseWmsTimeDimension,
  parseCatalogFolders,
  parseYearListing,
  sectorGrid,
  sectorGridFor,
} from "./lib/parsers.mjs";

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("parseCatalogXml", () => {
  it("lists leaf datasets with a urlPath and skips folders", () => {
    const files = parseCatalogXml(fixture("catalog.sample.xml"));
    expect(files).toHaveLength(4);
    expect(files[0].name).toMatch(/^20260101000000-OSPO-L4_GHRSST/);
    expect(files[0].urlPath).toMatch(/^Blended\/SST5km\/Night\/GHRSSTOSPO\/2026\//);
    expect(files[0].modified).toBe("2026-01-02T14:31:50Z");
  });
  it("decodes entities and tolerates self-closing datasets", () => {
    const xml = `<catalog><dataset name="a&amp;b.nc" urlPath="x/a&amp;b.nc"/><dataset name="folder" ID="f"></dataset></catalog>`;
    expect(parseCatalogXml(xml)).toEqual([{ name: "a&b.nc", urlPath: "x/a&b.nc" }]);
  });
  it("returns nothing for an HTML error page", () => {
    expect(parseCatalogXml("<!DOCTYPE html><html><body>404</body></html>")).toEqual([]);
  });
});

describe("parseSectorFiles", () => {
  it("reads the data date from the _B<YYYY><JJJ>_ token", () => {
    const files = parseCatalogXml(fixture("sector-catalog.sample.xml"));
    const parsed = parseSectorFiles(files);
    expect(parsed).toHaveLength(3);
    expect(parsed[0].date).toMatch(/^2026-/);
    // B2026323 = day 323 of 2026
    expect(parsed.map((p) => p.date)).toContain("2026-11-19");
    expect(parsed).toEqual([...parsed].sort((a, b) => a.date.localeCompare(b.date)));
  });
  it("ignores names without a date token and out-of-range days", () => {
    expect(parseSectorFiles([{ name: "readme.txt" }, { name: "X_B2026400_C1.nc" }])).toEqual([]);
  });
});

describe("sector grids", () => {
  it("VIIRS is 6 x 4 tiles and OLCI 18 x 12, like sectorLookup.js", () => {
    expect(Object.keys(sectorGrid("viirs"))).toHaveLength(24);
    expect(Object.keys(sectorGrid("olci"))).toHaveLength(216);
  });
  it("matches tile2Vsector at the corners", () => {
    const g = sectorGrid("viirs");
    expect(g.UW00).toEqual([-180, -90, -120, -45]);
    expect(g.ZZ00).toEqual([120, 45, 180, 90]);
    // tile2Vsector(-75, 35): xtile 1 -> V, ytile 2 -> Y
    expect(g.VY00).toEqual([-120, 0, -60, 45]);
  });
  it("picks OLCI only for ids ending in Of", () => {
    expect(sectorGridFor({ legacyId: "chl300OLCIOf" })).toBe("olci");
    expect(sectorGridFor({ legacyId: "chl750OLCIVf" })).toBe("viirs");
  });
});

describe("parseCatalogFolders", () => {
  it("lists the catalogRef folders and not the files", () => {
    expect(parseCatalogFolders(fixture("catalog-folders.sample.xml"))).toEqual(["2025", "2026", "old&new"]);
    expect(parseCatalogFolders(fixture("catalog.sample.xml"))).toEqual([]);
  });
  it("is empty for an HTML error page", () => {
    expect(parseCatalogFolders("<html>404</html>")).toEqual([]);
  });
});

describe("parseYearListing", () => {
  it("reads year folders oldest first and ignores everything else", () => {
    expect(parseYearListing(fixture("ocview-years.sample.html"))).toEqual([2012, 2013, 2014]);
    expect(parseYearListing("<html/>")).toEqual([]);
  });
});

describe("parseWmsTimeDimension first value", () => {
  it("takes the first entry of a multi-line comma list", () => {
    const d = parseWmsTimeDimension(fixture("wms-time-list.sample.xml"));
    expect(d?.first).toBe("2012-01-02T12:00:00.000Z");
    expect(d?.last).toBe("2026-12-13T12:00:00.000Z");
    expect(isoDay(d.first)).toBe("2012-01-02");
    expect(isoSlot(d.first)).toEqual({ date: "2012-01-02", time: "12:00" });
  });
  it("takes the start of the first start/end/period range", () => {
    const d = parseWmsTimeDimension(fixture("wms-time-range.sample.xml"));
    expect(d?.first).toBe("2018-05-01T00:10:00.000Z");
    expect(d?.last).toBe("2026-12-13T00:10:00.000Z");
    expect(isoSlot(d.first)).toEqual({ date: "2018-05-01", time: "00:10" });
  });
  it("is the same value as last for a single instant", () => {
    const xml = `<Dimension name="time">2026-01-01T00:00:00Z</Dimension>`;
    expect(parseWmsTimeDimension(xml)).toMatchObject({
      first: "2026-01-01T00:00:00Z",
      last: "2026-01-01T00:00:00Z",
    });
  });
});

describe("parseWmsTimeDimension", () => {
  it("reads a comma list", () => {
    const xml = `<Layer><Dimension name="time" units="x" default="2026-09-09T12:00:00.000Z">2022-01-01T12:00:00.000Z,2022-01-02T12:00:00.000Z, 2026-09-09T12:00:00.000Z</Dimension></Layer>`;
    expect(parseWmsTimeDimension(xml)).toEqual({
      first: "2022-01-01T12:00:00.000Z",
      last: "2026-09-09T12:00:00.000Z",
      default: "2026-09-09T12:00:00.000Z",
      count: 3,
    });
  });
  it("reads start/end/period ranges", () => {
    const xml = `<Layer><Extent name="time">2020-01-01T00:00:00Z/2026-12-01T00:00:00Z/P1D</Extent></Layer>`;
    expect(parseWmsTimeDimension(xml)?.last).toBe("2026-12-01T00:00:00Z");
  });
  it("is null without a time dimension", () => {
    expect(parseWmsTimeDimension("<Layer/>")).toBeNull();
  });
  it("isoDay trims a timestamp to its date", () => {
    expect(isoDay("2026-09-09T12:00:00.000Z")).toBe("2026-09-09");
    expect(isoDay("nope")).toBeNull();
  });
});

describe("CSV parsers", () => {
  it("handles quotes, CRLF and blank lines", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n\r\n')).toEqual([{ a: "x, y", b: 'say "hi"' }]);
  });
  it("parses the EPA estuary locations", () => {
    const rows = parseEpaEstuaries(fixture("epa_locations.sample.csv"));
    expect(rows[0]).toEqual({
      id: "al-mob",
      state: "AL",
      name: "Mobile Bay",
      lon: -87.979084,
      lat: 30.435812,
    });
    expect(rows).toHaveLength(4);
  });
  it("drops rows without a position", () => {
    expect(parseEpaEstuaries("EstuaryID,State,Estuary,longitude,latitude\nx,AL,No pos,,\n")).toEqual([]);
  });
  it("parses the SDD ponds and takes the year from the sdd_<year> header", () => {
    const { year, ponds } = parseSddPonds(fixture("sdd_locations.sample.csv"));
    expect(year).toBe(2024);
    expect(ponds[0]).toEqual({
      id: "BA-391",
      town: "Barnstable",
      name: "Mill Pond",
      lon: -70.385257,
      lat: 41.709103,
      sdd: 1.52,
    });
    expect(ponds).toHaveLength(4);
  });
});

describe("parseNhcStorms", () => {
  it("builds the cone, track and best-track KMZ URLs from the storm id", () => {
    const storms = parseNhcStorms(JSON.parse(fixture("nhc-storms.sample.json")));
    expect(storms).toHaveLength(1);
    expect(storms[0]).toMatchObject({
      id: "al092026",
      name: "Ida",
      classification: "HU",
      intensityKt: 75,
      lat: 25.1,
      lon: -80.2,
    });
    expect(storms[0].kmz).toEqual({
      cone: "https://www.nhc.noaa.gov/storm_graphics/api/AL092026_CONE_latest.kmz",
      track: "https://www.nhc.noaa.gov/storm_graphics/api/AL092026_TRACK_latest.kmz",
      best: "https://www.nhc.noaa.gov/gis/best_track/al092026_best_track.kmz",
    });
  });
  it("copes with no active storms or a malformed body", () => {
    expect(parseNhcStorms({ activeStorms: [] })).toEqual([]);
    expect(parseNhcStorms(null)).toEqual([]);
  });
});

describe("looksLikeZip", () => {
  it("recognises the PK header", () => {
    expect(looksLikeZip(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0]))).toBe(true);
    expect(looksLikeZip(Buffer.from("<html>"))).toBe(false);
  });
});

describe("parseDateListing", () => {
  it("collects YYYYMMDD/ links, sorted, ignoring other links", () => {
    const html = `<a href="20261119/">x</a><a href="20261118/">y</a><a href="mailto:a@b">m</a><a href="20261399/">bad</a><a href="/star/x.css">c</a>`;
    expect(parseDateListing(html)).toEqual(["2026-11-18", "2026-11-19"]);
  });
});

describe("kmlToFeatures", () => {
  const kml = `<kml><Document>
    <Placemark><name><![CDATA[Cone]]></name><Polygon><outerBoundaryIs><LinearRing><coordinates>
      -80,25,0 -79,25,0 -79,26,0 -80,25,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    <Placemark><name>Track</name><MultiGeometry><LineString><coordinates>-80,25 -79,26</coordinates></LineString>
      <Point><coordinates>-79,26,0</coordinates></Point></MultiGeometry></Placemark>
    <Placemark><name>No geometry</name></Placemark></Document></kml>`;
  it("converts polygons, lines and points, dropping altitude", () => {
    const f = kmlToFeatures(kml, { storm: "al092026", kind: "cone" });
    expect(f).toHaveLength(2);
    expect(f[0].geometry).toEqual({
      type: "Polygon",
      coordinates: [
        [
          [-80, 25],
          [-79, 25],
          [-79, 26],
          [-80, 25],
        ],
      ],
    });
    expect(f[0].properties).toEqual({ name: "Cone", storm: "al092026", kind: "cone" });
    expect(f[1].geometry.type).toBe("GeometryCollection");
    expect(f[1].geometry.geometries.map((g) => g.type)).toEqual(["Point", "LineString"]);
  });
});

describe("parseNdbcKml", () => {
  const fc = parseNdbcKml(fixture("ndbc.sample.kml"));

  it("writes one Point per placemark that has a position and drops the rest", () => {
    expect(fc.type).toBe("FeatureCollection");
    expect(fc.features.map((f) => f.properties.id)).toEqual(["46108", "46265", "SHIP"]);
  });
  it("keeps the owner folders in an index table (minus ' Stations')", () => {
    expect(fc.owners).toEqual(["Alaska Ocean Observing System", "Ships"]);
    expect(fc.features.map((f) => f.properties.owner)).toEqual([0, 0, 1]);
  });
  it("reads the name from the Snippet and rounds coordinates to 4 decimals", () => {
    expect(fc.features[0]).toEqual({
      type: "Feature",
      properties: {
        id: "46108",
        name: "Lower Cook Inlet (204)",
        owner: 0,
        obs: "12/14/2026 2200 UTC; Significant Wave Height: 12.5 ft; Water Temperature: 43.7 °F",
      },
      geometry: { type: "Point", coordinates: [-151.8281, 59.598] },
    });
  });
  it("omits type for stations and sets it for ships and TAO", () => {
    expect(fc.features[0].properties).not.toHaveProperty("type");
    expect(fc.features[2].properties.type).toBe("ship");
  });
  it("keeps 'No recent data' as the observation text", () => {
    expect(fc.features[1].properties.obs).toBe("No recent data");
    expect(fc.features[1].properties.name).toBe("Nome, AK (241)");
  });
  it("keeps links separately and drops the 'Location:' line that repeats the geometry", () => {
    expect(fc.features[2].properties.links).toEqual([
      { text: "See more", href: "https://www.ndbc.noaa.gov/station_page.php?station=SHIP" },
    ]);
    expect(fc.features[2].properties.obs).toBe("11S 35.4W; See more; Atmospheric Pressure: 29.89 in");
    expect(JSON.stringify(fc)).not.toMatch(/Location:/);
  });
  it("is compact: no pretty-printing, no styles or balloon text", () => {
    const json = JSON.stringify(fc);
    expect(json).not.toMatch(/IconStyle|LookAt|BalloonStyle|<br|<b>/);
    expect(json).not.toMatch(/\n\s{2}/);
  });
  it("returns no features for an HTML error page", () => {
    expect(parseNdbcKml("<!DOCTYPE html><html><body>503</body></html>").features).toEqual([]);
  });
});

describe("ndbcSummary", () => {
  it("drops styling tags, decodes entities and keeps only http(s) links", () => {
    const out = ndbcSummary(
      `<b>Owner</b><br/><a href="javascript:alert(1)">bad</a> <a href="https://example.org/x?a=1&amp;b=2">Plot</a><br/>Temp &#176;F`,
    );
    expect(out.text).toBe("bad Plot; Temp °F");
    expect(out.links).toEqual([{ text: "Plot", href: "https://example.org/x?a=1&b=2" }]);
  });
  it("is empty for an empty description", () => {
    expect(ndbcSummary("")).toEqual({ text: "", links: [] });
  });
});

describe("parseSlotListing", () => {
  const html = `<a href="?C=N">Name</a><a href="20263482250/">x</a><a href="20263482300/">x</a>
    <a href="20263482300/">dup</a><a href="20269999900/">bad</a><a href="20270010000/">next year</a><a href="notes.txt">n</a>`;
  it("reads YYYYDOYHHmm entries as UTC slots, oldest first", () => {
    expect(parseSlotListing(html)).toEqual([
      { date: "2026-12-14", time: "22:50" },
      { date: "2026-12-14", time: "23:00" },
      { date: "2027-01-01", time: "00:00" },
    ]);
  });
  it("rejects impossible day-of-year, hour and minute values", () => {
    expect(parseSlotListing('<a href="20263672300/">x</a><a href="20263482460/">y</a>')).toEqual([]);
  });
  it("rejects formats it does not know", () => {
    expect(() => parseSlotListing("", "YYYYMMDD")).toThrow();
  });
});

describe("isoSlot", () => {
  it("splits an ISO timestamp", () => {
    expect(isoSlot("2026-12-14T21:00:00.000Z")).toEqual({ date: "2026-12-14", time: "21:00" });
    expect(isoSlot("2026-12-14")).toBeNull();
  });
});

describe("graph series CSVs", () => {
  const epa = [
    "EstuaryID,state,estuary,date,aggregation,year,date_fmt,month,time_epoch,sea_surface_temperature,standard_deviation",
    "al-mob,AL,Mobile Bay,2008-07-01T12:00:00Z,Annual,2008,2008-07-01,Jul,1,22.412345,0.267",
    "al-mob,AL,Mobile Bay,2007-07-01T12:00:00Z,Annual,2007,2007-07-01,Jul,1,22.716162,0.22113",
    "al-mob,AL,Mobile Bay,2007-02-15T12:00:00Z,Monthly,2007,2007-02-15,Feb,1,14.376949,0.549529",
    "al-mob,AL,Mobile Bay,2007-01-15T12:00:00Z,Monthly,2007,2007-01-15,Jan,1,15.267275,0.596282",
    "ca-hum,CA,Humboldt Bay,2007-01-15T12:00:00Z,Daily,2007,2007-01-15,Jan,1,1,1",
  ].join("\n");
  it("groups EPA rows by estuary, rounds to 3 decimals and sorts oldest first", () => {
    const s = parseEpaSeries(epa);
    expect(s["al-mob"].annual).toEqual([
      [2007, 22.716, 0.221],
      [2008, 22.412, 0.267],
    ]);
    expect(s["al-mob"].monthly).toEqual([
      [2007, 1, 15.267, 0.596],
      [2007, 2, 14.377, 0.55],
    ]);
    expect(s["ca-hum"]).toEqual({ annual: [], monthly: [] }); // unknown aggregation is ignored
  });
  it("keeps a missing SDD value as null", () => {
    const csv = [
      "id,town,pond,dtg,aggregation,year,date_fmt,month,ssd",
      "BA-391,Barnstable,Mill Pond,1984-04-15T12:00:00Z,Monthly,1984,4/15/1984,Apr,",
      "BA-391,Barnstable,Mill Pond,1984-05-15T12:00:00Z,Monthly,1984,5/15/1984,May,1.08",
      "BA-391,Barnstable,Mill Pond,1984-07-01T12:00:00Z,Annual,1984,7/1/1984,Jul,1.4",
    ].join("\n");
    expect(parseSddSeries(csv)["BA-391"]).toEqual({
      annual: [[1984, 1.4]],
      monthly: [
        [1984, 4, null],
        [1984, 5, 1.08],
      ],
    });
  });
});
