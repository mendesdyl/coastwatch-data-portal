import { describe, expect, it } from "vitest";
import { classifyArcgisUrl, featureQueryUrl } from "./userDataArcgis";

describe("classifyArcgisUrl", () => {
  it("reads a FeatureServer layer", () => {
    expect(
      classifyArcgisUrl(
        "https://services1.arcgis.com/x/arcgis/rest/services/Lakes_NWM/FeatureServer/2?f=json",
      ),
    ).toEqual({
      kind: "feature-layer",
      serviceUrl: "https://services1.arcgis.com/x/arcgis/rest/services/Lakes_NWM/FeatureServer",
      layerId: 2,
      title: "Lakes NWM (layer 2)",
    });
  });
  it("assumes layer 0 for a bare FeatureServer", () => {
    expect(classifyArcgisUrl("https://h.com/arcgis/rest/services/A/FeatureServer/")).toMatchObject({
      layerId: 0,
      assumedLayer: true,
    });
  });
  it("reads MapServer (with and without a layer) and ImageServer", () => {
    expect(classifyArcgisUrl("https://h.com/arcgis/rest/services/Water/MapServer")).toMatchObject({
      kind: "map-server",
      title: "Water",
    });
    expect(classifyArcgisUrl("https://h.com/arcgis/rest/services/Water/MapServer/4")).toMatchObject({
      kind: "map-server",
      layerId: 4,
    });
    expect(classifyArcgisUrl("https://h.com/arcgis/rest/services/Sea/ImageServer")).toMatchObject({
      kind: "image-server",
    });
  });
  it("rejects everything else", () => {
    expect(classifyArcgisUrl("https://h.com/data.csv")).toBeNull();
    expect(classifyArcgisUrl("not a url")).toBeNull();
    expect(classifyArcgisUrl("ftp://h.com/a/MapServer")).toBeNull();
  });
});

describe("featureQueryUrl", () => {
  it("asks for GeoJSON in lon/lat, optionally inside a box", () => {
    const u = new URL(
      featureQueryUrl({ serviceUrl: "https://h.com/s/FeatureServer", layerId: 1 }, [-80, 30, -60, 40], 2000),
    );
    expect(u.pathname).toBe("/s/FeatureServer/1/query");
    expect(u.searchParams.get("f")).toBe("geojson");
    expect(u.searchParams.get("outSR")).toBe("4326");
    expect(u.searchParams.get("geometry")).toBe("-80,30,-60,40");
    expect(u.searchParams.get("inSR")).toBe("4326");
    expect(
      new URL(featureQueryUrl({ serviceUrl: "https://h.com/s/FeatureServer" }, null, 5)).searchParams.has(
        "geometry",
      ),
    ).toBe(false);
  });
});
