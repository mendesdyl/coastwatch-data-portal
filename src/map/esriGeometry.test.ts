import { describe, expect, it } from "vitest";
import { esriToOl } from "./esriGeometry";

describe("esriToOl", () => {
  it("projects a point to Web Mercator", () => {
    const g = esriToOl({ x: 0, y: 0 });
    expect(g?.getType()).toBe("Point");
    expect(g?.getExtent()[0]).toBeCloseTo(0, 5);
    expect(esriToOl({ x: 180, y: 0 })?.getExtent()[0]).toBeCloseTo(20037508.34, 0);
  });
  it("reads polygons and lines", () => {
    expect(
      esriToOl({
        rings: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
          ],
        ],
      })?.getType(),
    ).toBe("Polygon");
    expect(
      esriToOl({
        paths: [
          [
            [0, 0],
            [1, 1],
          ],
        ],
      })?.getType(),
    ).toBe("LineString");
  });
  it("gives null for nothing", () => {
    expect(esriToOl(undefined)).toBeNull();
  });
});
