import { describe, expect, it } from "vitest";
import { formatLonLat, kelvinTo, wrapLon } from "./format";

describe("format", () => {
  it("formats hemisphere letters", () => {
    expect(formatLonLat(-68.25, 23.5, 2)).toBe("23.50° N, 68.25° W");
    expect(formatLonLat(10, -5, 1)).toBe("5.0° S, 10.0° E");
  });
  it("wraps longitude past the antimeridian", () => {
    expect(wrapLon(190)).toBe(-170);
    expect(wrapLon(-190)).toBe(170);
    expect(formatLonLat(370, 0, 0)).toBe("0° N, 10° E");
    expect(wrapLon(-70.1235)).toBe(-70.1235);
    expect(wrapLon(180)).toBe(-180);
  });
  it("converts Kelvin", () => {
    expect(kelvinTo(273.15)).toEqual({ c: 0, f: 32 });
    expect(kelvinTo(310)).toEqual({ c: 36.85, f: 98 });
  });
});
