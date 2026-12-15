import { describe, expect, it } from "vitest";
import {
  classifyInput,
  displayValue,
  linkHref,
  looksLikeUrl,
  parseGeoJsonText,
  titleFromName,
  UserDataError,
} from "./userData";
import { csvToFeatures, detectLatLon, parseCsv } from "./userDataCsv";

describe("parseCsv", () => {
  it("handles quotes, embedded delimiters, line breaks and CRLF", () => {
    const rows = parseCsv('a,b\r\n"x,1","he said ""hi"""\r\n"two\nlines",z\r\n\r\n');
    expect(rows).toEqual([
      ["a", "b"],
      ["x,1", 'he said "hi"'],
      ["two\nlines", "z"],
    ]);
  });
  it("strips a BOM and supports other delimiters", () => {
    expect(parseCsv("﻿a;b\n1;2", ";")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("detectLatLon", () => {
  it("is case-insensitive and accepts the usual names", () => {
    expect(detectLatLon(["Name", "LAT", "Long"])).toEqual({ lat: 1, lon: 2 });
    expect(detectLatLon(["Latitude", "Longitude"])).toEqual({ lat: 0, lon: 1 });
    expect(detectLatLon(["id", " y ", " x "])).toEqual({ lat: 1, lon: 2 });
  });
  it("prefers lat/lon over y/x and returns null when a column is missing", () => {
    expect(detectLatLon(["x", "y", "lat", "lon"])).toEqual({ lat: 2, lon: 3 });
    expect(detectLatLon(["name", "lat"])).toBeNull();
  });
});

describe("csvToFeatures", () => {
  it("makes a point per row with every column as a property", () => {
    const r = csvToFeatures("Name,Lat,Lon,url\nBuoy 1,36.5,-70.1,https://x.org/a\nBad,abc,1,\nFar,10,400,", {
      maxRows: 10,
    });
    expect(r.collection.features).toHaveLength(1);
    expect(r.skipped).toBe(2);
    expect(r.collection.features[0]?.geometry).toEqual({ type: "Point", coordinates: [-70.1, 36.5] });
    expect(r.collection.features[0]?.properties).toMatchObject({ Name: "Buoy 1", url: "https://x.org/a" });
  });
  it("wraps longitudes above 180 and detects semicolons", () => {
    const r = csvToFeatures("lat;lon\n1;350", { maxRows: 10 });
    expect(r.collection.features[0]?.geometry).toEqual({ type: "Point", coordinates: [-10, 1] });
  });
  it("explains what is wrong", () => {
    expect(() => csvToFeatures("a,b\n1,2", { maxRows: 10 })).toThrow(/latitude/);
    expect(() => csvToFeatures("lat,lon", { maxRows: 10 })).toThrow(/no data rows/);
    expect(() => csvToFeatures("lat,lon\n,\n", { maxRows: 10 })).toThrow(/usable/);
    expect(() => csvToFeatures("lat,lon\n1,2\n3,4", { maxRows: 1 })).toThrow(/limit/);
    expect(() => csvToFeatures("lat,lon", { maxRows: 1 })).toThrow(UserDataError);
  });
});

describe("classifyInput", () => {
  it("goes by extension first, then content", () => {
    expect(classifyInput("a.CSV")).toBe("csv");
    expect(classifyInput("a.geojson")).toBe("geojson");
    expect(classifyInput("a.kmz")).toBe("kmz");
    expect(classifyInput("a.kml")).toBe("kml");
    expect(classifyInput("noext", '<?xml version="1.0"?><kml>')).toBe("kml");
    expect(classifyInput("noext", '{"type":"Feature"}')).toBe("geojson");
    expect(classifyInput("noext", new Uint8Array([0x50, 0x4b, 3, 4]))).toBe("kmz");
    expect(classifyInput("noext", "a,b\n1,2")).toBe("csv");
    expect(classifyInput("noext", "hello")).toBe("unknown");
  });
  it("sees ArcGIS service URLs and ignores query strings on file URLs", () => {
    expect(classifyInput("https://x.com/arcgis/rest/services/A/FeatureServer/0")).toBe("arcgis");
    expect(classifyInput("https://x.com/data/a.csv?raw=1")).toBe("csv");
  });
});

describe("helpers", () => {
  it("titles from names", () => {
    expect(titleFromName("buoys.2026.csv")).toBe("buoys.2026");
    expect(titleFromName("https://x.org/a/my%20file.geojson")).toBe("my file.geojson");
  });
  it("only whole http(s) values are links", () => {
    expect(linkHref("https://a.org/x?y=1")).toBe("https://a.org/x?y=1");
    expect(linkHref("javascript:alert(1)")).toBeNull();
    expect(linkHref("see https://a.org")).toBeNull();
    expect(linkHref(5)).toBeNull();
    expect(displayValue(null)).toBe("");
    expect(displayValue({ a: 1 })).toBe('{"a":1}');
    expect(looksLikeUrl("https://a.org/x")).toBe(true);
    expect(looksLikeUrl("a.csv")).toBe(false);
  });
});

describe("parseGeoJsonText", () => {
  const fc = (f: unknown) => JSON.stringify({ type: "FeatureCollection", features: f });
  const pt = { type: "Feature", geometry: { type: "Point", coordinates: [1, 2] }, properties: { a: 1 } };
  it("accepts collections, features and bare geometries", () => {
    expect(parseGeoJsonText(fc([pt]), 10).features).toHaveLength(1);
    expect(parseGeoJsonText(JSON.stringify(pt), 10).features).toHaveLength(1);
    expect(parseGeoJsonText(JSON.stringify(pt.geometry), 10).features[0]?.properties).toEqual({});
  });
  it("skips broken geometries and rejects bad documents", () => {
    const bad = { type: "Feature", geometry: { type: "Point", coordinates: ["a", 2] }, properties: {} };
    expect(parseGeoJsonText(fc([pt, bad]), 10).features).toHaveLength(1);
    expect(() => parseGeoJsonText(fc([bad]), 10)).toThrow(/usable/);
    expect(() => parseGeoJsonText("{nope", 10)).toThrow(/not valid JSON/);
    expect(() => parseGeoJsonText('{"a":1}', 10)).toThrow(/not GeoJSON/);
    expect(() => parseGeoJsonText(fc([pt, pt]), 1)).toThrow(/limit/);
    expect(() =>
      parseGeoJsonText(
        JSON.stringify({ ...JSON.parse(fc([pt])), crs: { properties: { name: "EPSG:3857" } } }),
        5,
      ),
    ).toThrow(/EPSG:3857/);
  });
});
