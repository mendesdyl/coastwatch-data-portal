import { describe, expect, it } from "vitest";
import { clampCrop, cropFractions, cropValueAt, rangeFraction, toCropMode, toStretchMode } from "./crop";

describe("clampCrop", () => {
  it("keeps a window inside the range", () => {
    expect(clampCrop([290, 300], [271, 310])).toEqual([290, 300]);
  });
  it("clamps ends that escape the range", () => {
    expect(clampCrop([260, 300], [271, 310])).toEqual([271, 300]);
    expect(clampCrop([290, 400], [271, 310])).toEqual([290, 310]);
  });
  it("drops empty, inverted-collapsed, non-finite and whole-range windows", () => {
    expect(clampCrop([320, 330], [271, 310])).toBeNull();
    expect(clampCrop([290, 290], [271, 310])).toBeNull();
    expect(clampCrop([NaN, 300], [271, 310])).toBeNull();
    expect(clampCrop([200, 400], [271, 310])).toBeNull();
    expect(clampCrop(undefined, [271, 310])).toBeNull();
  });
});

describe("crop fractions", () => {
  it("linear", () => {
    expect(rangeFraction(290.5, [271, 310], "linear")).toBeCloseTo(0.5);
    const [a, b] = cropFractions([290, 300], [271, 310], "linear");
    expect(a).toBeCloseTo(19 / 39);
    expect(b).toBeCloseTo(29 / 39);
  });
  it("log uses the log of the values", () => {
    expect(rangeFraction(1, [0.1, 10], "log")).toBeCloseTo(0.5);
    expect(rangeFraction(10 ** -0.5, [0.1, 10], "log")).toBeCloseTo(0.25);
    expect(rangeFraction(1, [0.1, 10], "linear")).toBeCloseTo(0.9 / 9.9);
  });
  it("clamps outside the range", () => {
    expect(rangeFraction(5, [10, 20], "linear")).toBe(0);
    expect(rangeFraction(50, [10, 20], "linear")).toBe(1);
  });
  it("cropValueAt is linear or geometric across the window", () => {
    expect(cropValueAt([290, 300], 0.5, "linear")).toBe(295);
    expect(cropValueAt([1, 100], 0.5, "log")).toBeCloseTo(10);
  });
});

describe("mode switching", () => {
  it("Stretch → Crop returns the colours to the default range and keeps the window", () => {
    expect(toCropMode([290, 300], [271, 310])).toEqual({ range: [271, 310], crop: [290, 300] });
  });
  it("uses the range before narrowing when it is known", () => {
    expect(toCropMode([290, 300], [271, 310], [260, 320]).range).toEqual([260, 320]);
  });
  it("widens the colour range so it holds the window", () => {
    expect(toCropMode([260, 300], [271, 310]).range).toEqual([260, 310]);
  });
  it("Crop → Stretch makes the window the range and clears the crop", () => {
    expect(toStretchMode([290, 300])).toEqual({ range: [290, 300], crop: undefined });
  });
});
