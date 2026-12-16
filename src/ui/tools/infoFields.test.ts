import { describe, expect, it } from "vitest";
import type { LayerConfig } from "../../core/types";
import { describeStep, doiUrl, erddapPage, infoContent } from "./infoFields";

const cfg: LayerConfig = {
  id: "x",
  title: "X product",
  group: "g",
  kind: "data",
  status: "active",
  description: "About X",
  info: {
    url: "https://example.test/x",
    doi: "doi.org/10.1/abc",
    sampleImage: "https://example.test/x.png",
    metadataUrl: "https://example.test/iso",
    coverageUrl: "https://example.test/wcs?request=GetCapabilities",
  },
  source: {
    type: "thredds-wms",
    base: "https://example.test/wms/",
    layer: "v",
    params: {},
    styleSyntax: "boxfill",
    time: { code: "d", step: "P1D" },
  },
  style: { palette: "p", min: 0, max: 1, scale: "linear", sliderMin: 0, sliderMax: 1, units: "degC" },
  data: { erddapSubset: "https://example.test/erddap/griddap/abc123.nc?v%5B(S)%5D" },
};

describe("info content", () => {
  it("maps config fields to facts and links", () => {
    const c = infoContent(cfg, "Dec 13, 2026");
    expect(c.sampleImage).toBe("https://example.test/x.png");
    expect(c.facts).toEqual([
      { label: "Time step", value: "Daily" },
      { label: "Latest available", value: "Dec 13, 2026" },
      { label: "Units", value: "degC", kind: "units" },
    ]);
    expect(c.links.map((l) => l.label)).toEqual([
      "Product page",
      "DOI",
      "ERDDAP dataset",
      "ISO metadata",
      "Coverage (THREDDS WCS GetCapabilities)",
    ]);
    expect(c.links[1]!.url).toBe("https://doi.org/10.1/abc");
    expect(c.links[2]!.url).toBe("https://example.test/erddap/griddap/abc123.html");
    expect(c.coverageNote).toBeTruthy();
  });
  it("omits what config lacks", () => {
    const c = infoContent({ ...cfg, info: undefined, data: undefined, description: undefined });
    expect(c.links).toEqual([]);
    expect(c.sampleImage).toBeUndefined();
    expect(c.coverageNote).toBeUndefined();
  });
  it("normalises DOIs, steps and ERDDAP urls", () => {
    expect(doiUrl("http://dx.doi.org/10.1/x")).toBe("https://dx.doi.org/10.1/x");
    expect(doiUrl("10.1016/j.rse")).toBe("https://doi.org/10.1016/j.rse");
    expect(describeStep("PT10M")).toBe("10-minute");
    expect(describeStep("P8D")).toBe("8-day");
    expect(describeStep("P1M")).toBe("Monthly");
    expect(describeStep("junk")).toBeUndefined();
    expect(erddapPage({ ...cfg, data: {} })).toBeUndefined();
  });
});
