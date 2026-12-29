import { describe, expect, it } from "vitest";
import { convertTemp, tempUnitOf, tempView } from "./temperature";

describe("tempUnitOf", () => {
  it("knows the spellings of the layer configs and of ERDDAP", () => {
    expect(["Kelvin", "K", "kelvin"].map(tempUnitOf)).toEqual(["K", "K", "K"]);
    expect(["degrees Celsius", "degrees C", "deg C", "degree_C", "Celsius"].map(tempUnitOf)).toEqual(
      Array(5).fill("C"),
    );
    expect(tempUnitOf("degrees Fahrenheit")).toBe("F");
  });
  it("leaves gradients and other units alone", () => {
    expect(["Kelvin / km", "m/s", "", undefined, "degrees_north"].map(tempUnitOf)).toEqual(
      Array(5).fill(null),
    );
  });
});

describe("convertTemp", () => {
  it("converts temperatures with their offset, without float noise", () => {
    expect(convertTemp(296.12, "K", "C")).toBe(22.97);
    expect(convertTemp(0, "C", "F")).toBe(32);
    expect(convertTemp(212, "F", "K")).toBe(373.15);
  });
  it("scales a difference without the offset", () => {
    expect(convertTemp(2, "C", "K", "difference")).toBe(2);
    expect(convertTemp(2, "C", "F", "difference")).toBe(3.6);
    expect(convertTemp(3.6, "F", "K", "difference")).toBe(2);
  });
  it("comes back to the same value", () => {
    for (const v of [271, 273.15, 288.888, 310])
      for (const u of ["C", "F"] as const)
        expect(convertTemp(convertTemp(v, "K", u), u, "K")).toBeCloseTo(v, 6);
  });
});

describe("tempView", () => {
  it("shows the layer's own unit until one is preferred", () => {
    const v = tempView({ units: "Kelvin" }, null);
    expect(v).toMatchObject({ unit: "K", units: "Kelvin", converted: false });
    expect(v?.show(271)).toBe(271);
  });
  it("converts both ways once one is", () => {
    const v = tempView({ units: "Kelvin" }, "C");
    expect(v).toMatchObject({ unit: "C", units: "degrees Celsius", converted: true });
    expect(v?.show(271)).toBe(-2.15);
    expect(v?.read(-2.15)).toBe(271);
  });
  it("treats an anomaly as a difference, and heating weeks as no temperature", () => {
    expect(tempView({ units: "degrees Celsius", temperature: "difference" }, "F")?.show(1)).toBe(1.8);
    expect(tempView({ units: "degrees Celsius", temperature: "none" }, "F")).toBeNull();
    expect(tempView({ units: "m/s" }, "F")).toBeNull();
  });
});
